package serve

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-go-golems/zine-layout/pkg/pagelayout"
	"github.com/go-go-golems/zine-layout/pkg/repo"
	"github.com/rs/zerolog/log"
)

// Project page template routes ------------------------------------------------

func (s *Server) handleProjectPageTemplates(w http.ResponseWriter, r *http.Request, projectID string) {
	switch r.Method {
	case http.MethodGet:
		if _, err := s.repos.Projects.Get(projectID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				http.NotFound(w, r)
				return
			}
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		projectTemplates, err := s.repos.PageTemplates.ListByProject(projectID)
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		globalTemplates, err := s.repos.PageTemplates.ListGlobal()
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		resp := make([]pageTemplateResponse, 0, len(projectTemplates)+len(globalTemplates))
		for _, tpl := range projectTemplates {
			resp = append(resp, pageTemplateToResponse(tpl))
		}
		for _, tpl := range globalTemplates {
			resp = append(resp, pageTemplateToResponse(tpl))
		}
		writeJSON(w, http.StatusOK, map[string]any{"page_templates": resp})
	case http.MethodPost:
		var req struct {
			Name        string         `json:"name"`
			Description string         `json:"description"`
			Template    map[string]any `json:"template"`
		}
		if err := decodeJSON(r, &req); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		if req.Template == nil {
			respondError(w, http.StatusBadRequest, "template payload is required")
			return
		}
		templateBytes, err := json.Marshal(req.Template)
		if err != nil {
			respondError(w, http.StatusBadRequest, fmt.Sprintf("invalid template payload: %v", err))
			return
		}
		name := strings.TrimSpace(req.Name)
		if name == "" {
			name = "Untitled Page Template"
		}
		projectIDCopy := projectID
		record := &repo.PageTemplate{
			ProjectID:    &projectIDCopy,
			Name:         name,
			Description:  strings.TrimSpace(req.Description),
			TemplateJSON: string(templateBytes),
		}
		if err := s.repos.PageTemplates.Create(record); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusCreated, map[string]any{"page_template": pageTemplateToResponse(record)})
	default:
		w.Header().Set("Allow", "GET, POST")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

// Global page template routes -------------------------------------------------

func (s *Server) handlePageTemplates(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		templates, err := s.repos.PageTemplates.ListGlobal()
		if err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		resp := make([]pageTemplateResponse, 0, len(templates))
		for _, tpl := range templates {
			resp = append(resp, pageTemplateToResponse(tpl))
		}
		writeJSON(w, http.StatusOK, map[string]any{"page_templates": resp})
	case http.MethodPost:
		var req struct {
			Name        string         `json:"name"`
			Description string         `json:"description"`
			Template    map[string]any `json:"template"`
		}
		if err := decodeJSON(r, &req); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		if req.Template == nil {
			respondError(w, http.StatusBadRequest, "template payload is required")
			return
		}
		templateBytes, err := json.Marshal(req.Template)
		if err != nil {
			respondError(w, http.StatusBadRequest, fmt.Sprintf("invalid template payload: %v", err))
			return
		}
		name := strings.TrimSpace(req.Name)
		if name == "" {
			name = "Untitled Page Template"
		}
		record := &repo.PageTemplate{
			Name:         name,
			Description:  strings.TrimSpace(req.Description),
			TemplateJSON: string(templateBytes),
		}
		if err := s.repos.PageTemplates.Create(record); err != nil {
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusCreated, map[string]any{"page_template": pageTemplateToResponse(record)})
	default:
		w.Header().Set("Allow", "GET, POST")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

func (s *Server) handlePageTemplateRoutes(w http.ResponseWriter, r *http.Request) {
	path := strings.TrimPrefix(r.URL.Path, "/api/page-templates/")
	if path == "" || path == r.URL.Path {
		http.NotFound(w, r)
		return
	}
	parts := strings.Split(strings.Trim(path, "/"), "/")
	templateID := parts[0]
	if templateID == "" {
		http.NotFound(w, r)
		return
	}

	// Handle sub-routes
	if len(parts) > 1 {
		switch parts[1] {
		case "compute":
			s.handlePageTemplateCompute(w, r, templateID)
			return
		default:
			http.NotFound(w, r)
			return
		}
	}

	switch r.Method {
	case http.MethodGet:
		tpl, err := s.repos.PageTemplates.Get(templateID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				http.NotFound(w, r)
				return
			}
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"page_template": pageTemplateToResponse(tpl)})
	case http.MethodPatch, http.MethodPut:
		tpl, err := s.repos.PageTemplates.Get(templateID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				http.NotFound(w, r)
				return
			}
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		var req struct {
			Name        *string         `json:"name"`
			Description *string         `json:"description"`
			Template    *map[string]any `json:"template"`
			ProjectID   *string         `json:"project_id"`
		}
		if err := decodeJSON(r, &req); err != nil {
			respondError(w, http.StatusBadRequest, err.Error())
			return
		}
		if req.Name != nil {
			name := strings.TrimSpace(*req.Name)
			if name == "" {
				name = "Untitled Page Template"
			}
			tpl.Name = name
		}
		if req.Description != nil {
			tpl.Description = strings.TrimSpace(*req.Description)
		}
		if req.ProjectID != nil {
			projectID := strings.TrimSpace(*req.ProjectID)
			if projectID == "" {
				tpl.ProjectID = nil
			} else {
				projectIDCopy := projectID
				tpl.ProjectID = &projectIDCopy
			}
		}
		if req.Template != nil {
			templateBytes, err := json.Marshal(*req.Template)
			if err != nil {
				respondError(w, http.StatusBadRequest, fmt.Sprintf("invalid template payload: %v", err))
				return
			}
			tpl.TemplateJSON = string(templateBytes)
		}
		tpl.UpdatedAt = time.Now().UTC()
		if err := s.repos.PageTemplates.Update(tpl); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				http.NotFound(w, r)
				return
			}
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"page_template": pageTemplateToResponse(tpl)})
	case http.MethodDelete:
		if err := s.repos.PageTemplates.Delete(templateID); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				http.NotFound(w, r)
				return
			}
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	default:
		w.Header().Set("Allow", "GET, PATCH, PUT, DELETE")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
	}
}

