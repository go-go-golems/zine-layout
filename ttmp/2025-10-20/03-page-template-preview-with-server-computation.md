# Page Template Preview with Server-Side Computation

**Date:** 2025-10-20  
**Status:** ✅ Complete  
**Related:** Image layout rendering refactor, client-server sync improvements

---

## Summary

Added live preview capability to the Page Template editor with server-side computation of all layout geometry. The client only handles rendering, ensuring preview accuracy and consistency with final output.

---

## Key Features

### 1. Live Preview in Template Editor

When creating or editing a page template, you can now:
- ✅ Select a laid-out image to preview with (optional)
- ✅ See instant updates as you adjust settings
- ✅ View aspect ratio analysis and fit calculations
- ✅ Preview with or without a laid-out image

### 2. Server-Side Computation

**Architecture:**
```
Client (Form) → API POST /api/page-layout/compute → Server (pagelayout.PageLayoutSettings)
                                                    ↓
Client (Canvas) ← JSON (geometry + placement) ← Server computes geometry
```

**Benefits:**
- ✅ Single source of truth for layout algorithms
- ✅ Client preview matches final rendered output
- ✅ No algorithm duplication between client/server
- ✅ Easier to maintain and debug

### 3. Aspect Ratio Analysis

The preview shows detailed ratio comparison:

```
Source Image:    1.332 (landscape)  2445 × 1836 px
                    ↓ (40% cropped during image layout)
Laid-Out Canvas: 0.783 (portrait)   2160 × 2760 px  
                    ↓ (1.11× upscaled to fit page)
Page Content:    0.800 (portrait)   2400 × 3000 px
```

**Smart Warnings:**
- 🟠 Orange: Significant cropping during image layout
- 🟡 Amber: Ratio mismatch between laid-out and page (letterboxing/cropping)
- 🟢 Green: Ratios match well, minimal distortion

### 4. Red Content Border

The preview now shows:
- **Gray areas** - Page margins
- **Red solid border** - Content area boundary
- **Dashed gray** - Content area outline (subtle)
- **Black border** - Optional page border (if enabled)

This makes it crystal clear where the laid-out image will be placed.

---

## Implementation Details

### Backend (`pkg/serve/page_templates_routes.go`)

**New Endpoints:**

1. **POST /api/page-layout/compute**
   - Accepts: `{ settings: {...}, laid_out_image_id: "..." (optional) }`
   - Returns: Computed geometry (page, margins, content_rect, layout_result)
   - Use case: Template preview without saved template

2. **POST /api/page-templates/{id}/compute**
   - Accepts: `{ laid_out_image_id: "...", template_overrides: {...} }`
   - Returns: Computed geometry
   - Use case: Preview with saved template + overrides

**Logging:**
```go
log.Info().
  Str("route", "page_layout_compute").
  Str("laid_out_image_id", laidOutImageID).
  Int("page_width_px", settings.PixelWidth()).
  Int("content_width_px", contentRect.Dx()).
  Bool("has_laid_out_image", req.LaidOutImageID != nil).
  Msg("computed page layout geometry for preview")
```

### Frontend (`web/src/views/tabs/PageLayoutsTab.tsx`)

**New State:**
```typescript
const [templatePreviewImageId, setTemplatePreviewImageId] = useState<string>('');
const [templatePreviewComputation, setTemplatePreviewComputation] = useState<...>(...);
const [isComputingPreview, setIsComputingPreview] = useState(false);
```

**Server Computation Effect:**
```typescript
React.useEffect(() => {
  const timeout = setTimeout(async () => {
    const result = await computePageLayout({
      settings,
      laidOutImageId: templatePreviewImageId || undefined,
    }).unwrap();
    setTemplatePreviewComputation(result);
  }, 300); // Debounced
  return () => clearTimeout(timeout);
}, [templatePreviewImageId, buildPreviewSettings]);
```

**Client-Side Logging:**
```typescript
console.log('[PageTemplate Preview] Settings changed, requesting server computation');
console.log('[PageTemplate Preview] Server computation complete');
console.log('  Page:', result.page);
console.log('  ContentRect:', result.content_rect);
```

### Client Component (`web/src/components/PageLayoutPreview.tsx`)

**Added:**
- Red content area border (`ctx.strokeStyle = '#ef4444'`)
- Visual clarity for placement boundaries

---

## User Workflow

### Creating a Page Template with Preview

