package imagelayout

import (
	"fmt"
	"image"
	"image/draw"

	xdraw "golang.org/x/image/draw"
)

// RenderContext provides inputs for rendering a laid-out image.
type RenderContext struct {
	// Source is the decoded source image
	Source image.Image
	// Result contains the computed viewport geometry
	Result ViewportResult
	// ThumbnailMaxPx controls the longest side of thumbnail variants
	ThumbnailMaxPx int
}

// RenderResult contains the rendered image and variants.
type RenderResult struct {
	Full      *image.RGBA
	Thumbnail image.Image
}

// Render produces a cropped and positioned image based on the viewport computation.
// The output canvas size is Result.CanvasRect (margins are already factored in).
// The source is cropped to Result.SourceRect and positioned at Result.TargetRect.
func Render(ctx RenderContext) (*RenderResult, error) {
	if ctx.Source == nil {
		return nil, fmt.Errorf("source image is required")
	}
	if ctx.ThumbnailMaxPx <= 0 {
		ctx.ThumbnailMaxPx = 512
	}

	// Canvas dimensions from the computation (margins already applied)
	canvasW := int(ctx.Result.CanvasRect.W + 0.5)
	canvasH := int(ctx.Result.CanvasRect.H + 0.5)
	if canvasW <= 0 || canvasH <= 0 {
		return nil, fmt.Errorf("invalid canvas dimensions: %dx%d", canvasW, canvasH)
	}

	// Create output canvas (no background margins - just the image area)
	canvas := image.NewRGBA(image.Rect(0, 0, canvasW, canvasH))

	// Crop source to SourceRect
	croppedSrc := cropToRect(ctx.Source, ctx.Result.SourceRect)
	croppedBounds := croppedSrc.Bounds()

	// Target rect specifies where to place the cropped source
	// TargetRect is relative to CanvasRect origin (MarginLeft, MarginTop in page mode)
	// but since our canvas IS the content area, we need to adjust coordinates
	targetX := int(ctx.Result.TargetRect.X - ctx.Result.CanvasRect.X + 0.5)
	targetY := int(ctx.Result.TargetRect.Y - ctx.Result.CanvasRect.Y + 0.5)
	targetW := int(ctx.Result.TargetRect.W + 0.5)
	targetH := int(ctx.Result.TargetRect.H + 0.5)

	// Full target rectangle (may extend outside canvas)
	fullTargetRect := image.Rect(targetX, targetY, targetX+targetW, targetY+targetH)
	
	// Visible portion of target rect (intersected with canvas)
	visibleTargetRect := fullTargetRect.Intersect(canvas.Bounds())

	if !visibleTargetRect.Empty() {
		// When target extends outside canvas (user_scale > 1), we need to calculate
		// which portion of the cropped source corresponds to the visible area
		
		// If target fits entirely within canvas, use the whole cropped source
		if fullTargetRect.Eq(visibleTargetRect) {
			fmt.Printf("[Render] Target fits in canvas, using full cropped source\n")
			fmt.Printf("  visibleTarget: %v\n", visibleTargetRect)
			fmt.Printf("  croppedBounds: %v\n", croppedBounds)
			xdraw.CatmullRom.Scale(canvas, visibleTargetRect, croppedSrc, croppedBounds, draw.Src, nil)
		} else {
			// Calculate which portion of source to draw
			// The visible rect is a sub-rectangle of the full target rect
			// We need the corresponding sub-rectangle of the source
			
			// Use the original floating-point dimensions from the computation
			// to avoid cumulative rounding errors
			targetWFloat := ctx.Result.TargetRect.W
			targetHFloat := ctx.Result.TargetRect.H
			targetXFloat := ctx.Result.TargetRect.X - ctx.Result.CanvasRect.X
			targetYFloat := ctx.Result.TargetRect.Y - ctx.Result.CanvasRect.Y
			
			sourceWFloat := ctx.Result.SourceRect.W
			sourceHFloat := ctx.Result.SourceRect.H
			
			// Scale factors source/target
			scaleX := sourceWFloat / targetWFloat
			scaleY := sourceHFloat / targetHFloat
			
			// How much of the target is clipped at the top-left
			// (distance from fullTarget origin to visibleTarget origin)
			clipLeftFloat := float64(visibleTargetRect.Min.X) - targetXFloat
			clipTopFloat := float64(visibleTargetRect.Min.Y) - targetYFloat
			
			// Map clipped amount to source coordinates
			srcClipX := clipLeftFloat * scaleX
			srcClipY := clipTopFloat * scaleY
			
			// Visible dimensions in source coordinates
			srcVisibleW := float64(visibleTargetRect.Dx()) * scaleX
			srcVisibleH := float64(visibleTargetRect.Dy()) * scaleY
			
			// Calculate source sub-rectangle in original image coordinates
			srcX0 := ctx.Result.SourceRect.X + srcClipX
			srcY0 := ctx.Result.SourceRect.Y + srcClipY
			srcX1 := srcX0 + srcVisibleW
			srcY1 := srcY0 + srcVisibleH
			
			// Convert to integer image coordinates
			srcSubRect := image.Rect(
				int(srcX0+0.5),
				int(srcY0+0.5),
				int(srcX1+0.5),
				int(srcY1+0.5),
			).Intersect(croppedBounds)
			
			fmt.Printf("[Render] Target extends outside canvas, calculating sub-rect\n")
			fmt.Printf("  fullTarget: %v (float: %.1f,%.1f %.1fx%.1f)\n", 
				fullTargetRect, targetXFloat, targetYFloat, targetWFloat, targetHFloat)
			fmt.Printf("  visibleTarget: %v\n", visibleTargetRect)
			fmt.Printf("  sourceRect (float): %.1f,%.1f %.1fx%.1f\n", 
				ctx.Result.SourceRect.X, ctx.Result.SourceRect.Y, sourceWFloat, sourceHFloat)
			fmt.Printf("  croppedBounds: %v\n", croppedBounds)
			fmt.Printf("  scaleX=%.6f, scaleY=%.6f\n", scaleX, scaleY)
			fmt.Printf("  clip: (%.2f, %.2f)\n", clipLeftFloat, clipTopFloat)
			fmt.Printf("  srcClip: (%.2f, %.2f)\n", srcClipX, srcClipY)
			fmt.Printf("  srcVisible: %.2fx%.2f\n", srcVisibleW, srcVisibleH)
			fmt.Printf("  srcSubRect (float): (%.1f,%.1f)-(%.1f,%.1f)\n", srcX0, srcY0, srcX1, srcY1)
			fmt.Printf("  srcSubRect (int): %v\n", srcSubRect)
			
			if !srcSubRect.Empty() {
				xdraw.CatmullRom.Scale(canvas, visibleTargetRect, croppedSrc, srcSubRect, draw.Src, nil)
			}
		}
	}

	// Generate thumbnail
	thumbnail := makeThumbnail(canvas, ctx.ThumbnailMaxPx)

	return &RenderResult{
		Full:      canvas,
		Thumbnail: thumbnail,
	}, nil
}

