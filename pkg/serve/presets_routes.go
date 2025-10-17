package serve

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/go-go-golems/zine-layout/pkg/presets"
)

func (s *Server) presetsRoot() string {
	if s == nil {
		return ""
	}
	return filepath.Join(s.settings.DataRoot, "presets")
}

func (s *Server) handlePresets(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	root := s.presetsRoot()
	list, err := presets.ListPresets(root)
	if err != nil {
		respondError(w, http.StatusInternalServerError, fmt.Sprintf("list presets: %v", err))
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"presets": list})
}

func (s *Server) handlePresetRoutes(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/presets/")
	id = strings.Trim(id, "/")
	if id == "" || strings.ContainsAny(id, `/\`) {
		http.NotFound(w, r)
		return
	}
	root := s.presetsRoot()
	path := filepath.Join(root, id+".yaml")
	if _, err := os.Stat(path); err != nil {
		http.NotFound(w, r)
		return
	}
	data, err := os.ReadFile(path)
	if err != nil {
		respondError(w, http.StatusInternalServerError, fmt.Sprintf("read preset: %v", err))
		return
	}
	w.Header().Set("Content-Type", "text/yaml; charset=utf-8")
	_, _ = w.Write(data)
}
