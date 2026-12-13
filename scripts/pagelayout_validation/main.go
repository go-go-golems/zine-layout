package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"html/template"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"log"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	_ "embed"

	"github.com/go-go-golems/zine-layout/pkg/imagelayout"
	"github.com/go-go-golems/zine-layout/pkg/pagelayout"
	"github.com/go-go-golems/zine-layout/pkg/pagelayout/renderer"
	assetlib "github.com/go-go-golems/zine-layout/scripts/internal/assets"
)

//go:embed templates/report.tmpl
var reportTemplate string

//go:embed templates/report.css
var reportCSS string

type scenario struct {
	ID           string
	Name         string
	Description  string
	SourceWidth  int
	SourceHeight int
	Settings     pagelayout.PageLayoutSettings
	Layout       func(pagelayout.PageLayoutSettings, int, int) *imagelayout.ViewportResult
}

type runResult struct {
	Scenario        scenario
	Settings        pagelayout.PageLayoutSettings
	Layout          *imagelayout.ViewportResult
	OutputPaths     map[string]string
	SourceImage     string
	SourceAssetName string
	SourceAssetPath string
	Error           error
	ErrorMessage    string
	ExpectedWidth   int
	ExpectedHeight  int
	ActualWidth     int
	ActualHeight    int
	Timings         []timingEntry
	TimingJSON      string
	Summary         string
}

type timingEntry struct {
	Label    string
	Duration time.Duration
}

func (r *runResult) addTiming(label string, dur time.Duration) {
	if r == nil {
		return
	}
	r.Timings = append(r.Timings, timingEntry{Label: label, Duration: dur})
}