// handlePageTemplateCompute computes page layout geometry for preview purposes.
// POST /api/page-templates/{templateId}/compute
// Body: { "laid_out_image_id": "..." (optional), "template_overrides": {...} (optional) }
func (s *Server) handlePageTemplateCompute(w http.ResponseWriter, r *http.Request, templateID string) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req struct {
		LaidOutImageID    *string         `json:"laid_out_image_id"`
		TemplateOverrides *map[string]any `json:"template_overrides"`
	}
	if err := decodeJSON(r, &req); err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}

	// Fetch template
	template, err := s.repos.PageTemplates.Get(templateID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			http.NotFound(w, r)
			return
		}
		respondError(w, http.StatusInternalServerError, err.Error())
		return
	}

	// Parse template settings
	var templateSettings map[string]any
	if err := json.Unmarshal([]byte(template.TemplateJSON), &templateSettings); err != nil {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("invalid template JSON: %v", err))
		return
	}

	// Apply overrides if provided
	if req.TemplateOverrides != nil && len(*req.TemplateOverrides) > 0 {
		for k, v := range *req.TemplateOverrides {
			templateSettings[k] = v
		}
	}

	// Convert to PageLayoutSettings
	settingsBytes, err := json.Marshal(templateSettings)
	if err != nil {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("marshal settings: %v", err))
		return
	}
	var settings pagelayout.PageLayoutSettings
	if err := json.Unmarshal(settingsBytes, &settings); err != nil {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("decode settings: %v", err))
		return
	}
	if err := settings.Canonicalize(); err != nil {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("invalid settings: %v", err))
		return
	}

	// Fetch laid-out image if provided
	var layoutResult map[string]any
	if req.LaidOutImageID != nil && *req.LaidOutImageID != "" {
		laidOutImage, err := s.repos.LaidOutImages.Get(*req.LaidOutImageID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				respondError(w, http.StatusBadRequest, fmt.Sprintf("laid-out image %s not found", *req.LaidOutImageID))
				return
			}
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if laidOutImage.ResultJSON != "" {
			var result map[string]any
			if err := json.Unmarshal([]byte(laidOutImage.ResultJSON), &result); err == nil {
				layoutResult = result
			}
		}
	}

	// Build response with geometry
	contentRect := settings.ContentRectPx()
	response := map[string]any{
		"template_id": templateID,
		"settings":    templateSettings,
		"page": map[string]any{
			"width_px":  settings.PixelWidth(),
			"height_px": settings.PixelHeight(),
			"width_in":  settings.PageWidthIn,
			"height_in": settings.PageHeightIn,
			"dpi":       settings.DPI,
		},
		"margins": map[string]any{
			"top_px":    settings.InchesToPixels(settings.MarginTopIn),
			"right_px":  settings.InchesToPixels(settings.MarginRightIn),
			"bottom_px": settings.InchesToPixels(settings.MarginBottomIn),
			"left_px":   settings.InchesToPixels(settings.MarginLeftIn),
		},
		"content_rect": map[string]any{
			"x": contentRect.Min.X,
			"y": contentRect.Min.Y,
			"w": contentRect.Dx(),
			"h": contentRect.Dy(),
		},
		"layout_result": layoutResult,
	}

	log.Debug().
		Str("component", "http").
		Str("route", "page_template_compute").
		Str("template_id", templateID).
		Interface("settings", templateSettings).
		Interface("page", response["page"]).
		Interface("content_rect", response["content_rect"]).
		Bool("has_laid_out_image", req.LaidOutImageID != nil).
		Msg("computed page template preview geometry")

	writeJSON(w, http.StatusOK, response)
}

