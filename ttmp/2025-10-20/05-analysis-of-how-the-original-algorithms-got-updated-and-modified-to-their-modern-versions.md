### Analysis: Evolution of the image/page layout algorithms (original TSX → modern Go)

This document compares the original in-browser prototype algorithm in `ttmp/2025-10-10/02-image-resizer-code.tsx` with the modern Go implementations in `pkg/imagelayout` and `pkg/pagelayout` and how they are orchestrated by `pkg/services/layout.go`. The goal is to surface what changed, what was added, and where regressions could hide.

---

## 1) Original algorithm (TSX prototype)

The original code provided a canvas-based interactive tool with four modes: page, crop, fit, and spread. Core building blocks:

- **Scaling modes**: cover/contain and fit-by-dimension
```97:104:ttmp/2025-10-10/02-image-resizer-code.tsx
const baseScale = (fitMode, Wi, Hi, Wt, Ht) => {
  if (fitMode === 'cover') return Math.max(Wt / Wi, Ht / Hi);
  if (fitMode === 'contain') return Math.min(Wt / Wi, Ht / Hi);
  if (fitMode === 'fitWidth') return Wt / Wi;
  if (fitMode === 'fitHeight') return Ht / Hi;
  return 1;
};
```

- **Anchor to translation**: normalized anchors to pixel offsets
```105:109:ttmp/2025-10-10/02-image-resizer-code.tsx
const anchorToTranslation = (ax, ay, s, Wi, Hi, Wt, Ht) => {
  const ux = (2 * ax - 1) * (s * Wi - Wt) / 2;
  const uy = (2 * ay - 1) * (s * Hi - Ht) / 2;
  return { ux, uy };
};
```

- **Clamping for cover**: avoid exposing background when image < target
```111:126:ttmp/2025-10-10/02-image-resizer-code.tsx
const clampCover = (ux, uy, s, Wi, Hi, Wt, Ht) => {
  const xMin = -(s * Wi - Wt) / 2;
  const xMax = +(s * Wi - Wt) / 2;
  const yMin = -(s * Hi - Ht) / 2;
  const yMax = +(s * Hi - Ht) / 2;
  const uxClamped = (s * Wi > Wt) ? Math.min(xMax, Math.max(xMin, ux)) : 0;
  const uyClamped = (s * Hi > Ht) ? Math.min(yMax, Math.max(yMin, uy)) : 0;
  return { ux: uxClamped, uy: uyClamped };
};
```

- **Page mode**: content area is page minus margins; optional cover vs contain; drag or anchor-centric placement; drawn with clipping inside margins.
  - Computes visible content: `Wu = pageWidth - (ml+mr)`, `Ht = pageHeight - (mt+mb)`.
  - Draws semi-transparent pre-pass for visualization; then clipped draw into content rect.

- **Crop mode**: fixed WxH or ratio; cover/contain; anchor centering and clamping.

- **Fit mode**: fit-to-width or height, optionally forcing both dimensions (cover-style) with anchors.

- **Spread mode**: draw full spread, visualize gutter, and split into left/right pages with overlap. Supports gutter position left/center/right and per-page overlap. Rendering uses a temp full-spread canvas and then crops each page view.

Key spread logic (build temp spread and split pages):
```148:176:ttmp/2025-10-10/02-image-resizer-code.tsx
// Draw full spread image
tempCtx.fillStyle = '#ffffff';
tempCtx.fillRect(0, 0, Wt, Ht);
tempCtx.save();
tempCtx.translate(Wt / 2, Ht / 2);
tempCtx.translate(ux, uy);
tempCtx.scale(s, s);
tempCtx.drawImage(image, -Wi / 2, -Hi / 2);
tempCtx.restore();

// Render left page
leftCanvas.width = leftPageWidth;
leftCanvas.height = Ht;
const leftCtx = leftCanvas.getContext('2d');
const leftSourceX = gutterX - leftPageWidth;
leftCtx.drawImage(tempCanvas, Math.max(0, leftSourceX), 0, Math.min(leftPageWidth, Wt), Ht, 0, 0, leftPageWidth, Ht);
```

Observations:
- State is browser-local; all math is in pixel space.
- Anchors are continuous [0..1] but behavior is normalized to [-1..+1] via helper.
- Clamping only applied when in cover modes to prevent background exposure.
- Spread supports asymmetric gutter position (left/right) and overlap.

---

## 2) Modern algorithms (Go)