func main() {
	assetDir := flag.String("assets", "", "Optional directory with source images to use instead of synthesized samples")
	limit := flag.Int("limit", 0, "Optional limit on number of assets loaded from --assets (0 = all)")
	flag.Parse()

	today := time.Now().Format("2006-01-02")
	outRoot := filepath.Join("ttmp", today, "pagelayout-validation")
	if err := os.MkdirAll(outRoot, 0o755); err != nil {
		log.Fatalf("create output root: %v", err)
	}

	customAssets, err := assetlib.Load(*assetDir, *limit)
	if err != nil {
		log.Fatalf("load custom assets: %v", err)
	}

	letterFillSourceW, letterFillSourceH := 1600, 1200
	snapSourceW, snapSourceH := 1200, 1800
	absoluteSourceW, absoluteSourceH := 2000, 1400
	spreadSourceW, spreadSourceH := 2400, 1600

	scenarios := []scenario{
		{
			ID:           "fill-letter",
			Name:         "Letter Cover Fill",
			Description:  "8.5x11 page with 0.5\" margins using fill mode to cover the content rectangle.",
			SourceWidth:  letterFillSourceW,
			SourceHeight: letterFillSourceH,
			Settings: pagelayout.PageLayoutSettings{
				PageWidthIn:     8.5,
				PageHeightIn:    11,
				DPI:             300,
				MarginTopIn:     0.5,
				MarginBottomIn:  0.5,
				MarginLeftIn:    0.5,
				MarginRightIn:   0.5,
				PositioningMode: "fill",
			},
		},
		{
			ID:           "snap-top-left",
			Name:         "Snap to Top Left",
			Description:  "Demonstrates snap mode with a smaller target anchored to the top-left within page margins.",
			SourceWidth:  snapSourceW,
			SourceHeight: snapSourceH,
			Settings: pagelayout.PageLayoutSettings{
				PageWidthIn:     8.5,
				PageHeightIn:    11,
				DPI:             300,
				MarginTopIn:     0.75,
				MarginBottomIn:  0.75,
				MarginLeftIn:    0.6,
				MarginRightIn:   0.6,
				PositioningMode: "snap",
			},
			Layout: func(s pagelayout.PageLayoutSettings, sourceW, sourceH int) *imagelayout.ViewportResult {
				content := s.ContentRectPx()
				targetWidth := s.InchesToPixels(3)
				targetHeight := s.InchesToPixels(4)
				srcW := float64(sourceW)
				if srcW <= 0 {
					srcW = float64(snapSourceW)
				}
				srcH := float64(sourceH)
				if srcH <= 0 {
					srcH = float64(snapSourceH)
				}
				target := imagelayout.Rect{
					X: float64(content.Min.X),
					Y: float64(content.Min.Y),
					W: float64(targetWidth),
					H: float64(targetHeight),
				}
				canvas := imagelayout.Rect{
					X: float64(content.Min.X),
					Y: float64(content.Min.Y),
					W: float64(content.Dx()),
					H: float64(content.Dy()),
				}
				return &imagelayout.ViewportResult{
					SourceRect: imagelayout.Rect{
						X: 0,
						Y: 0,
						W: srcW,
						H: srcH,
					},
					TargetRect: target,
					CanvasRect: canvas,
					Scale:      target.W / srcW,
					Mode:       "cover",
				}
			},
		},
		{
			ID:           "absolute-centered",
			Name:         "Absolute Placement",
			Description:  "Places the input image into an explicitly sized rectangle using absolute mode.",
			SourceWidth:  absoluteSourceW,
			SourceHeight: absoluteSourceH,
			Settings: pagelayout.PageLayoutSettings{
				PageWidthIn:     12,
				PageHeightIn:    9,
				DPI:             200,
				MarginTopIn:     0.5,
				MarginBottomIn:  0.5,
				MarginLeftIn:    0.5,
				MarginRightIn:   0.5,
				PositioningMode: "absolute",
				ImageXIn:        1.0,
				ImageYIn:        1.25,
				ImageWidthIn:    8.0,
				ImageHeightIn:   5.0,
			},
		},
		{
			ID:           "spread-gutter",
			Name:         "Spread with Gutter",
			Description:  "Landscape spread showing gutter split and left/right variants.",
			SourceWidth:  spreadSourceW,
			SourceHeight: spreadSourceH,
			Settings: pagelayout.PageLayoutSettings{
				PageWidthIn:     17,
				PageHeightIn:    11,
				DPI:             250,
				MarginTopIn:     0.4,
				MarginBottomIn:  0.4,
				MarginLeftIn:    0.6,
				MarginRightIn:   0.6,
				IsSpread:        true,
				GutterWidthIn:   0.5,
				PositioningMode: "fill",
				BorderEnabled:   true,
				BorderColor:     "#2563eb",
				BorderType:      "plain",
			},
		},
	}

	var results []runResult
	var assetCursor int
	for _, base := range scenarios {
		sc := base
		var asset *assetlib.Asset
		if len(customAssets) > 0 {
			asset = &customAssets[assetCursor%len(customAssets)]
			assetCursor++
			bounds := asset.Image.Bounds()
			if bounds.Dx() > 0 {
				sc.SourceWidth = bounds.Dx()
			}
			if bounds.Dy() > 0 {
				sc.SourceHeight = bounds.Dy()
			}
		}

		log.Printf("running scenario %s (%s)", sc.ID, sc.Name)
		if asset != nil {
			log.Printf("  -> using asset %s", asset.Path)
		}
		res := runScenario(outRoot, sc, asset)
		results = append(results, res)
		if res.Error != nil {
			log.Printf("  -> error: %v", res.Error)
		}
	}

	if err := writeReport(outRoot, results); err != nil {
		log.Fatalf("write report: %v", err)
	}

	log.Printf("wrote report to %s", filepath.Join(outRoot, "index.html"))
}

