package main

import (
	"bytes"
	"encoding/json"
	"flag"
	"fmt"
	"html/template"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"log"
	"os"
	"path/filepath"
	"sort"
	"time"

	"github.com/go-go-golems/zine-layout/pkg/imagelayout"
	"github.com/go-go-golems/zine-layout/pkg/pagelayout"
	"github.com/go-go-golems/zine-layout/pkg/pagelayout/renderer"
	assetlib "github.com/go-go-golems/zine-layout/scripts/internal/assets"
)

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
	defer fp.Close()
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
	return res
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
	var buf bytes.Buffer

	buf.WriteString("<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n")
	buf.WriteString("<meta charset=\"utf-8\" />\n")
	buf.WriteString("<title>Pagelayout Validation Report</title>\n")
	buf.WriteString("<style>")
	buf.WriteString(`body{font-family:system-ui, sans-serif;margin:2rem;background:#f9fafb;color:#0f172a;}
header{margin-bottom:2rem;}
section{margin-bottom:3rem;padding:1.5rem;border-radius:0.75rem;background:white;box-shadow:0 10px 25px rgba(15,23,42,0.08);}
h2{margin-top:0;}
.meta{font-size:0.95rem;color:#475569;margin-bottom:1rem;}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem;margin-top:1rem;}
figure{margin:0;background:#f1f5f9;padding:0.75rem;border-radius:0.5rem;text-align:center;}
figure img{max-width:100%;height:auto;border-radius:0.25rem;box-shadow:0 6px 16px rgba(15,23,42,0.25);}
code,pre{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;background:#0f172a;color:#cbd5f5;border-radius:0.5rem;padding:0.75rem;display:block;overflow-x:auto;}
.status-ok{color:#15803d;font-weight:600;}
.status-mismatch{color:#b91c1c;font-weight:600;}
.error{color:#b91c1c;font-weight:600;border:1px solid rgba(185,28,28,0.2);background:#fee2e2;padding:0.75rem;border-radius:0.5rem;}
table{width:100%;border-collapse:collapse;font-size:0.85rem;margin-top:1rem;}
th,td{padding:0.45rem 0.6rem;text-align:left;border-bottom:1px solid rgba(148,163,184,0.35);}
th{background:rgba(15,23,42,0.05);font-weight:600;}
`)
	buf.WriteString("</style>\n</head>\n<body>\n")
	buf.WriteString("<header><h1>Pagelayout Validation</h1>")
	buf.WriteString("<p class=\"meta\">Automated renderer scenarios executed on ")
	buf.WriteString(template.HTMLEscapeString(time.Now().Format(time.RFC1123)))
	buf.WriteString("</p></header>\n")

	for _, res := range results {
		buf.WriteString("<section>\n")
		statusClass := "status-ok"
		statusLabel := "✓ canvas size matches expected"
		if res.Error != nil || res.ExpectedWidth != res.ActualWidth || res.ExpectedHeight != res.ActualHeight {
			statusClass = "status-mismatch"
			statusLabel = "⚠ canvas size mismatch"
		}
		if res.Error != nil {
			statusLabel = "✗ scenario failed"
		}

		buf.WriteString(fmt.Sprintf("<h2 id=\"%s\">%s</h2>\n",
			template.HTMLEscapeString(res.Scenario.ID),
			template.HTMLEscapeString(res.Scenario.Name)))
		buf.WriteString("<p class=\"meta\">")
		buf.WriteString(template.HTMLEscapeString(res.Scenario.Description))
		buf.WriteString("</p>\n")
		buf.WriteString(fmt.Sprintf("<p class=\"%s\">%s</p>\n", statusClass, template.HTMLEscapeString(statusLabel)))

		if res.Error != nil {
			buf.WriteString("<div class=\"error\">")
			buf.WriteString(template.HTMLEscapeString(res.ErrorMessage))
			buf.WriteString("</div>\n")
			buf.WriteString("</section>\n")
			continue
		}

		buf.WriteString("<ul class=\"meta\">\n")
		buf.WriteString(fmt.Sprintf("<li>Source image: %dx%d px</li>\n", res.Scenario.SourceWidth, res.Scenario.SourceHeight))
		if res.SourceAssetName != "" {
			buf.WriteString(fmt.Sprintf("<li>Asset: %s</li>\n", template.HTMLEscapeString(res.SourceAssetName)))
			if res.SourceAssetPath != "" {
				buf.WriteString(fmt.Sprintf("<li>Asset path: %s</li>\n", template.HTMLEscapeString(res.SourceAssetPath)))
			}
		}
		buf.WriteString(fmt.Sprintf("<li>Canvas: expected %dx%d px · actual %dx%d px</li>\n",
			res.ExpectedWidth, res.ExpectedHeight, res.ActualWidth, res.ActualHeight))
		buf.WriteString("</ul>\n")

		timingRows := toTimingRows(res.Timings)
		if len(timingRows) > 0 {
			buf.WriteString("<h3>Timings</h3>\n")
			buf.WriteString("<table><thead><tr><th>Step</th><th>Duration</th></tr></thead><tbody>\n")
			for _, row := range timingRows {
				buf.WriteString(fmt.Sprintf("<tr><td>%s</td><td>%s</td></tr>\n",
					template.HTMLEscapeString(row.Label),
					template.HTMLEscapeString(row.Duration)))
			}
			buf.WriteString("</tbody></table>\n")
			if res.TimingJSON != "" {
				buf.WriteString("<pre>")
				buf.WriteString(template.HTMLEscapeString(res.TimingJSON))
				buf.WriteString("</pre>\n")
			}
		}

		if res.SourceImage != "" {
			caption := fmt.Sprintf("Source image (%dx%d px)", res.Scenario.SourceWidth, res.Scenario.SourceHeight)
			if res.SourceAssetName != "" {
				caption = fmt.Sprintf("%s · asset: %s", caption, res.SourceAssetName)
			}
			buf.WriteString("<figure class=\"source-image\">\n")
			buf.WriteString(fmt.Sprintf("<img src=\"%s\" alt=\"Source image\" />\n", template.HTMLEscapeString(res.SourceImage)))
			buf.WriteString(fmt.Sprintf("<figcaption>%s</figcaption>\n", template.HTMLEscapeString(caption)))
			buf.WriteString("</figure>\n")
		}

		buf.WriteString("<div class=\"grid\">\n")
		keys := make([]string, 0, len(res.OutputPaths))
		for k := range res.OutputPaths {
			keys = append(keys, k)
		}
		sort.Strings(keys)
		for _, name := range keys {
			buf.WriteString("<figure>")
			buf.WriteString(fmt.Sprintf("<img src=\"%s\" alt=\"%s variant\" />\n",
				template.HTMLEscapeString(res.OutputPaths[name]),
				template.HTMLEscapeString(name)))
			buf.WriteString(fmt.Sprintf("<figcaption>%s</figcaption>", template.HTMLEscapeString(name)))
			buf.WriteString("</figure>\n")
		}
		buf.WriteString("</div>\n")

		settingsJSON, _ := json.MarshalIndent(res.Settings, "", "  ")
		buf.WriteString("<h3>Page Settings</h3>\n")
		buf.WriteString("<pre>")
		buf.WriteString(template.HTMLEscapeString(string(settingsJSON)))
		buf.WriteString("</pre>\n")

		if res.Layout != nil {
			layoutJSON, _ := json.MarshalIndent(res.Layout, "", "  ")
			buf.WriteString("<h3>Viewport Result</h3>\n")
			buf.WriteString("<pre>")
			buf.WriteString(template.HTMLEscapeString(string(layoutJSON)))
			buf.WriteString("</pre>\n")
		}

		buf.WriteString("</section>\n")
	}

	buf.WriteString("</body>\n</html>")
	indexPath := filepath.Join(outRoot, "index.html")
	return os.WriteFile(indexPath, buf.Bytes(), 0o644)
}

func makeSampleImage(width, height int) image.Image {
	img := image.NewRGBA(image.Rect(0, 0, width, height))
	// Base gradient
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			r := uint8((x * 255) / max(1, width-1))
			g := uint8((y * 255) / max(1, height-1))
			b := uint8(((x + y) * 255) / max(1, width+height-2))
			img.Set(x, y, color.RGBA{R: r, G: g, B: b, A: 255})
		}
	}

	// Overlay diagonal stripes to make orientation obvious.
	overlay := image.NewRGBA(img.Bounds())
	stripeColor := color.RGBA{R: 255, G: 255, B: 255, A: 60}
	stripeWidth := max(12, width/30)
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

func max(a, b int) int {
	if a > b {
		return a
	}
	return b
}