// cropToRect crops the source image to the specified rect in source pixel coordinates.
func cropToRect(src image.Image, r Rect) image.Image {
	if src == nil {
		return src
	}
	srcBounds := src.Bounds()
	if srcBounds.Empty() {
		return src
	}

	// Convert float rect to integer and clamp to source bounds
	x0 := int(r.X + 0.5)
	y0 := int(r.Y + 0.5)
	x1 := int(r.X + r.W + 0.5)
	y1 := int(r.Y + r.H + 0.5)

	cropRect := image.Rect(x0, y0, x1, y1).Intersect(srcBounds)
	if cropRect.Empty() {
		return src
	}

	// Use SubImage if available for efficiency
	type subImager interface {
		SubImage(r image.Rectangle) image.Image
	}
	if si, ok := src.(subImager); ok {
		return si.SubImage(cropRect)
	}

	// Fallback: copy pixels
	out := image.NewRGBA(image.Rect(0, 0, cropRect.Dx(), cropRect.Dy()))
	draw.Draw(out, out.Bounds(), src, cropRect.Min, draw.Src)
	return out
}

// makeThumbnail scales the image down to fit within maxSide while preserving aspect ratio.
func makeThumbnail(src image.Image, maxSide int) image.Image {
	if maxSide <= 0 {
		maxSide = 512
	}
	srcBounds := src.Bounds()
	w := srcBounds.Dx()
	h := srcBounds.Dy()

	if w <= maxSide && h <= maxSide {
		return src
	}

	var newW, newH int
	if w >= h {
		newW = maxSide
		newH = int(float64(h)*float64(maxSide)/float64(w) + 0.5)
	} else {
		newH = maxSide
		newW = int(float64(w)*float64(maxSide)/float64(h) + 0.5)
	}

	if newW <= 0 {
		newW = 1
	}
	if newH <= 0 {
		newH = 1
	}

	out := image.NewRGBA(image.Rect(0, 0, newW, newH))
	xdraw.CatmullRom.Scale(out, out.Bounds(), src, srcBounds, draw.Src, nil)
	return out
}

