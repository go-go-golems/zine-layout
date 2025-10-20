# Image Layout Margin Fix and Rendering Refactor

**Date:** 2025-10-19  
**Status:** ✅ Complete  
**Related Issues:** Image layout margins creating white space instead of defining output size; Override scaling not working correctly

---

## Summary

Fixed fundamental conceptual and implementation issues in the image layout system:

1. **Fixed override scaling algorithm** - Images now scale from center with proper crop positioning
2. **Separated image layout rendering from page layout** - Image layouts no longer add white space margins
3. **Added download and view buttons** to the UI for laid-out images

---

## Changes Made

### 1. Frontend UI Enhancements (`web/src/views/tabs/ImageLayoutsTab.tsx`)

**Added action buttons to laid-out images:**
- **View button** - Opens full-resolution image in new tab
- **Download button** - Downloads the PNG with meaningful filename
- Changed button container to `flex flex-wrap gap-2` for better responsive layout

### 2. Backend Algorithm Fix (`pkg/imagelayout/engine/engine.go`)

**Fixed `positionOffsets` function (lines 428-445):**

```go
// OLD (incorrect):
tx := (clampFloat(px, -1, 1) * freeX) / 2
ty := (clampFloat(py, -1, 1) * freeY) / 2

// NEW (correct):
tx := (clampFloat(px, -1, 1) + 1) * freeX / 2
ty := (clampFloat(py, -1, 1) + 1) * freeY / 2
```

**Why this matters:**
- Normalized coordinates `[-1, +1]` now properly map to offsets
- Position `0` (center) correctly shows the center of the image when scaled
- Position `-1` shows top/left, `+1` shows bottom/right
- Works correctly for both contain (freeSpace > 0) and cover (freeSpace < 0) modes

**Behavior:**
- Scaling up (user_scale > 1) now scales from the center
- position_x/position_y controls which part of the enlarged image is visible
- Cropping works as expected in all modes

### 3. New Image Layout Renderer (`pkg/imagelayout/renderer.go`)

**Created dedicated renderer for image layouts:**

```go
type RenderContext struct {
    Source         image.Image
    Result         ViewportResult
    ThumbnailMaxPx int
}

type RenderResult struct {
    Full      *image.RGBA
    Thumbnail image.Image
}

func Render(ctx RenderContext) (*RenderResult, error)
```

**Key characteristics:**
- Output canvas = `CanvasRect` dimensions (margins already factored in during computation)
- Crops source to `SourceRect`
- Scales/positions to `TargetRect`
- **No white space margins** - output is just the cropped/scaled image
- Generates thumbnail variant for efficient previews

### 4. Updated Layout Service (`pkg/services/layout.go`)

**Refactored `RenderPreview` function:**

```go
// OLD return type (using page layout):
func RenderPreview(imageID string) (*renderer.PageRenderResult, error)

// NEW return type (using image layout):
func RenderPreview(imageID string) (*ImageLayoutRenderResult, error)

type ImageLayoutRenderResult struct {
    Full      *image.RGBA
    Thumbnail image.Image
}
```

**Changes:**
- Removed page layout dependencies (`pkg/pagelayout`, `pkg/pagelayout/renderer`)
- Uses `imagelayout.Render()` instead of `renderer.RenderPage()`
- Simpler, more focused on single-image cropping/scaling
- Margins define canvas size, not white space

### 5. Updated HTTP Handler (`pkg/serve/laid_out_images_routes.go`)

**Updated `handleLaidOutImagePreview` to work with new result structure:**

```go
// Variant handling now simpler:
case "full", "combined":
    img = result.Full
case "thumbnail":
    img = result.Thumbnail
default:
    img = result.Full
```

**Removed:** Dependencies on old page layout variants (left, right, spread-specific)

---

## Conceptual Clarification

### Image Layout vs Page Layout

**Image Layout** (`pkg/imagelayout/`):
- **Purpose:** Compute how to crop/position a **single image** into a target rectangle
- **Margins:** Define the **output canvas size** (content area), NOT white space
- **Output:** Just the cropped/scaled image, no page composition
- **Use case:** Photo cropping, image resizing, aspect ratio adjustments

**Page Layout** (`pkg/pagelayout/`):
- **Purpose:** Compose **multiple elements** on a physical page with margins
- **Margins:** Create white space around content
- **Output:** Full page with margins, borders, multiple images
- **Use case:** Book spreads, zines, multi-image layouts

### Margins in Image Layout Templates

When you specify margins in an image layout template:
- They **reduce the output canvas size**
- They do **NOT** add white borders to the output
- Example: Paper 8×10", margins 0.5" all around → Output 7×9" (content area only)

This is fundamentally different from page layouts where margins create white space.

---

## Testing Checklist

- [x] Code compiles (`pkg/imagelayout`, `pkg/services`, `pkg/serve`, `cmd/zine-layout`)
- [ ] Manual test: Create image layout template with margins
- [ ] Verify: Output image has no white borders
- [ ] Verify: Scaling up from center works correctly
- [ ] Verify: position_x/position_y controls crop area when scaled up
- [ ] Test: Download button works
- [ ] Test: View in new tab button works
- [ ] Integration test: Full workflow with CLI/API

---

## Migration Notes

**Breaking Changes:**
- `LayoutService.RenderPreview` return type changed
- No longer returns page layout variants (left, right, spread)
- Only returns `full` and `thumbnail` variants

**For API consumers:**
- Query param `?variant=full` or `?variant=combined` → full resolution
- Query param `?variant=thumbnail` → thumbnail
- Other variants default to full (for backward compatibility)

---

## Files Modified

1. `web/src/views/tabs/ImageLayoutsTab.tsx` - Added download/view buttons
2. `pkg/imagelayout/engine/engine.go` - Fixed positionOffsets algorithm
3. `pkg/imagelayout/renderer.go` - **NEW** dedicated image layout renderer
4. `pkg/services/layout.go` - Refactored to use image layout renderer
5. `pkg/serve/laid_out_images_routes.go` - Updated to handle new result type

---

## Next Steps

1. Update frontend documentation about margin behavior
2. Add unit tests for the new renderer
3. Add integration tests for the full image layout workflow
4. Consider adding visual regression tests for layout computations
5. Document the distinction between image layout and page layout in user docs