func runScenario(outRoot string, sc scenario, asset *assetlib.Asset) runResult {
	if asset != nil {
		bounds := asset.Image.Bounds()
		if bounds.Dx() > 0 {
			sc.SourceWidth = bounds.Dx()
		}
		if bounds.Dy() > 0 {
			sc.SourceHeight = bounds.Dy()
		}
	}

	result := runResult{
		Scenario:    sc,
		OutputPaths: map[string]string{},
	}
	if asset != nil {
		result.SourceAssetName = asset.Name
		result.SourceAssetPath = asset.Path
	}

	settings := sc.Settings
	start := time.Now()
	if err := settings.Canonicalize(); err != nil {
		result.addTiming("canonicalize_settings", time.Since(start))
		result.Error = fmt.Errorf("canonicalize settings: %w", err)
		result.ErrorMessage = err.Error()
		return finalizePagelayoutResult(result)
	}
	result.addTiming("canonicalize_settings", time.Since(start))
	result.Settings = settings

	var layoutResult *imagelayout.ViewportResult
	if sc.Layout != nil {
		layoutResult = sc.Layout(settings, sc.SourceWidth, sc.SourceHeight)
		result.Layout = layoutResult
	}

	start = time.Now()
	src := selectSourceImage(sc, asset)
	timingLabel := "synthesize_source_image"
	if asset != nil {
		timingLabel = "select_custom_source_image"
	}
	result.addTiming(timingLabel, time.Since(start))
	if src == nil {
		result.Error = fmt.Errorf("no source image available")
		result.ErrorMessage = result.Error.Error()
		return finalizePagelayoutResult(result)
	}

	scenarioDir := filepath.Join(outRoot, sc.ID)
	if err := os.MkdirAll(scenarioDir, 0o755); err != nil {
		result.Error = fmt.Errorf("create scenario dir: %w", err)
		result.ErrorMessage = result.Error.Error()
		return finalizePagelayoutResult(result)
	}

	sourceName := "source.png"
	if asset != nil && asset.Name != "" {
		sourceName = fmt.Sprintf("source-%s.png", assetlib.Slugify(asset.Name))
	}
	sourcePath := filepath.Join(scenarioDir, sourceName)
	writeStart := time.Now()
	if err := writePNG(sourcePath, src); err != nil {
		result.Error = fmt.Errorf("write source image: %w", err)
		result.ErrorMessage = result.Error.Error()
		return finalizePagelayoutResult(result)
	}
	result.addTiming("write_source_image", time.Since(writeStart))
	result.SourceImage = filepath.ToSlash(filepath.Join(sc.ID, sourceName))

	start = time.Now()
	renderRes, err := renderer.RenderPage(renderer.RenderContext{
		Settings:       settings,
		Source:         src,
		LayoutResult:   layoutResult,
		ThumbnailMaxPx: 512,
	})
	result.addTiming("renderer_render_page", time.Since(start))
	if err != nil {
		result.Error = fmt.Errorf("render page: %w", err)
		result.ErrorMessage = result.Error.Error()
		return finalizePagelayoutResult(result)
	}

	if renderRes == nil || renderRes.Full == nil {
		result.Error = fmt.Errorf("render page produced no output")
		result.ErrorMessage = result.Error.Error()
		return finalizePagelayoutResult(result)
	}

	writeVariant := func(name string, img image.Image) error {
		if img == nil {
			return nil
		}
		startWrite := time.Now()
		filename := fmt.Sprintf("%s.png", name)
		outPath := filepath.Join(scenarioDir, filename)
		if err := writePNG(outPath, img); err != nil {
			return err
		}
		rel := filepath.ToSlash(filepath.Join(sc.ID, filename))
		result.OutputPaths[name] = rel
		result.addTiming("write_variant_"+name, time.Since(startWrite))
		return nil
	}

	if err := writeVariant("full", renderRes.Full); err != nil {
		result.Error = fmt.Errorf("write full variant: %w", err)
		result.ErrorMessage = result.Error.Error()
		return finalizePagelayoutResult(result)
	}

	variantNames := make([]string, 0, len(renderRes.Variants))
	for name := range renderRes.Variants {
		if name == "full" {
			continue
		}
		variantNames = append(variantNames, name)
	}
	sort.Strings(variantNames)
	for _, name := range variantNames {
		if err := writeVariant(name, renderRes.Variants[name]); err != nil {
			result.Error = fmt.Errorf("write %s variant: %w", name, err)
			result.ErrorMessage = result.Error.Error()
			return finalizePagelayoutResult(result)
		}
	}

	result.ExpectedWidth = settings.PixelWidth()
	result.ExpectedHeight = settings.PixelHeight()
	result.ActualWidth = renderRes.Full.Bounds().Dx()
	result.ActualHeight = renderRes.Full.Bounds().Dy()

	return finalizePagelayoutResult(result)
}

