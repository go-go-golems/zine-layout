# Image Layout Client Preview Implementation Plan

- **Date:** 2025-10-17
- **Owner:** Codex (GPT-5)
- **Context:** `web/src/views/tabs/ImageLayoutsTab.tsx`, `pkg/services/layout.go`, `pkg/serve/laid_out_images_routes.go`

## Goals

1. Keep the imagelayout geometry algorithm on the backend (single source of truth).
2. Reuse the computed viewport payload (`LayoutComputation`) to render a pixel-perfect preview in the browser.
3. Display both the backend PNG and the new client-rendered view inside the Image Template editor so behaviour can be compared side-by-side.
4. Deliver near real-time updates in the editor without waiting for the Go renderer to finish producing thumbnails.

## Current Flow

1. The editor posts overrides to `/projects/:id/laid-out-images` or `/laid-out-images/:id` (`createLaidOutImage`, `updateLaidOutImage` mutations).
2. `LayoutService.CreateLaidOutImage` and `RecomputeLaidOutImage` merge template settings, run `engine.ComputeViewport`, store the `LayoutComputation` JSON on the laid-out record, and enqueue/trigger PNG rendering.
3. The React tab (`ImageLayoutsTab`) polls the laid-out image list and, for previews, embeds `<img src="/api/laid-out-images/:id/preview?variant=...">`. Generation is slow because the Go renderer needs to crop the source file and rasterise the page.
4. The API already exposes the `LayoutComputation` payload inline on laid-out images and via `/laid-out-images/:id/computation`, but the UI only surfaces the raw JSON for debugging.

## Requirements & Constraints

- No duplication of the geometry math on the client; rely on the backend-produced `ViewportResult`.
- Use the asset’s stored width/height and project-relative URL (`Asset.url`) to fetch the source pixels.
- Respect orientation swaps performed in `InputsFromSettings` (landscape templates flip paper width/height before DPI scaling).
- Render margins, canvas area, and placed image so the preview matches the backend rasteriser (`renderer.RenderPage`).
- Keep the backend preview in place (for now) to visually diff the two outputs.
- Do not break existing laid-out image management flows or API contracts.

## Proposed Design

### Data Flow

1. Continue creating/updating laid-out preview records exactly as today to obtain fresh `LayoutComputation` payloads.
2. When `ImageLayoutsTab` receives a `LaidOutImage` result (either from the mutation response or via cache invalidation), extract:
   - `settings`: for DPI, paper size, margins, orientation.
   - `result.canvas_rect`, `result.target_rect`, `result.source_rect`, `result.scale`, `result.mode`.
3. Look up the selected preview asset to get the original image URL.

### Client Rendering

- Add a reusable React component (e.g. `ImageLayoutViewportPreview`) that accepts:
  - `asset: Asset`
  - `computation: ImageLayoutComputation`
  - Optional UI flags (show grid, highlight crop, etc. – future expansion).
- Inside the component:
  1. Derive the canonical page width/height in pixels by mirroring the orientation swap logic from `InputsFromSettings`:
     ```ts
     let wIn = settings.paper_width_in;
     let hIn = settings.paper_height_in;
     if (settings.orientation === 'landscape' && wIn < hIn) [wIn, hIn] = [hIn, wIn];
     if (settings.orientation === 'portrait' && wIn > hIn) [wIn, hIn] = [hIn, wIn];
     const pageWidthPx = Math.max(1, Math.round(wIn * settings.dpi));
     const pageHeightPx = Math.max(1, Math.round(hIn * settings.dpi));
     ```
  2. Compute margin thickness in pixels using the (possibly swapped) settings.
  3. Create a `<canvas>` with intrinsic size `pageWidthPx × pageHeightPx`. Scale it for display with CSS so it fits the preview card (e.g. clamp max width/height to 480 px).
  4. Once the asset image loads, draw:
     - Page background (white).
     - Margin guides (light gray strips) based on the margin sizes.
     - Canvas/content background (optionally dashed outline for debugging).
     - Cropped image: `ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh)` using `ViewportResult.source_rect` and `target_rect`.
     - Optional overlay to show crop rect vs. canvas for comparison (toggleable vis).
  5. Handle device pixel ratio (`dpr`) by scaling the canvas context once for crisp visuals.
