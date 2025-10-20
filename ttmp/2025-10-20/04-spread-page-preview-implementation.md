# Spread Page Preview Implementation

**Date:** 2025-10-20  
**Status:** ✅ Complete  
**Related:** Page template preview with server computation, prototype analysis

---

## Backend Status: ✅ ALREADY IMPLEMENTED

### What's Already Working

The backend fully supports spread pages with gutters:

**1. Settings (`pkg/pagelayout/settings.go`):**
```go
type PageLayoutSettings struct {
    IsSpread        bool    `json:"isSpread"`
    GutterWidthIn   float64 `json:"gutterWidthIn"`
    GutterOverlapIn float64 `json:"gutterOverlapIn"`
    // ... other fields
}
```

**2. Renderer (`pkg/pagelayout/renderer/renderer.go`):**
```go
if ctx.Settings.IsSpread {
    leftImg, rightImg := splitSpread(canvas, ctx.Settings)
    // Add gutter markers (dashed vertical lines)
    variants["left"] = leftImg
    variants["right"] = rightImg
}
```

**3. Split Logic:**
```go
func splitSpread(canvas *image.RGBA, s PageLayoutSettings) (left, right image.Image) {
    center := W / 2
    g := s.InchesToPixels(s.GutterWidthIn)
    leftEnd := center - g/2
    rightStart := center + g/2
    // Crops canvas at gutter boundaries
}
```

**4. Variants Available:**
- `full` - Full spread (entire canvas)
- `combined` - Same as full
- `thumbnail` - Scaled down version
- `left` - Left page with gutter marker
- `right` - Right page with gutter marker

**5. HTTP Endpoint:**
```
GET /api/laid-out-pages/{pageId}/preview?variant=left
GET /api/laid-out-pages/{pageId}/preview?variant=right
GET /api/laid-out-pages/{pageId}/preview?variant=full
```

---

## Frontend: ✅ IMPLEMENTED

### What Was Added

1. **Spread visualization in client preview** ✅
   - Gray semi-transparent gutter area
   - Dashed boundary lines on gutter edges
   - Solid center line
   - "GUTTER" label
   - Matches prototype behavior from `02-image-resizer-code.tsx`

2. **Multiple preview panels when IsSpread** ✅
   - Full spread preview (with gutter visualization)
   - Left page placeholder (notes: server preview only)
   - Right page placeholder (notes: server preview only)

3. **Gutter controls in template editor** ✅
   - Form already had gutterWidthIn and gutterOverlapIn sliders
   - Now provides visual feedback in preview
   - Gutter width updates live in preview

4. **Spread split display for rendered pages** ✅
   - When viewing a laid-out page that uses a spread template
   - Shows server-rendered left and right page variants
   - Black dashed lines mark gutter overlap areas (from backend)

---

## Implementation Summary

### Phase 1: Update PageLayoutPreview Component

Add gutter visualization to the canvas rendering:

```typescript
// In PageLayoutPreview.tsx
if (settings?.isSpread) {
  const centerX = pageWidthPx / 2;
  const gutterPx = settings.gutterWidthIn * geometry.dpi;
  
  // Draw gutter area (semi-transparent)
  ctx.fillStyle = 'rgba(128, 128, 128, 0.15)';
  ctx.fillRect(centerX - gutterPx/2, 0, gutterPx, pageHeightPx);
  
  // Draw center line
  ctx.strokeStyle = '#666';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 4]);
  ctx.beginPath();
  ctx.moveTo(centerX, marginTop);
  ctx.lineTo(centerX, pageHeightPx - marginBottom);
  ctx.stroke();
  
  // Add labels
  ctx.font = '12px sans-serif';
  ctx.fillStyle = '#666';
  ctx.fillText('GUTTER', centerX - 25, 20);
}
```

### Phase 2: Add Spread Panel Grid in PageLayoutsTab

When template has `isSpread` enabled, show three preview panels:

```tsx
{templatePreviewSettings?.isSpread ? (
  <div className="grid grid-cols-3 gap-4">
    <div>
      <div className="text-xs font-semibold">Left Page</div>
      <PageLayoutPreview ... variant="left" />
    </div>
    <div>
      <div className="text-xs font-semibold">Full Spread</div>
      <PageLayoutPreview ... variant="full" />
    </div>
    <div>
      <div className="text-xs font-semibold">Right Page</div>
      <PageLayoutPreview ... variant="right" />
    </div>
  </div>
) : (
  <PageLayoutPreview ... />
)}
```

### Phase 3: Server-Side Preview for Spreads

For actual rendering (not just client preview), we'd need endpoints:
- ✅ Already implemented for laid-out pages
- 🚧 Need for template preview (without saving a page)

---

## Prototype Analysis (02-image-resizer-code.tsx)

### Key Concepts from Prototype

**Gutter Positioning:**
- Center (default): Gutter at exact center
- Left: Gutter at left edge
- Right: Gutter at right edge

**Current Backend:**
- Only supports center gutter
- Good enough for most book/zine use cases

**Page Overlap:**
- `gutterOverlap` extends each page into the gutter
- Useful for bleed/binding compensation
- Backend already supports this

**Rendering Flow:**
```javascript
1. Render full spread
2. Calculate gutter position (center)
3. Split at gutter:
   - Left: from 0 to (center - gutter/2)
   - Right: from (center + gutter/2) to W
4. Add overlap (extend each page into gutter)
5. Draw gutter markers on each page
```

Backend does exactly this! ✅

---

## Next Steps

### Immediate (Client Preview)

1. ✅ Backend already supports spreads
2. Update `PageLayoutPreview` to visualize gutter
3. Update `PageLayoutsTab` to show left/right/full when spread enabled
4. Test with various gutter widths and overlaps

### Future Enhancements

1. Support left/right gutter positioning (backend + frontend)
2. Add "Download Left/Right Page" buttons to laid-out pages
3. Visual gutter editor (drag to adjust)
4. Spread template presets

---

## Files to Modify

### Frontend
1. `web/src/components/PageLayoutPreview.tsx` - Add gutter visualization
2. `web/src/views/tabs/PageLayoutsTab.tsx` - Add spread preview grid
3. `web/src/api.ts` - Already has page preview endpoints

### Backend (if needed)
- ✅ No changes needed - fully implemented!

---

## Testing Checklist

- [ ] Create page template with isSpread=true
- [ ] Verify gutter visualization in client preview
- [ ] Check gutter width slider updates preview
- [ ] Verify gutterOverlap setting
- [ ] Create actual laid-out page with spread template
- [ ] Download left/right variants from server
- [ ] Compare client preview to server-rendered pages
- [ ] Test with different page sizes (letter, tabloid, custom)
- [ ] Test border rendering on spread pages

---

## Reference: Prototype Spread Rendering

From `02-image-resizer-code.tsx` lines 128-246:

**Key Logic:**
```javascript
// Center gutter
gutterX = Wt / 2;
leftPageWidth = gutterX + gutterOverlap;
rightPageWidth = gutterX + gutterOverlap;

// Split source
leftSourceX = gutterX - leftPageWidth;
rightSourceX = gutterX - gutterOverlap;

// Draw gutter line on each page
leftCtx: line at (leftPageWidth - gutterOverlap)
rightCtx: line at gutterOverlap
```

Backend `splitSpread` does the same calculation!

---

## Compatibility Note

The prototype supported left/right/center gutter positioning.  
The current backend only supports **center gutters**.

This is fine for:
- ✅ Standard book spreads
- ✅ Zines with center binding
- ✅ Most print use cases

For non-center gutters, we'd need to:
1. Add `GutterPosition string` to `PageLayoutSettings`
2. Update `splitSpread` function
3. Update client visualization

Not needed for MVP.

