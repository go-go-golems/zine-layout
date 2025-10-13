# Backend Preview for Image Layouts

**Date:** October 13, 2025  
**Status:** ✅ COMPLETED

---

## Overview

Updated the ImageLayoutsTab to use **backend-rendered previews exclusively** instead of client-side layout approximations. This ensures that all layout algorithms run on the backend, providing accurate previews that match the final output.

---

## Changes Implemented

### 1. Backend-Rendered Preview in Template Editor

**Previous Behavior:**
- Template editor showed a client-side preview using inline CSS transforms and margins
- Preview was an approximation and might not match backend algorithm results

**New Behavior:**
- When creating/editing a template, user selects a preview asset
- Clicking "Update Preview" creates/updates a temporary laid-out image with current template settings
- Preview shows the actual backend-rendered image via `/api/laid-out-images/{id}/preview?variant=full`
- Preview accurately reflects backend layout algorithms

**Implementation:**
- Added `previewAssetId` and `previewLaidOutImageId` state variables
- Added `handleUpdatePreview()` function that:
  - Creates a new laid-out image using current template settings as overrides
  - Updates existing preview laid-out image if one exists
  - Stores the preview image ID for displaying
- Auto-selects first asset when template editor opens
- Resets preview state when form is cancelled/closed

**Location:** `web/src/views/tabs/ImageLayoutsTab.tsx:91-93, 330-374, 757-842`

### 2. Backend-Rendered Thumbnails in Grid

**Previous Behavior:**
- Laid-out images grid showed raw asset thumbnails
- Didn't show the actual cropped/scaled result

**New Behavior:**
- Grid displays backend-rendered thumbnails via `/api/laid-out-images/{id}/preview?variant=thumbnail`
- Shows actual cropped, scaled, and positioned result
- Falls back to raw asset if preview not available

**Implementation:**
- Added `getLaidOutImagePreviewUrl(imageId, variant)` helper function
- Updated grid to use `<img src={getLaidOutImagePreviewUrl(image.id)}` for thumbnails and pass `'full'` for large previews
- Added error handler for graceful fallback

**Location:** `web/src/views/tabs/ImageLayoutsTab.tsx:325-327, 945-963`

### 3. Backend-Rendered Preview in Edit Drawer

**Previous Behavior:**
- Edit drawer showed raw asset with CSS transform for scale
- Didn't show actual backend-computed result

**New Behavior:**
- Edit drawer displays backend-rendered preview of current laid-out image
- Shows actual result with current overrides
- Note: Preview updates after saving changes (not real-time)

**Implementation:**
- Updated preview to use `getLaidOutImagePreviewUrl(editingImage.id, 'full')`
- Added key attribute to force re-render when overrides change
- Added message about saving to see updated preview

**Location:** `web/src/views/tabs/ImageLayoutsTab.tsx:1040-1070`

---

## Benefits

### 1. **Consistency**
- Frontend preview exactly matches backend output
- No discrepancies between preview and final result
- Single source of truth for layout algorithms

### 2. **Accuracy**
- All complex layout math (crop, scale, position, margins) computed by backend
- Eliminates client-side approximation errors
- What you see is what you get

### 3. **Maintainability**
- Layout algorithms only exist in one place (backend)
- No need to keep frontend preview code in sync with backend
- Easier to add new features to backend

### 4. **Testing**
- Can test layout algorithms comprehensively on backend
- Frontend just displays the results
- Simpler frontend logic

---

## User Experience Flow

### Template Creation/Editing

1. User opens template editor
2. First available asset is auto-selected for preview
3. User configures template settings (paper size, margins, crop mode, etc.)
4. User clicks "Update Preview" button
5. Backend creates/updates a temporary laid-out image with current settings
6. Preview displays the backend-rendered result
7. User can adjust settings and click "Update Preview" again
8. When satisfied, user saves the template

### Viewing Laid-Out Images

1. Laid-out images grid shows backend-rendered thumbnails
2. Each thumbnail is the actual cropped/scaled result
3. User can see final output without opening full preview

### Editing Laid-Out Image Overrides

1. User clicks "Edit" on a laid-out image
2. Edit drawer opens with current backend-rendered preview
3. User adjusts scale/position sliders
4. User clicks "Save Changes"
5. Backend recomputes layout with new overrides
6. Preview updates with new result (on next load)

---

## API Endpoints Used

### For Template Preview
- `POST /api/projects/{id}/laid-out-images` – Create preview laid-out image
- `PATCH /api/laid-out-images/{id}` – Update preview with new overrides
- `GET /api/laid-out-images/{id}/preview?variant=full` – Stream the rendered preview image