func writePNG(path string, img image.Image) error {
	fp, err := os.Create(path)
	if err != nil {
		return err
	}
	defer func() { _ = fp.Close() }()
	return png.Encode(fp, img)
}

func selectSourceImage(sc scenario, asset *assetlib.Asset) image.Image {
	if asset != nil && asset.Image != nil {
		return asset.Image
	}
	return makeSampleImage(sc.SourceWidth, sc.SourceHeight)
}

func finalizePagelayoutResult(res runResult) runResult {
	res.TimingJSON = marshalTimings(res.Timings)
	res.Summary = buildSummary(res)
	return res
}

func buildSummary(res runResult) string {
	parts := []string{}
	assetName := res.SourceAssetName
	if assetName == "" {
		assetName = "synthetic"
	}
	parts = append(parts, fmt.Sprintf("Asset: %s (%d×%d px)", assetName, res.Scenario.SourceWidth, res.Scenario.SourceHeight))

	settings := res.Settings
	pagePart := fmt.Sprintf("Page: %.2fx%.2f in @ %.0f dpi", settings.PageWidthIn, settings.PageHeightIn, settings.DPI)
	if settings.PositioningMode != "" {
		pagePart += fmt.Sprintf(", mode %s", settings.PositioningMode)
	}
	parts = append(parts, pagePart)
	parts = append(parts, fmt.Sprintf("Margins: %.2f/%.2f/%.2f/%.2f in", settings.MarginTopIn, settings.MarginRightIn, settings.MarginBottomIn, settings.MarginLeftIn))

	if res.Layout != nil {
		parts = append(parts, fmt.Sprintf("Viewport target %s", formatViewportRect(*res.Layout)))
	}

	if res.ExpectedWidth > 0 && res.ExpectedHeight > 0 {
		parts = append(parts, fmt.Sprintf("Expected: %dx%d px", res.ExpectedWidth, res.ExpectedHeight))
	}
	if res.ActualWidth > 0 && res.ActualHeight > 0 {
		label := "Actual"
		if res.ExpectedWidth != res.ActualWidth || res.ExpectedHeight != res.ActualHeight {
			label = "Actual (mismatch)"
		}
		parts = append(parts, fmt.Sprintf("%s: %dx%d px", label, res.ActualWidth, res.ActualHeight))
	}

	return strings.Join(parts, " • ")
}

func formatViewportRect(v imagelayout.ViewportResult) string {
	return fmt.Sprintf("%dx%d px", int(math.Round(v.TargetRect.W)), int(math.Round(v.TargetRect.H)))
}

type timingRow struct {
	Label    string
	Duration string
}

func marshalTimings(entries []timingEntry) string {
	if len(entries) == 0 {
		return ""
	}
	type timingOut struct {
		Label      string  `json:"label"`
		Duration   string  `json:"duration"`
		DurationMS float64 `json:"duration_ms"`
		DurationNS int64   `json:"duration_ns"`
	}
	out := make([]timingOut, 0, len(entries))
	for _, entry := range entries {
		out = append(out, timingOut{
			Label:      entry.Label,
			Duration:   formatDuration(entry.Duration),
			DurationMS: float64(entry.Duration) / float64(time.Millisecond),
			DurationNS: entry.Duration.Nanoseconds(),
		})
	}
	data, err := json.MarshalIndent(out, "", "  ")
	if err != nil {
		return ""
	}
	return string(data)
}

