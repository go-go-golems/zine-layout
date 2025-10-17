package services

import (
	"encoding/json"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/go-go-golems/zine-layout/pkg/imagelayout"
	"github.com/go-go-golems/zine-layout/pkg/imagelayout/engine"
	"github.com/go-go-golems/zine-layout/pkg/pagelayout"
	"github.com/go-go-golems/zine-layout/pkg/pagelayout/renderer"
	"github.com/go-go-golems/zine-layout/pkg/repo"
	"github.com/rs/zerolog"
	"github.com/rs/zerolog/log"
)

// LayoutService orchestrates template application and laid-out image persistence.
type LayoutService struct {
	repos    *repo.Repositories
	dataRoot string
}

// NewLayoutService constructs a layout service using the provided repositories.
func NewLayoutService(repos *repo.Repositories) *LayoutService {
	return &LayoutService{repos: repos}
}

// SetDataRoot configures the filesystem root used to load asset images for rendering.
func (s *LayoutService) SetDataRoot(root string) {
	if s == nil {
		return
	}
	s.dataRoot = root
}

// LayoutComputation captures the canonical persisted payload for a laid-out image.
type LayoutComputation struct {
	Settings imagelayout.ViewportSettings `json:"settings"`
	Result   imagelayout.ViewportResult   `json:"result"`
	Trace    *imagelayout.Trace           `json:"trace,omitempty"`
}

// CreateLaidOutImage renders placement metadata for an asset/template pair and persists the record.
func (s *LayoutService) CreateLaidOutImage(projectID, assetID, templateID string, overridesJSON *string) (*repo.LaidOutImage, error) {
	if s == nil || s.repos == nil {
		return nil, fmt.Errorf("layout service not initialized")
	}

	asset, err := s.repos.Assets.Get(assetID)
	if err != nil {
		return nil, fmt.Errorf("fetch asset: %w", err)
	}
	if asset.ProjectID != projectID {
		return nil, fmt.Errorf("asset %s does not belong to project %s", assetID, projectID)
	}

	template, err := s.repos.ImageLayoutTemplates.Get(templateID)
	if err != nil {
		return nil, fmt.Errorf("fetch template: %w", err)
	}
	if template.ProjectID != nil && *template.ProjectID != projectID {
		return nil, fmt.Errorf("template %s not available for project %s", templateID, projectID)
	}

	settings, normalizedOverrides, err := mergeTemplateSettings(template.SettingsJSON, overridesJSON)
	if err != nil {
		return nil, fmt.Errorf("merge settings: %w", err)
	}

	meta := imagelayout.ImageMeta{Width: asset.Width, Height: asset.Height}
	inputs, err := engine.InputsFromSettings(settings, meta)
	if err != nil {
		return nil, fmt.Errorf("build inputs: %w", err)
	}

	result, trace := engine.ComputeViewport(inputs)
	log.Debug().
		Str("component", "layout_service").
		Str("action", "create_laid_out_image").
		Str("project_id", projectID).
		Str("asset_id", assetID).
		Str("template_id", templateID).
		Dict("asset_meta", zerolog.Dict().
			Int("width", asset.Width).
			Int("height", asset.Height)).
		Interface("settings", settings).
		Interface("inputs", inputs).
		Interface("result", result).
		Msg("imagelayout computation (create)")

	payload := LayoutComputation{
		Settings: settings,
		Result:   result,
		Trace:    trace,
	}
	resultBytes, err := json.Marshal(payload)
	if err != nil {
		return nil, fmt.Errorf("marshal layout computation: %w", err)
	}
	resultJSON := string(resultBytes)

	record := &repo.LaidOutImage{
		ProjectID:     projectID,
		AssetID:       assetID,
		TemplateID:    templateID,
		OverridesJSON: normalizedOverrides,
		ResultJSON:    resultJSON,
		CreatedAt:     time.Now().UTC(),
		UpdatedAt:     time.Now().UTC(),
	}

	if err := s.repos.LaidOutImages.Create(record); err != nil {
		return nil, fmt.Errorf("persist laid-out image: %w", err)
	}
	return record, nil
}