### 2.1 imagelayout: settings → inputs → viewport → render

- **Settings and data model**: inch-based paper and margins; crop ratio and modes; fit targets; normalized vs pixel units; user scale; optional focus point; export preferences.
```26:58:pkg/imagelayout/types.go
// ViewportSettings represents the canonical input for positioning an image inside a viewport.
type ViewportSettings struct {
	Mode string `json:"mode,omitempty"` // page | crop | fit
	PaperWidthIn  float64 `json:"paper_width_in"`
	PaperHeightIn float64 `json:"paper_height_in"`
	DPI           float64 `json:"dpi"`
	Orientation   string  `json:"orientation"` // portrait|landscape
	MarginTopIn    float64 `json:"margin_top_in"`
	MarginRightIn  float64 `json:"margin_right_in"`
	MarginBottomIn float64 `json:"margin_bottom_in"`
	MarginLeftIn   float64 `json:"margin_left_in"`
	CropRatio    *float64 `json:"crop_ratio,omitempty"`
	CropToFill   bool     `json:"crop_to_fill"`
	CropWidthPx  *float64 `json:"crop_width_px,omitempty"`
	CropHeightPx *float64 `json:"crop_height_px,omitempty"`
	FitMode     string   `json:"fit_mode,omitempty"`      // width|height|auto
	FitWidthPx  *float64 `json:"fit_width_px,omitempty"`  // target width in pixels
	FitHeightPx *float64 `json:"fit_height_px,omitempty"` // target height in pixels
	UserScale float64 `json:"user_scale"`
	PositionX float64 `json:"position_x"`
	PositionY float64 `json:"position_y"`
	Units     string  `json:"units"` // normalized|px
	AnchorPreset string      `json:"anchor_preset,omitempty"`
	Focus        *FocusPoint `json:"focus,omitempty"`
	Export ExportOptions `json:"export"`
}
```

- **InputsFromSettings**: converts inches + DPI + mode into pixel inputs; computes canvas/content rects; handles orientation, crop/fit special-casing; validates units.
```88:112:pkg/imagelayout/engine/engine.go
canvasW := widthIn * settings.DPI
canvasH := heightIn * settings.DPI
...
contentW := canvasW - (ml + mr)
contentH := canvasH - (mt + mb)
...
units := strings.ToLower(strings.TrimSpace(settings.Units))
if units != "normalized" && units != "px" { return Inputs{}, fmt.Errorf("imagelayout: unsupported position units %q", settings.Units) }
```

- **ComputeViewport**: crops to requested ratio (or target ratio when crop-to-fill), then chooses cover/contain scale, applies user-scale, and converts normalized offsets to pixel offsets relative to canvas/content. Supports focus point to bias crop window.
```273:299:pkg/imagelayout/engine/engine.go
canvasRect := imagelayout.Rect{ X: inp.MarginLeftPx, Y: inp.MarginTopPx, W: inp.ContentW, H: inp.ContentH }
if inp.Mode != "page" { canvasRect = imagelayout.Rect{ X: 0, Y: 0, W: inp.ContentW, H: inp.ContentH } }
...
requestedRatio := sourceRatio
if inp.CropRatio != nil { requestedRatio = *inp.CropRatio } else if inp.CropToFill && targetRatio > 0 { requestedRatio = targetRatio }
```
```360:389:pkg/imagelayout/engine/engine.go
scaleX := safeDiv(targetW, sw)
scaleY := safeDiv(targetH, sh)
mode := "contain"
scale := math.Min(scaleX, scaleY)
if inp.CropToFill { mode = "cover"; scale = math.Max(scaleX, scaleY) }
scale *= inp.UserScale
...
targetRect := imagelayout.Rect{ X: canvasRect.X + tx, Y: canvasRect.Y + ty, W: dstW, H: dstH }
sourceRect := imagelayout.Rect{ X: sx, Y: sy, W: sw, H: sh }
```