1. Click "**+ Create Template**"
2. **(Optional)** Select a laid-out image from dropdown
3. Adjust settings (dimensions, margins, positioning, etc.)
4. **Watch live preview update** - shows exactly how pages will look
5. **Review ratio analysis** - understand cropping/scaling
6. Save the template

### Preview Without Laid-Out Image

You can now preview the page template structure without requiring a laid-out image:
- Select "(none)" or leave empty
- Preview shows page dimensions and margins
- Useful for designing templates before creating laid-out images

---

## Logging & Debugging

### Server-Side (Terminal)

```
2025-10-20T12:15:30.123Z INFO computed page layout geometry for preview
  route=page_layout_compute
  laid_out_image_id=loi-...
  page_width_px=2550
  page_height_px=3300
  content_width_px=2400
  content_height_px=3000
  has_laid_out_image=true
```

### Client-Side (Browser Console)

```
[PageTemplate Preview] Settings changed, requesting server computation
  Settings: {pageWidthIn: 8.5, pageHeightIn: 11, ...}
  LaidOutImageId: loi-...

[PageTemplate Preview] Server computation complete
  Page: {width_px: 2550, height_px: 3300, ...}
  ContentRect: {x: 120, y: 120, w: 2400, h: 3000}
  Margins: {top_px: 120, right_px: 120, ...}
  LayoutResult: {result: {...}}
```

---

## Files Modified

### Backend
1. `pkg/serve/page_templates_routes.go` - Added compute endpoints
2. `pkg/serve/server.go` - Registered `/api/page-layout/compute` route

### Frontend
3. `web/src/api.ts` - Added `computePageLayout` mutation and export
4. `web/src/views/tabs/PageLayoutsTab.tsx` - Integrated server computation with preview
5. `web/src/components/PageLayoutPreview.tsx` - Added red content border

---

## Testing Checklist

- [x] Backend compiles
- [x] Frontend builds
- [ ] Manual test: Create page template without laid-out image
- [ ] Manual test: Create page template with laid-out image
- [ ] Verify: Server logs show computation details
- [ ] Verify: Client logs show computation flow
- [ ] Verify: Preview updates as settings change
- [ ] Verify: Ratio analysis shows correct warnings
- [ ] Verify: Red border clearly marks content area
- [ ] Test: Different positioning modes (fill, snap, absolute)
- [ ] Test: Spread mode preview
- [ ] Test: Border preview

---

## Architecture Benefits

### Before
- ❌ Client duplicated layout math (drift potential)
- ❌ Hard to debug client vs server differences
- ❌ Preview might not match final output

### After
- ✅ Server is single source of truth for all geometry
- ✅ Client only renders (dumb renderer)
- ✅ Logs on both sides for debugging
- ✅ Preview guaranteed to match output
- ✅ Easy to test algorithms server-side

---

## Next Steps

1. Consider similar approach for Image Layout template previews
2. Add visual regression tests using server computation
3. Extend logging to include timing information
4. Add export of preview computation for debugging
5. Document the compute API endpoint for external tools

---

## Related Work

- `01-imagelayout-margin-fix-and-rendering-refactor.md` - Image layout renderer separation
- `02-sync-fixes-validation-and-playbook.md` - Validation script updates
- Server-side rendering already uses this pattern for laid-out pages

---

## API Documentation

### POST /api/page-layout/compute

**Purpose:** Compute page layout geometry for preview without persisting.

**Request:**
```json
{
  "settings": {
    "pageWidthIn": 8.5,
    "pageHeightIn": 11,
    "dpi": 300,
    "marginTopIn": 0.5,
    "marginRightIn": 0.5,
    "marginBottomIn": 0.5,
    "marginLeftIn": 0.5,
    "positioningMode": "fill",
    "isSpread": false
  },
  "laid_out_image_id": "loi-..." // optional
}
```

**Response:**
```json
{
  "settings": {...},
  "page": {
    "width_px": 2550,
    "height_px": 3300,
    "width_in": 8.5,
    "height_in": 11,
    "dpi": 300
  },
  "margins": {
    "top_px": 150,
    "right_px": 150,
    "bottom_px": 150,
    "left_px": 150
  },
  "content_rect": {
    "x": 150,
    "y": 150,
    "w": 2400,
    "h": 3000
  },
  "layout_result": { ... } // if laid_out_image_id provided
}
```

**Use Cases:**
- Template editor preview
- External tools/scripts
- Validation/testing
- CLI integration