// RecomputeLaidOutImage recalculates layout metadata for an existing record and persists updates.
func (s *LayoutService) RecomputeLaidOutImage(record *repo.LaidOutImage) error {
	if s == nil || s.repos == nil {
		return fmt.Errorf("layout service not initialized")
	}
	if record == nil {
		return fmt.Errorf("laid-out image record is nil")
	}

	asset, err := s.repos.Assets.Get(record.AssetID)
	if err != nil {
		return fmt.Errorf("fetch asset: %w", err)
	}
	if asset.ProjectID != record.ProjectID {
		return fmt.Errorf("asset %s does not belong to project %s", record.AssetID, record.ProjectID)
	}

	template, err := s.repos.ImageLayoutTemplates.Get(record.TemplateID)
	if err != nil {
		return fmt.Errorf("fetch template: %w", err)
	}
	if template.ProjectID != nil && *template.ProjectID != record.ProjectID {
		return fmt.Errorf("template %s not available for project %s", record.TemplateID, record.ProjectID)
	}

	settings, normalizedOverrides, err := mergeTemplateSettings(template.SettingsJSON, record.OverridesJSON)
	if err != nil {
		return fmt.Errorf("merge settings: %w", err)
	}

	meta := imagelayout.ImageMeta{Width: asset.Width, Height: asset.Height}
	inputs, err := engine.InputsFromSettings(settings, meta)
	if err != nil {
		return fmt.Errorf("build inputs: %w", err)
	}

	result, trace := engine.ComputeViewport(inputs)
	log.Debug().
		Str("component", "layout_service").
		Str("action", "recompute_laid_out_image").
		Str("project_id", record.ProjectID).
		Str("asset_id", record.AssetID).
		Str("template_id", record.TemplateID).
		Dict("asset_meta", zerolog.Dict().
			Int("width", asset.Width).
			Int("height", asset.Height)).
		Interface("settings", settings).
		Interface("inputs", inputs).
		Interface("result", result).
		Msg("imagelayout computation (recompute)")

	payload := LayoutComputation{
		Settings: settings,
		Result:   result,
		Trace:    trace,
	}
	resultBytes, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal layout computation: %w", err)
	}
	record.OverridesJSON = normalizedOverrides
	record.ResultJSON = string(resultBytes)
	record.UpdatedAt = time.Now().UTC()
	if err := s.repos.LaidOutImages.Update(record); err != nil {
		return fmt.Errorf("update laid-out image: %w", err)
	}
	return nil
}

// ApplyTemplateToSequence generates laid-out images for every asset in a sequence (skipping gaps).
func (s *LayoutService) ApplyTemplateToSequence(projectID, sequenceID, templateID string) ([]*repo.LaidOutImage, error) {
	if s == nil || s.repos == nil {
		return nil, fmt.Errorf("layout service not initialized")
	}

	sequence, err := s.repos.ImageSequences.Get(sequenceID)
	if err != nil {
		return nil, fmt.Errorf("fetch image sequence: %w", err)
	}
	if sequence.ProjectID != projectID {
		return nil, fmt.Errorf("sequence %s not in project %s", sequenceID, projectID)
	}

	items, err := s.repos.ImageSequences.ListItems(sequenceID)
	if err != nil {
		return nil, fmt.Errorf("list sequence items: %w", err)
	}

	var results []*repo.LaidOutImage
	for _, item := range items {
		if item.IsGap || item.AssetID == nil || *item.AssetID == "" {
			continue
		}
		record, err := s.CreateLaidOutImage(projectID, *item.AssetID, templateID, nil)
		if err != nil {
			return nil, err
		}
		results = append(results, record)
	}
	return results, nil
}

// DeleteTemplate removes a template and any laid-out images that depend on it.
func (s *LayoutService) DeleteTemplate(templateID string) error {
	if s == nil || s.repos == nil {
		return fmt.Errorf("layout service not initialized")
	}
	templateID = strings.TrimSpace(templateID)
	if templateID == "" {
		return fmt.Errorf("templateID is required")
	}

	images, err := s.repos.LaidOutImages.ListByTemplate(templateID)
	if err != nil {
		return fmt.Errorf("list laid-out images for template %s: %w", templateID, err)
	}
	for _, image := range images {
		if err := s.repos.LaidOutImages.Delete(image.ID); err != nil {
			return fmt.Errorf("delete laid-out image %s: %w", image.ID, err)
		}
	}

	if err := s.repos.ImageLayoutTemplates.Delete(templateID); err != nil {
		return fmt.Errorf("delete image layout template %s: %w", templateID, err)
	}
	return nil
}