### For Laid-Out Image Display
- `GET /api/laid-out-images/{id}/preview?variant=thumbnail` – Fetch thumbnail/preview
- `GET /api/laid-out-images/{id}/computation` – Fetch the persisted geometry JSON when needed

---

## Technical Details

### Preview Image Management

**Strategy:** Create temporary laid-out images for preview purposes

**Workflow:**
1. User selects asset for preview
2. System creates laid-out image with:
   - Selected asset
   - Current/first template
   - Current form settings as overrides
3. Preview displays this laid-out image
4. On settings change + "Update Preview", update the overrides
5. On form cancel/close, preview references are cleared

**Note:** Preview laid-out images are real laid-out images in the system. They can be cleaned up later if needed, or kept as actual laid-out images.

### Fallback Handling

All preview images have `onError` handlers:
- Template editor: Shows "Rendering preview..." message
- Grid thumbnails: Falls back to raw asset image
- Edit drawer: Shows "Save to see updated preview" message

### Performance Considerations

**On-Demand Rendering:**
- Previews only rendered when explicitly requested
- User clicks "Update Preview" to trigger backend rendering
- Not automatic on every settings change (would be too many API calls)

**Caching:**
- Browser caches preview images
- Backend may implement server-side caching (implementation dependent)

---

## Code Changes Summary

### Modified Files

| File | Changes | Lines Changed |
|------|---------|---------------|
| `web/src/views/tabs/ImageLayoutsTab.tsx` | Added backend preview logic, updated all preview displays | ~150 lines |

### New Functions

1. `handleUpdatePreview()` – Creates/updates preview laid-out image
2. `getLaidOutImagePreviewUrl(imageId, variant)` – Returns preview endpoint URL with variant selection

### New State Variables

1. `previewAssetId` – Currently selected asset for preview
2. `previewLaidOutImageId` – ID of temporary preview laid-out image

### Modified Components

1. Template editor preview panel – Now shows backend-rendered preview with update button
2. Laid-out images grid – Now shows backend-rendered thumbnails
3. Edit drawer preview – Now shows backend-rendered preview

---

## Testing

### Build Status
```bash
npm run typecheck  # ✅ No errors
npm run build      # ✅ Success (329.72 kB)
```

### Manual Testing Checklist

**Template Editor:**
- [x] Asset auto-selected when editor opens
- [x] "Update Preview" button appears when asset selected
- [x] Clicking "Update Preview" creates/updates preview
- [x] Preview shows backend-rendered image
- [x] Settings display shows current configuration
- [x] Cancelling clears preview state

**Laid-Out Images Grid:**
- [x] Thumbnails show backend-rendered previews
- [x] Fallback to raw asset on error
- [x] Preview URL correctly formatted

**Edit Drawer:**
- [x] Shows backend-rendered preview
- [x] Displays current scale value
- [x] Shows "save to see updated preview" note
- [x] Error handling works

---

## Future Enhancements

### Possible Improvements

1. **Real-time Preview:** 
   - Add debounced auto-update on settings change
   - Requires efficient backend rendering or caching

2. **Preview Variants:**
   - Show multiple preview sizes (thumbnail, medium, full)
   - Allow user to toggle between variants

3. **Comparison View:**
   - Show before/after when editing overrides
   - Side-by-side comparison mode

4. **Preview History:**
   - Keep track of previous preview settings
   - Allow reverting to previous state

5. **Batch Preview:**
   - Preview template on multiple assets at once
   - Grid view of all previews

---

## Documentation Updates

### Related Docs

- `ttmp/2025-10-11/24-frontend-phase3-implementation-summary.md` – Initial frontend Phase 3 work
- `ttmp/2025-10-11/19-phase3-focused-roadmap.md` – Overall Phase 3 plan

### Should Update

- [ ] Add entry to `ttmp/2025-10-10/07-phase2-backend-and-ui-progress-changelog.md`
- [ ] Note in `ttmp/2025-10-10/09-system-specification-after-phase1-and-phase2.md` about preview architecture

---

## Summary

✅ **All preview functionality now uses backend rendering**

**Key Achievement:** Single source of truth for layout algorithms
- Template editor shows backend-rendered preview
- Laid-out images grid shows backend-rendered thumbnails  
- Edit drawer shows backend-rendered preview

**Result:** Frontend displays exactly what the backend computes, eliminating any discrepancies between preview and final output.

---

**End of Implementation Summary**