// handlePageLayoutCompute computes page layout geometry without requiring a saved template.
// POST /api/page-layout/compute
// Body: { "settings": {...}, "laid_out_image_id": "..." (optional) }
func (s *Server) handlePageLayoutCompute(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "POST")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req struct {
		Settings       map[string]any `json:"settings"`
		LaidOutImageID *string        `json:"laid_out_image_id"`
	}
	if err := decodeJSON(r, &req); err != nil {
		respondError(w, http.StatusBadRequest, err.Error())
		return
	}

	if req.Settings == nil {
		respondError(w, http.StatusBadRequest, "settings are required")
		return
	}

	// Convert to PageLayoutSettings
	settingsBytes, err := json.Marshal(req.Settings)
	if err != nil {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("marshal settings: %v", err))
		return
	}
	var settings pagelayout.PageLayoutSettings
	if err := json.Unmarshal(settingsBytes, &settings); err != nil {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("decode settings: %v", err))
		return
	}
	if err := settings.Canonicalize(); err != nil {
		respondError(w, http.StatusBadRequest, fmt.Sprintf("invalid settings: %v", err))
		return
	}

	// Fetch laid-out image if provided
	var layoutResult map[string]any
	var laidOutImageID string
	if req.LaidOutImageID != nil && *req.LaidOutImageID != "" {
		laidOutImageID = *req.LaidOutImageID
		laidOutImage, err := s.repos.LaidOutImages.Get(laidOutImageID)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				respondError(w, http.StatusBadRequest, fmt.Sprintf("laid-out image %s not found", laidOutImageID))
				return
			}
			respondError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if laidOutImage.ResultJSON != "" {
			var result map[string]any
			if err := json.Unmarshal([]byte(laidOutImage.ResultJSON), &result); err == nil {
				layoutResult = result
			}
		}
	}

	// Build response with geometry
	contentRect := settings.ContentRectPx()
	response := map[string]any{
		"settings": req.Settings,
		"page": map[string]any{
			"width_px":  settings.PixelWidth(),
			"height_px": settings.PixelHeight(),
			"width_in":  settings.PageWidthIn,
			"height_in": settings.PageHeightIn,
			"dpi":       settings.DPI,
		},
		"margins": map[string]any{
			"top_px":    settings.InchesToPixels(settings.MarginTopIn),
			"right_px":  settings.InchesToPixels(settings.MarginRightIn),
			"bottom_px": settings.InchesToPixels(settings.MarginBottomIn),
			"left_px":   settings.InchesToPixels(settings.MarginLeftIn),
		},
		"content_rect": map[string]any{
			"x": contentRect.Min.X,
			"y": contentRect.Min.Y,
			"w": contentRect.Dx(),
			"h": contentRect.Dy(),
		},
		"layout_result": layoutResult,
	}

	// Add spread split geometry if this is a spread template
	if settings.IsSpread {
		w := settings.PixelWidth()
		h := settings.PixelHeight()
		g := settings.InchesToPixels(settings.GutterWidthIn)
		overlap := settings.InchesToPixels(settings.GutterOverlapIn)
		center := w / 2

		// Without overlap: left ends at (center - g/2), right starts at (center + g/2)
		// With overlap: each page extends by overlap amount into the gutter
		leftEnd := center - g/2 + overlap
		if leftEnd < 0 {
			leftEnd = center
		}
		if leftEnd > w {
			leftEnd = w
		}

		rightStart := center + g/2 - overlap
		if rightStart < 0 {
			rightStart = 0
		}
		if rightStart > w {
			rightStart = center
		}

		leftW := leftEnd
		rightW := w - rightStart

		response["spread"] = map[string]any{
			"center_x":        center,
			"gutter_width_px": g,
			"overlap_px":      overlap,
			"left_page": map[string]any{
				"source_x": 0,
				"source_y": 0,
				"source_w": leftEnd,
				"source_h": h,
				"dest_w":   leftW,
				"dest_h":   h,
			},
			"right_page": map[string]any{
				"source_x": rightStart,
				"source_y": 0,
				"source_w": rightW,
				"source_h": h,
				"dest_w":   rightW,
				"dest_h":   h,
			},
		}
	}

	log.Info().
		Str("component", "http").
		Str("route", "page_layout_compute").
		Str("laid_out_image_id", laidOutImageID).
		Interface("settings", req.Settings).
		Int("page_width_px", settings.PixelWidth()).
		Int("page_height_px", settings.PixelHeight()).
		Int("content_width_px", contentRect.Dx()).
		Int("content_height_px", contentRect.Dy()).
		Bool("has_laid_out_image", req.LaidOutImageID != nil).
		Msg("computed page layout geometry for preview")

	writeJSON(w, http.StatusOK, response)
}