func toTimingRows(entries []timingEntry) []timingRow {
	rows := make([]timingRow, 0, len(entries))
	for _, entry := range entries {
		rows = append(rows, timingRow{
			Label:    entry.Label,
			Duration: formatDuration(entry.Duration),
		})
	}
	return rows
}

func formatDuration(d time.Duration) string {
	if d <= 0 {
		return "0s"
	}
	if d < time.Microsecond {
		return d.String()
	}
	if d < time.Millisecond {
		return d.Round(10 * time.Nanosecond).String()
	}
	if d < time.Second {
		return d.Round(100 * time.Microsecond).String()
	}
	return d.Round(time.Millisecond).String()
}

func writeReport(outRoot string, results []runResult) error {
	type variant struct {
		Name string
		Path string
	}

	type templateRun struct {
		Run          runResult
		StatusClass  string
		StatusLabel  string
		TimingRows   []timingRow
		SettingsJSON string
		LayoutJSON   string
		Variants     []variant
	}

	data := struct {
		GeneratedAt string
		CSS         template.CSS
		Runs        []templateRun
	}{
		GeneratedAt: time.Now().Format(time.RFC3339),
		CSS:         template.CSS(reportCSS),
	}

	for _, res := range results {
		statusClass := "status-ok"
		statusLabel := "✓ canvas size matches expected"
		if res.Error != nil || res.ExpectedWidth != res.ActualWidth || res.ExpectedHeight != res.ActualHeight {
			statusClass = "status-mismatch"
			statusLabel = "⚠ canvas size mismatch"
		}
		if res.Error != nil {
			statusLabel = "✗ scenario failed"
		}

		var variants []variant
		if len(res.OutputPaths) > 0 {
			names := make([]string, 0, len(res.OutputPaths))
			for name := range res.OutputPaths {
				names = append(names, name)
			}
			sort.Strings(names)
			for _, name := range names {
				variants = append(variants, variant{Name: name, Path: res.OutputPaths[name]})
			}
		}

		settingsJSON, _ := json.MarshalIndent(res.Settings, "", "  ")
		layoutJSON := ""
		if res.Layout != nil {
			if b, err := json.MarshalIndent(res.Layout, "", "  "); err == nil {
				layoutJSON = string(b)
			}
		}

		data.Runs = append(data.Runs, templateRun{
			Run:          res,
			StatusClass:  statusClass,
			StatusLabel:  statusLabel,
			TimingRows:   toTimingRows(res.Timings),
			SettingsJSON: string(settingsJSON),
			LayoutJSON:   layoutJSON,
			Variants:     variants,
		})
	}

	t, err := template.New("report").Parse(reportTemplate)
	if err != nil {
		return err
	}

	indexPath := filepath.Join(outRoot, "index.html")
	f, err := os.Create(indexPath)
	if err != nil {
		return err
	}
	defer func() { _ = f.Close() }()

	return t.Execute(f, data)
}

func makeSampleImage(width, height int) image.Image {
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	// Base gradient
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			r := uint8((x * 255) / maxInt(1, width-1))
			g := uint8((y * 255) / maxInt(1, height-1))
			b := uint8(((x + y) * 255) / maxInt(1, width+height-2))
			img.Set(x, y, color.RGBA{R: r, G: g, B: b, A: 255})
		}
	}

	// Overlay diagonal stripes to make orientation obvious.
	overlay := image.NewRGBA(img.Bounds())
	stripeColor := color.RGBA{R: 255, G: 255, B: 255, A: 60}
	stripeWidth := maxInt(12, width/30)
	for x := -height; x < width; x += stripeWidth * 2 {
		for i := 0; i < stripeWidth; i++ {
			xPos := x + i
			for y := 0; y < height; y++ {
				posX := xPos + y
				if posX >= 0 && posX < width {
					overlay.Set(posX, y, stripeColor)
				}
			}
		}
	}
	draw.Draw(img, img.Bounds(), overlay, image.Point{}, draw.Over)
	return img
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}