- **Renderer**: crops to `SourceRect` and draws into `TargetRect` relative to `CanvasRect`. If scaling beyond canvas (user-scale > 1) causes `TargetRect` to extend outside the canvas, it computes and draws only the visible sub-rectangle to avoid sampling outside bounds.
```27:45:pkg/imagelayout/renderer.go
// Render produces a cropped and positioned image based on the viewport computation.
// The output canvas size is Result.CanvasRect (margins are already factored in).
// The source is cropped to Result.SourceRect and positioned at Result.TargetRect.
func Render(ctx RenderContext) (*RenderResult, error) {
  ...
  canvasW := int(ctx.Result.CanvasRect.W + 0.5)
  canvasH := int(ctx.Result.CanvasRect.H + 0.5)
  canvas := image.NewRGBA(image.Rect(0, 0, canvasW, canvasH))
  ...
}
```
```95:140:pkg/imagelayout/renderer.go
// Visible portion of target rect (intersected with canvas)
visibleTargetRect := fullTargetRect.Intersect(canvas.Bounds())
...
// Calculate which portion of source to draw when target extends outside canvas
scaleX := sourceWFloat / targetWFloat
scaleY := sourceHFloat / targetHFloat
...
srcSubRect := image.Rect(...).Intersect(croppedBounds)
if !srcSubRect.Empty() {
  xdraw.CatmullRom.Scale(canvas, visibleTargetRect, croppedSrc, srcSubRect, draw.Src, nil)
}
```

- **Additions vs original**:
  - Units: normalized or absolute px for both crop window and placement offsets.
  - Focus point: bias the crop window to a specific subject location.
  - Rich tracing: inputs and steps captured for debugging.
  - Encapsulation: settings/result stored with records for reproducibility.

### 2.2 pagelayout: page metrics and placement modes

- **Settings**: page size in inches + DPI, margins, spread flags, gutter width/overlap, and positioning mode.
```30:57:pkg/pagelayout/settings.go
type PageLayoutSettings struct {
  PageWidthIn, PageHeightIn, DPI float64
  MarginTopIn, MarginRightIn, MarginBottomIn, MarginLeftIn float64
  IsSpread bool; GutterWidthIn float64; GutterOverlapIn float64
  PositioningMode string // fill|absolute|snap
  ...
}
```

- **Renderer**: builds a full page canvas with background, then places the image according to positioning mode. If `LayoutResult` is provided and mode is `snap`, it uses the imagelayout `TargetRect` exactly; otherwise it uses a local cover fill into the content rect. It can optionally draw a page border and split spreads.
```69:97:pkg/pagelayout/renderer/renderer.go
case "snap":
  if ctx.LayoutResult != nil {
    dst := rectFromViewport(ctx.LayoutResult.TargetRect).Intersect(canvas.Bounds())
    if !dst.Empty() { xdraw.CatmullRom.Scale(canvas, dst, src, srcB, draw.Over, nil); break }
  }
  // Fallback to fill behaviour when no layout result is available.
  drawIntoTargetCover(canvas, target, src)
```
```223:265:pkg/pagelayout/renderer/renderer.go
// splitSpread: center split with gutter width and overlap
leftEnd := center - g/2 + overlap
rightStart := center + g/2 - overlap
left := image.NewRGBA(image.Rect(0, 0, leftW, H))
right := image.NewRGBA(image.Rect(0, 0, rightW, H))
```

- **Variants**: returns `full`, `thumbnail`, and for spreads `left`/`right` with inner dashed gutter markers.

### 2.3 Service orchestration

- **LayoutService** computes imagelayout results from template settings and assets, persists the JSON payload, and renders previews by delegating to the imagelayout renderer.
```300:322:pkg/services/layout.go
ctx := imagelayout.RenderContext{
  Source:         srcImg,
  Result:         computation.Result,
  ThumbnailMaxPx: 512,
}
result, err := imagelayout.Render(ctx)
return &ImageLayoutRenderResult{ Full: result.Full, Thumbnail: result.Thumbnail }, nil
```

---

## 3) Comparison: what changed, what we added, what could break

### 3.1 Conceptual mapping

- **Page mode** (TSX) ↔ imagelayout "page":
  - Both define a content rect by subtracting margins from a page canvas.
  - TSX draws a preview pass and clips; Go computes `CanvasRect` and `TargetRect` and renders only the visible portion when scaled beyond bounds.
  - TSX `pageCropFill` ↔ Go `CropToFill`.
  - TSX `pageCentering + anchor` / drag ↔ Go `PositionX/PositionY` (normalized or px) + `UserScale`.

- **Crop mode** (TSX) ↔ imagelayout "crop":
  - Fixed WxH or ratio, with cover/contain and anchors; Go adds optional Focus to bias crop window, and unit choice.

- **Fit mode** (TSX) ↔ imagelayout "fit":
  - TSX can fit width/height, optionally force both dims (cover). Go has `FitMode` and explicit pixel targets, with `CropToFill` semantics when forcing cover.