- If the asset URL is missing, show a placeholder using the backend preview as fallback.
- The component re-renders when computation or asset ID changes and should debounce actual drawing to avoid thrashing (e.g. `useEffect` with `requestAnimationFrame` and cancellation tokens).

### UI Integration (`ImageLayoutsTab`)

- Replace the single preview box with a responsive layout showing two panels:
  1. **Client Preview** (new component).
  2. **Backend Preview** (existing `<img>` using `/preview` endpoint).
- Add a shared status header (computing/error/up-to-date) fed by the existing state machine.
- When edits are in-flight and no computation payload exists yet, both panels show the current placeholder.
- Continue surfacing metadata (canvas size, mode, rect numbers, JSON payload) below the previews.
- Optionally add a diff indicator if the backend PNG is still regenerating while the client preview is already up-to-date (e.g. comparing timestamps/versions).

### Backend Adjustments

- None strictly required; the current `create/update` endpoints deliver `result` inline and `/laid-out-images/:id/computation` already exists.
- We will:
  - Confirm that the RTK query selectors keep the latest `result` in cache even while thumbnails are pending.
  - Ensure the preview mutations (`createLaidOutImage`, `updateLaidOutImage`) handle partial overrides unchanged.
- Future consideration: expose a pure “compute only” endpoint (no persistence) for instant previews. Not needed for v1 because we piggy-back on the existing laid-out record.

## Implementation Steps

1. **Preview Component**
   - New file under `web/src/components/ImageLayoutViewportPreview.tsx`.
   - Implement canvas drawing logic, DPI/orientation handling, and clean-up hooks.
   - Provide props for optional styling (e.g. `className`, `maxSizePx`).
2. **Asset Preloading Hook**
   - Small utility (`useImageElement(url)`) to manage loading/error states and cache the `HTMLImageElement`.
3. **Tab Integration**
   - Import and render the component in `ImageLayoutsTab` where `previewResult` is available.
   - Pass `asset={previewAsset}` and `computation={previewComputation}`.
   - Preserve backend preview `<img>`; wrap both inside a grid with captions (“Client (HTML)”, “Server (PNG)”).
   - Ensure `previewImageVersion` refreshes still apply to the backend image only.
4. **Styling/UX**
   - Update status indicator to reflect when the algorithm result is fresh but the backend PNG might lag (e.g. add subtitle “PNG rendering may take a moment”).
   - Add tooltip or legend to clarify that both panes should look identical.
5. **Robustness**
   - Handle missing asset URLs (show message).
   - Guard against incomplete computation payloads (null checks).
   - Cancel pending draws if component unmounts or props change mid-render.
6. **Documentation**
   - Add inline comments referencing the Go engine for maintainers (why orientation swap is mirrored).
   - Mention the new preview pipeline in `doc/` or existing changelog if needed.

## Testing & Validation

- Manual:
  1. Load the Image Layouts tab, choose an asset + template, verify both previews appear and match.
  2. Tweak margins, crop ratio, anchor presets; confirm the client preview updates immediately once the computation payload returns.
  3. Inspect cases for `mode = crop` and `mode = fit` (ensure canvas rect is 0-based and margins are zero).
  4. Add explicit focus point overrides if available and compare outputs.
  5. Verify behaviour when backend PNG errors (client preview should still show).
- Automated (optional follow-up):
  - React unit test to ensure the component draws using supplied rects (mock canvas context).
  - Snapshot test comparing computed CSS scaling.

## Open Questions / Follow-Ups

- Do we want to short-circuit preview computation by skipping the laid-out record for template editing (compute-only endpoint)?
- Should the client preview support overlays (crop outline, guides) for debugging?
- Once parity is confirmed, can we hide the backend preview by default to save bandwidth?
- For pagelayout/spread previews, repeat the same model later using page render metadata.

