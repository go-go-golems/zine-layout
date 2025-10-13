package renderer

import (
	"image"
	"image/color"
	"testing"

	"github.com/go-go-golems/zine-layout/pkg/imagelayout"
	"github.com/go-go-golems/zine-layout/pkg/pagelayout"
)

// makeTestSplitImage creates a 100x100 image with left half red and right half blue.
func makeTestSplitImage() image.Image {
	img := image.NewRGBA(image.Rect(0, 0, 100, 100))
	red := color.RGBA{255, 0, 0, 255}
	blue := color.RGBA{0, 0, 255, 255}
	for y := 0; y < 100; y++ {
		for x := 0; x < 100; x++ {
			if x < 50 {
				img.Set(x, y, red)
			} else {
				img.Set(x, y, blue)
			}
		}
	}
	return img
}

func TestRenderPage_UsesLayoutCrop(t *testing.T) {
	// Crop to the right half (blue)
	src := makeTestSplitImage()
	settings := pagelayout.PageLayoutSettings{
		PageWidthIn:  1,
		PageHeightIn: 1,
		DPI:          100,
		// No margins for simplicity
		PositioningMode: "fill",
	}
	lr := imagelayout.ViewportResult{
		SourceRect: imagelayout.Rect{X: 50, Y: 0, W: 50, H: 100},
	}
	ctx := RenderContext{Settings: settings, Source: src, LayoutResult: &lr}
	result, err := RenderPage(ctx)
	if err != nil {
		t.Fatalf("RenderPage failed: %v", err)
	}
	if result == nil || result.Full == nil {
		t.Fatalf("nil render result")
	}
	// Sample center pixel; should be blue (since cropped to right half only)
	center := result.Full.At(result.Full.Bounds().Dx()/2, result.Full.Bounds().Dy()/2)
	r, g, b, _ := center.RGBA()
	// Allow some tolerance due to scaling; but dominant channel should be blue
	if !(b > r && b > g) {
		t.Fatalf("expected center to be predominantly blue, got R=%d G=%d B=%d", r, g, b)
	}
}

func TestRenderPage_SpreadSplitDimensions(t *testing.T) {
	// Single-color source; check left/right widths with gutter considered
	src := image.NewRGBA(image.Rect(0, 0, 100, 100))
	green := color.RGBA{0, 255, 0, 255}
	for y := 0; y < 100; y++ {
		for x := 0; x < 100; x++ {
			src.Set(x, y, green)
		}
	}
	settings := pagelayout.PageLayoutSettings{
		PageWidthIn:     4,   // 400 px
		PageHeightIn:    1,   // 100 px
		DPI:             100, // px per inch
		IsSpread:        true,
		GutterWidthIn:   1, // 100 px gutter
		PositioningMode: "fill",
	}
	ctx := RenderContext{Settings: settings, Source: src}
	result, err := RenderPage(ctx)
	if err != nil {
		t.Fatalf("RenderPage failed: %v", err)
	}
	left, okL := result.Variants["left"]
	right, okR := result.Variants["right"]
	if !okL || !okR {
		t.Fatalf("expected left and right variants for spread")
	}
	if left.Bounds().Dy() != 100 || right.Bounds().Dy() != 100 {
		t.Fatalf("expected left/right height 100, got left=%d right=%d", left.Bounds().Dy(), right.Bounds().Dy())
	}
	// With 400 total width and 100 gutter: left 150, right 150
	if left.Bounds().Dx() != 150 || right.Bounds().Dx() != 150 {
		t.Fatalf("unexpected split widths: left=%d right=%d", left.Bounds().Dx(), right.Bounds().Dx())
	}
}

func TestRenderPage_SnapUsesTargetRect(t *testing.T) {
	src := image.NewRGBA(image.Rect(0, 0, 50, 100))
	blue := color.RGBA{0, 0, 255, 255}
	for y := 0; y < 100; y++ {
		for x := 0; x < 50; x++ {
			src.Set(x, y, blue)
		}
	}

	settings := pagelayout.PageLayoutSettings{
		PageWidthIn:     4,   // 400 px
		PageHeightIn:    4,   // 400 px
		DPI:             100, // px per inch
		MarginTopIn:     0.5, // 50 px
		MarginRightIn:   0.5,
		MarginBottomIn:  0.5,
		MarginLeftIn:    0.5,
		PositioningMode: "snap",
	}
	marginPx := settings.InchesToPixels(0.5)
	target := imagelayout.Rect{
		X: float64(marginPx),
		Y: float64(marginPx),
		W: 150, // 1.5 inches wide
		H: 200, // 2 inches tall
	}
	lr := imagelayout.ViewportResult{
		SourceRect: imagelayout.Rect{X: 0, Y: 0, W: 50, H: 100},
		TargetRect: target,
	}
	ctx := RenderContext{Settings: settings, Source: src, LayoutResult: &lr}
	result, err := RenderPage(ctx)
	if err != nil {
		t.Fatalf("RenderPage failed: %v", err)
	}
	if result == nil || result.Full == nil {
		t.Fatalf("nil render result")
	}

	canvas := result.Full
	// Pixel inside margin before target should be white
	marginSample := canvas.At(marginPx-10, marginPx+10)
	r, g, b, _ := marginSample.RGBA()
	if !(r > 64000 && g > 64000 && b > 64000) {
		t.Fatalf("expected margin pixel to be white, got R=%d G=%d B=%d", r, g, b)
	}

	// Pixel inside the target area should be blue
	insideSample := canvas.At(marginPx+10, marginPx+10)
	r, g, b, _ = insideSample.RGBA()
	if !(b > r && b > g) {
		t.Fatalf("expected target pixel to retain source colour, got R=%d G=%d B=%d", r, g, b)
	}

	// Pixel beyond target width inside content should remain white
	beyondSample := canvas.At(marginPx+int(target.W)+10, marginPx+10)
	r, g, b, _ = beyondSample.RGBA()
	if !(r > 64000 && g > 64000 && b > 64000) {
		t.Fatalf("expected area beyond target to be untouched, got R=%d G=%d B=%d", r, g, b)
	}
}
