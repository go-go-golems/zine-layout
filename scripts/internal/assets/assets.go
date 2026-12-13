package assets

import (
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode"
)

// Asset represents a decoded image sourced from disk.
type Asset struct {
	Name    string
	Path    string
	RelPath string
	Image   image.Image
	Index   int
}

// Load walks the provided directory and decodes up to limit image files.
// The returned slice is sorted by filename for deterministic iteration.
func Load(dir string, limit int) ([]Asset, error) {
	dir = strings.TrimSpace(dir)
	if dir == "" {
		return nil, nil
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, fmt.Errorf("read assets directory %q: %w", dir, err)
	}

	sort.SliceStable(entries, func(i, j int) bool {
		return strings.ToLower(entries[i].Name()) < strings.ToLower(entries[j].Name())
	})

	var assets []Asset
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		name := entry.Name()
		if !isSupportedImage(name) {
			continue
		}

		path := filepath.Join(dir, name)
		f, err := os.Open(path)
		if err != nil {
			return nil, fmt.Errorf("open asset %q: %w", path, err)
		}

		img, _, decodeErr := image.Decode(f)
		_ = f.Close()
		if decodeErr != nil {
			return nil, fmt.Errorf("decode asset %q: %w", path, decodeErr)
		}

		assets = append(assets, Asset{
			Name:    name,
			Path:    path,
			RelPath: name,
			Image:   img,
			Index:   len(assets) + 1,
		})

		if limit > 0 && len(assets) >= limit {
			break
		}
	}

	return assets, nil
}

func isSupportedImage(name string) bool {
	ext := strings.ToLower(filepath.Ext(name))
	switch ext {
	case ".png", ".jpg", ".jpeg", ".gif":
		return true
	default:
		return false
	}
}

// Slugify normalises the provided name into a filesystem-friendly identifier.
func Slugify(name string) string {
	if name == "" {
		return "asset"
	}

	base := name
	if ext := filepath.Ext(name); ext != "" {
		base = strings.TrimSuffix(name, ext)
	}
	base = strings.ToLower(base)

	var b strings.Builder
	lastDash := false
	for _, r := range base {
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(r)
			lastDash = false
		case r == '-' || r == '_':
			b.WriteRune(r)
			lastDash = false
		default:
			if !lastDash {
				b.WriteRune('-')
				lastDash = true
			}
		}
	}

	out := strings.Trim(b.String(), "-_")
	if out == "" {
		out = "asset"
	}
	return out
}