// RenderPreview renders a laid-out image into page space and returns the page render result.
// The preview honours the computed viewport geometry, including crop and target placement.
func (s *LayoutService) RenderPreview(imageID string) (*renderer.PageRenderResult, error) {
	if s == nil || s.repos == nil {
		return nil, fmt.Errorf("layout service not initialized")
	}
	if strings.TrimSpace(imageID) == "" {
		return nil, fmt.Errorf("imageID is required")
	}
	if s.dataRoot == "" {
		return nil, fmt.Errorf("layout service dataRoot not configured")
	}

	record, err := s.repos.LaidOutImages.Get(imageID)
	if err != nil {
		return nil, fmt.Errorf("fetch laid-out image: %w", err)
	}

	asset, err := s.repos.Assets.Get(record.AssetID)
	if err != nil {
		return nil, fmt.Errorf("fetch asset: %w", err)
	}

	var computation LayoutComputation
	if strings.TrimSpace(record.ResultJSON) == "" {
		return nil, fmt.Errorf("laid-out image %s has no computation payload", imageID)
	}
	if err := json.Unmarshal([]byte(record.ResultJSON), &computation); err != nil {
		return nil, fmt.Errorf("decode computation: %w", err)
	}

	if computation.Settings.DPI <= 0 {
		return nil, fmt.Errorf("invalid DPI %f for laid-out image %s", computation.Settings.DPI, imageID)
	}

	meta := imagelayout.ImageMeta{Width: asset.Width, Height: asset.Height}
	inputs, err := engine.InputsFromSettings(computation.Settings, meta)
	if err != nil {
		return nil, fmt.Errorf("recompute inputs: %w", err)
	}

	pageWidthIn := inputs.CanvasW / computation.Settings.DPI
	pageHeightIn := inputs.CanvasH / computation.Settings.DPI

	marginTopIn := inputs.MarginTopPx / computation.Settings.DPI
	marginRightIn := inputs.MarginRightPx / computation.Settings.DPI
	marginBottomIn := inputs.MarginBottomPx / computation.Settings.DPI
	marginLeftIn := inputs.MarginLeftPx / computation.Settings.DPI

	pageSettings := pagelayout.PageLayoutSettings{
		PageWidthIn:     pageWidthIn,
		PageHeightIn:    pageHeightIn,
		DPI:             computation.Settings.DPI,
		MarginTopIn:     marginTopIn,
		MarginRightIn:   marginRightIn,
		MarginBottomIn:  marginBottomIn,
		MarginLeftIn:    marginLeftIn,
		PositioningMode: "snap",
		AnchorPreset:    computation.Settings.AnchorPreset,
	}
	if err := pageSettings.Canonicalize(); err != nil {
		return nil, fmt.Errorf("invalid derived page settings: %w", err)
	}

	absPath := filepath.Join(s.dataRoot, filepath.FromSlash(asset.RelPath))
	f, err := os.Open(absPath)
	if err != nil {
		return nil, fmt.Errorf("open asset image: %w", err)
	}
	defer f.Close()
	srcImg, _, err := image.Decode(f)
	if err != nil {
		return nil, fmt.Errorf("decode image: %w", err)
	}

	ctx := renderer.RenderContext{
		Settings:       pageSettings,
		Source:         srcImg,
		LayoutResult:   &computation.Result,
		ThumbnailMaxPx: 512,
	}
	log.Debug().
		Str("component", "layout_service").
		Str("action", "render_preview").
		Str("image_id", imageID).
		Str("asset_id", asset.ID).
		Dict("page", zerolog.Dict().
			Float64("width_in", pageWidthIn).
			Float64("height_in", pageHeightIn).
			Float64("dpi", computation.Settings.DPI)).
		Interface("canvas_rect", computation.Result.CanvasRect).
		Interface("target_rect", computation.Result.TargetRect).
		Interface("source_rect", computation.Result.SourceRect).
		Msg("render preview geometry")

	result, err := renderer.RenderPage(ctx)
	if err != nil {
		return nil, fmt.Errorf("render preview: %w", err)
	}
	return result, nil
}

// mergeTemplateSettings applies override JSON onto base template settings and returns canonical override JSON.
func mergeTemplateSettings(baseJSON string, overridesJSON *string) (imagelayout.ViewportSettings, *string, error) {
	var baseMap map[string]any
	if err := json.Unmarshal([]byte(baseJSON), &baseMap); err != nil {
		return imagelayout.ViewportSettings{}, nil, fmt.Errorf("decode template settings: %w", err)
	}

	var normalizedOverrides *string
	if overridesJSON != nil && *overridesJSON != "" {
		var overridesMap map[string]any
		if err := json.Unmarshal([]byte(*overridesJSON), &overridesMap); err != nil {
			return imagelayout.ViewportSettings{}, nil, fmt.Errorf("decode overrides: %w", err)
		}
		baseMap = deepMerge(baseMap, overridesMap)
		if len(overridesMap) > 0 {
			buf, err := json.Marshal(overridesMap)
			if err != nil {
				return imagelayout.ViewportSettings{}, nil, fmt.Errorf("encode overrides: %w", err)
			}
			str := strings.TrimSpace(string(buf))
			if str != "" && str != "null" && str != "{}" {
				normalizedOverrides = new(string)
				*normalizedOverrides = str
			}
		}
	}

	mergedBytes, err := json.Marshal(baseMap)
	if err != nil {
		return imagelayout.ViewportSettings{}, nil, fmt.Errorf("encode merged settings: %w", err)
	}

	var settings imagelayout.ViewportSettings
	if err := json.Unmarshal(mergedBytes, &settings); err != nil {
		return imagelayout.ViewportSettings{}, nil, fmt.Errorf("decode merged settings: %w", err)
	}
	return settings, normalizedOverrides, nil
}

func deepMerge(base, overrides map[string]any) map[string]any {
	for k, v := range overrides {
		if v == nil {
			base[k] = nil
			continue
		}
		if overrideMap, ok := v.(map[string]any); ok {
			if existing, exists := base[k]; exists {
				if existingMap, okExisting := existing.(map[string]any); okExisting {
					base[k] = deepMerge(existingMap, overrideMap)
					continue
				}
			}
			base[k] = deepMerge(make(map[string]any), overrideMap)
			continue
		}
		base[k] = v
	}
	return base
}