- **Spread mode** (TSX) ↔ pagelayout spread splitting:
  - TSX supports gutter position left/center/right; Go pagelayout currently centers the split and applies gutter width and per-page overlap symmetrically.
  - TSX draws gutter overlay visualization; Go adds dashed inner-edge markers on split page variants.

- **Rendering**:
  - TSX clips with 2D canvas; Go computes the visible source sub-rect when target extends beyond the canvas to minimize resampling artifacts and avoid drawing outside bounds.

### 3.2 Additions in modern Go version

- **Unit system**: normalized offsets ([-1..+1]) or absolute pixels for positions.
- **Focus point**: precise subject-aware crop alignment.
- **Trace**: structured step-by-step diagnostics persisted with results.
- **Persistence and reproducibility**: settings + results serialized with each laid-out record.
- **Separation of concerns**: pure computation (engine) vs pure rendering; service orchestrates IO and persistence.
- **Page renderer modes**: `snap` to use imagelayout results verbatim; `absolute` to place by inches; `fill` fallback.
- **Spread splitting**: standardized center split with overlap and visual markers.

### 3.3 Potential regressions or behavior changes

- **Gutter positioning flexibility**: Original supported `gutterPosition: left|center|right`. Current `pagelayout` split is always center-based. If left/right gutters are needed (e.g., single-page with non-central binding), this is a regression in flexibility.

- **Anchor behavior parity**: TSX anchor was supplied as [0..1] and mapped to translation; Go uses `PositionX/Y` in normalized [-1..1] or px and `AnchorPreset`. Parity is good, but templates must set the correct unit/scale/anchor to match old behavior. Misconfigured units could shift placement.

- **Cover clamping**: TSX explicitly clamps drag in cover mode; Go computes `positionOffsets` over free space, which naturally centers or reaches edges. With `UserScale > 1`, imagelayout renderer crops the visible sub-rect. Behavior should match visually, but edge rounding could differ by ≤1 px.

- **Page preview visualization**: TSX drew a semi-transparent pass showing the cropped-away area; Go does not include this visualization in the output (only the final content). This could be perceived as a missing debug aid, not a rendering bug.

- **Fit mode defaults**: TSX "fit" without crop-fill yields a resized image canvas dimension; imagelayout "fit" sets canvas to the fit size as content (margins 0) which is consistent, but callers expecting margins may need to use page mode instead.

- **Snap fallback**: `pagelayout` "snap" falls back to cover fill when `LayoutResult` is absent, which differs from TSX behavior that always used the interactive state. Ensure upstream always provides `LayoutResult` when precise placement is required.

### 3.4 Where things could have broken in migration

- **Templates that relied on left/right gutter positions** now always split at center.
- **Inconsistent unit defaults**: If `Units` not set, Go defaults to `normalized`; any legacy assumptions of pixel-based offsets would shift placement.
- **Orientation normalization**: `InputsFromSettings` normalizes paper to portrait/landscape by swapping inches; any downstream assumptions about width/height order must be compatible.
- **Rounding differences**: float→int rounding and sub-rect intersection introduce off-by-one differences vs canvas clipping. Usually benign, but tests should assert tolerances.

---

## 4) Recommendations and test plan

- **Equivalence tests**: For a matrix of source aspect ratios, page sizes, margins, anchors, and user scales, compare TSX outputs (reference images) with Go imagelayout renderer output. Allow a 1px tolerance on edges.
- **Gutter behavior tests**: Validate `pagelayout` spread split against expected left/right image widths for given `GutterWidthIn` and `GutterOverlapIn`. Decide whether to reintroduce left/right gutter positioning if needed.
- **Unit sanity tests**: Verify `normalized` vs `px` offsets map to expected target translations across scales and modes.
- **Focus point tests**: Ensure focus alignment yields predictable crop windows across ratios; this is a new capability.
- **Snap vs fill**: Ensure `snap` with `LayoutResult` is used wherever precise placement is critical; add guardrails in API to avoid silent fallback.

---

## 5) TL;DR

- The modern Go engine faithfully implements the original math (cover/contain, anchors, margins) while adding unit control, focus points, tracing, and reproducible records.
- Page-level rendering gained explicit modes (snap/absolute/fill) and standardized spread splitting; it lost configurable gutter position (left/right) compared to the prototype.
- Main regression risk is gutter positioning flexibility and subtle rounding differences; otherwise behavior should be equivalent or improved.
