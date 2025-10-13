# Zine Layout System: End-to-End Workflow Analysis (Backend, Algorithms, UI)

## 1) Scope and Goal
This document inventories the workflow from assets to zine export, and evaluates completeness across backend routes/services, data schema, core algorithms, and frontend screens. It highlights what exists, how it works, and gaps or next actions.

## 2) High-Level Workflow and Resources
- Upload images → `assets`
- Order images → `image_sequences`
- Create image layout templates → `image_layout_templates`
- Apply template to asset(s) → `laid_out_images` (stores viewport computation result)
- Create page templates → `page_templates` (page size/margins/spread/placement)
- Create laid out pages from template + laid-out image → `laid_out_pages` (renders to PNG variants)
- Assemble laid-out pages into a zine → `zines` + `zine_pages`
- Impose zine pages onto print sheets and export PDF → `services.ImpositionService`, `/api/zines/:id/export`

Key backend packages:
- `pkg/serve/…` API routes and response mapping
- `pkg/services/…` domain services (layout, pages, zines, imposition)
- `pkg/repo/sqlite/…` schema and repositories
- `pkg/imagelayout/…` viewport placement engine
- `pkg/pagelayout/…` page sizing + renderer
- `pkg/export/pdf.go` PDF export from imposed sheets

Frontend:
- `web/src/api.ts` RTK Query endpoints for all above resources
- Tabs: `ImageLayoutsTab.tsx`, `PageLayoutsTab.tsx`, `ZineTab.tsx`

## 3) Backend API Inventory

### Projects and Assets
- `GET /api/projects` | `POST /api/projects`
- `GET /api/projects/:id` | `PATCH /api/projects/:id` | `DELETE /api/projects/:id`
- `GET /api/projects/:id/assets`
- Upload images (PNG): `POST /api/projects/:id/images` (multipart `images[]`)
- Asset resource: `GET /api/assets/:id` | `DELETE /api/assets/:id`

Notes:
- Files saved under `DataRoot/projects/<id>/images/NNNN.png` with dimensions recorded; asset JSON includes `rel_path` and a `url` served under `/projects/...`.

### Image Sequences (ordering raw assets)
- Project: `GET|POST /api/projects/:id/image-sequences`
- Resource: `GET|PATCH|PUT|DELETE /api/image-sequences/:id`
- Items: `GET|POST|PUT /api/image-sequences/:id/items` | `DELETE /api/image-sequences/:id/items/:position`

### Image Layout Templates and Laid-Out Images
- Templates (global): `GET|POST /api/image-layout-templates`
- Template by id: `GET|PATCH|PUT|DELETE /api/image-layout-templates/:id`
- Templates (project): `GET|POST /api/projects/:id/image-layout-templates`
- Laid-out images (project): `GET|POST /api/projects/:id/laid-out-images`
- Laid-out image resource: `GET|PATCH|PUT|DELETE /api/laid-out-images/:id`
- Laid-out image preview: `GET /api/laid-out-images/:id/preview?[variant=thumbnail|full|combined]` (streams the rendered PNG using the persisted geometry)
- Laid-out image computation: `GET /api/laid-out-images/:id/computation` (returns the persisted settings/result payload)

Notes:
- Creating laid-out image calls `LayoutService.CreateLaidOutImage`, which runs the imagelayout engine and persists `{settings,result,trace}`.

### Layout Sequences (ordering laid-out images)
- Project: `GET|POST /api/projects/:id/layout-sequences`
- Resource: `GET|PATCH|PUT|DELETE /api/layout-sequences/:id`
- Items: `GET|POST|PUT /api/layout-sequences/:id/items` | `DELETE /api/layout-sequences/:id/items/:position`

### Page Templates and Laid-Out Pages
- Templates (global): `GET|POST /api/page-templates`
- Template by id: `GET|PATCH|PUT|DELETE /api/page-templates/:id`
- Templates (project): `GET|POST /api/projects/:id/page-templates`
- Laid-out pages (project): `GET|POST /api/projects/:id/laid-out-pages`
- Laid-out page: `GET|PATCH|PUT|DELETE /api/laid-out-pages/:id`
- Laid-out page preview (streams file): `GET /api/laid-out-pages/:id/preview?variant=thumbnail|full|combined|left|right`
- Laid-out page export (streams file): `GET /api/laid-out-pages/:id/export?variant=full|combined|left|right`

Notes:
- Creating a laid-out page does not render immediately. Preview/Export triggers `PagesService.RenderPage` which draws variants to disk and persists a `result_json` manifest containing variant file paths.

### Zines and Export
- Zines (project): `GET|POST /api/projects/:id/zines`
- Zine resource: `GET|PATCH|PUT|DELETE /api/zines/:id`
- Zine pages: `GET|PUT /api/zines/:id/pages`
- Zine PDF export (imposition): `GET /api/zines/:id/export?preset=<presetId>&dpi=300`

Notes:
- Export assembles laid-out pages via `ImpositionService.ImposeZine` and emits a PDF using `export.SheetsToPDF`.

## 4) Data Model and SQLite Schema
Tables: `projects`, `assets`, `image_layout_templates`, `laid_out_images`, `image_sequences` + `image_sequence_items`, `layout_sequences` + `layout_sequence_items`, `page_templates`, `laid_out_pages`, `zines`, `zine_pages`.
- FKs link ownership to projects; items link to parents; `result_json` fields store computed metadata (for laid-out images and pages).
- Indices provided for common queries; `ON DELETE` behavior enforces cascade semantics.

## 5) Algorithms and Core Computation

### 5.1 Imagelayout Engine (crop/fit/canvas placement)
- Inputs: `ViewportSettings` + `ImageMeta(width,height)` → `engine.Inputs` via `InputsFromSettings`.
- Normalization:
  - Orientation swaps paper dims when landscape; DPI → pixels; margins → content rect; units normalized; anchor presets map to normalized offsets;
  - Crop controls: `crop_ratio` or `crop_to_fill`→ target ratio; fit controls: `fit_mode`, `fit_width_px`, `fit_height_px`.
- ComputeViewport:
  - Determines canvas rect (page mode uses margins; others use full content rect).
  - Chooses requested crop ratio: explicit `crop_ratio`, else `target_ratio` when `crop_to_fill` is true.
  - Computes crop rectangle in source space, applying `focus` if provided or `position_x/y` within allowed ranges.
  - Computes uniform scale for cover/contain depending on `crop_to_fill`, applies `user_scale`, and positions destination using `units` and anchor/position.
  - Returns `ViewportResult` with `SourceRect`, `TargetRect`, `CanvasRect`, `Scale`, and `Mode` and a `Trace` with steps.
- Defaults: `DefaultSettings()` sets `Mode=page`, DPI=300, margins 0.25in, `Units=normalized`, `AnchorPreset=center`, `UserScale=1`.

### 5.2 Pagelayout and Renderer
- `PageLayoutSettings` defines page width/height in inches, DPI, margins, spread flags, gutter specs, positioning mode (`fill|absolute|snap`), and optional border.
- `Canonicalize()` validates dimensions and modes.
- Renderer:
  - Creates canvas, computes content rect, optionally crops source using `ViewportResult.SourceRect`, then places via:
    - `absolute`: maps image inches to pixel rect; scales image into that rect.
    - `fill|snap`: cover-scale into content rect preserving aspect ratio.
  - Adds border (plain/dotted/dashed/corner) via `zinelayout.DrawBorder`.
  - Produces variants: `full`, `combined` (same as full), `thumbnail`, and for spreads, `left` and `right` halves with gutter markers.

### 5.3 PagesService Rendering Pipeline
- `RenderPage(pageID)` loads page template, laid-out image (decodes stored layout computation), and source asset file; renders via `renderer.RenderPage` and writes PNGs under `projects/<projectId>/pages/<pageId>/`.
- Persists `result_json` manifest including page dimensions and variant rel paths; subsequent previews stream files and support caching headers.

### 5.4 Zine Imposition and Export
- Loads zine and its ordered laid-out pages; ensures page previews exist (renders on demand); picks best variant (combined > full > thumbnail) to feed `zinelayout` imposition based on preset YAML at `DataRoot/presets/<presetId>.yaml`.
- Produces in-memory sheets, then `export.SheetsToPDF` writes a PDF to the HTTP response.

## 6) Frontend Flows (UI)

### Image Layouts Tab
- Manages templates (create/update/delete, global or project scoped) with visual controls for paper, DPI, margins, crop mode (fill vs fit), aspect ratio, and anchor.
- Creates laid-out images by applying templates to assets; supports per-image overrides (`user_scale`, `position_x/y`).
- Live backend preview flow: create/update a laid-out image using form-built settings as overrides; preview via `/api/laid-out-images/:id/preview` (streams rendered PNGs, defaulting to the thumbnail variant) while the raw computation JSON remains available at `/api/laid-out-images/:id/computation`. Thumbnail cards still fetch the page-level preview via `/api/laid-out-pages/...` once pages exist.

### Page Layouts Tab
- Lists page templates and laid-out pages; form to create new page: select page template + laid-out image → POST creates page record.
- Previews per page via `/api/laid-out-pages/:id/preview` which triggers server-side render and streams the requested variant. Can open full preview and download a PNG variant via export endpoint.

### Zine Tab
- Lists zines; create zine with name/description.
- Shows ordered `zine_pages`; provides an editor to add/remove/reorder available laid-out pages; persists via `PUT /api/zines/:id/pages`.
- Export button calls `/api/zines/:id/export?preset=…` which returns a PDF.

## 7) Completeness Check and Gaps

- Upload images: Implemented (PNG-only). UI: covered in project asset views; used throughout.
- Image sequences: Backend complete; UI: sequence selection exists in Image Layouts batch UI but batch apply is marked TODO.
- Image layout templates: Implemented. UI supports global/project, editing, anchor, margins, crop/fill. Overrides supported per laid-out image.
- Laid-out images: Implemented end-to-end. Preview route returns computed payload; cards show previews of laid-out images via renderer once pages are made. Consider adding direct image preview rendering for laid-out images (currently preview returns JSON, not image bytes).
- Page templates: Implemented for page-level composition.
- Laid-out pages: Implemented; on-demand render in preview/export endpoints writes variants to disk and streams results. UI creates/reads/deletes pages and previews.
- Zines: Implemented (CRUD, page ordering, export). UI supports assembling pages and exporting as PDF using presets.
- Imposition: Implemented with YAML presets and PDF export; server seeds presets at startup.

Identified areas to refine:
- Batch apply template to a sequence in the UI (backend has `LayoutService.ApplyTemplateToSequence`, but UI shows TODO). Add API route if desired, or use existing laid-out images creation per item.
- Laid-out image “preview” endpoint currently returns JSON; consider an image preview endpoint similar to pages to visualize viewport result directly for faster feedback during template tuning.
- Page renderer currently treats `snap` same as `fill`. If distinct behavior is desired, implement snapping logic (e.g., fit to nearest anchor, or grid snapping).
- Border/gutter UX: Page renderer supports borders and split previews; ensure page template editor UI exists to manage these fields (currently not exposed in UI; only page creation uses templates fetched from API).

## 8) Reference Code Excerpts

Imagelayout inputs and result:
```58:214:pkg/imagelayout/engine/engine.go
// InputsFromSettings converts persisted settings and image metadata into algorithm inputs.
func InputsFromSettings(settings imagelayout.ViewportSettings, meta imagelayout.ImageMeta) (Inputs, error) { /* ... */ }
```

Page rendering with optional crop from layout result:
```60:69:pkg/pagelayout/renderer/renderer.go
// If a viewport result is provided, crop the source to its SourceRect
if ctx.LayoutResult != nil {
    src = cropSourceToRect(src, ctx.LayoutResult.SourceRect)
}
```

Laid-out page preview streaming:
```184:247:pkg/serve/laid_out_pages_routes.go
func (s *Server) handleLaidOutPagePreview(w http.ResponseWriter, r *http.Request, pageID string) { /* ... */ }
```

Zine export to PDF:
```217:258:pkg/serve/zines_routes.go
func (s *Server) handleZineExport(w http.ResponseWriter, r *http.Request, zineID string) { /* ... */ }
```

## 9) Conclusion
The backend and schema cover the full pipeline. The UI supports templates, laid-out images, pages, zines, and export, with two notable UX gaps: batch-apply to sequences and a direct raster preview for laid-out images. Page layout implementation is clear: `PageLayoutSettings` + renderer produce PNG variants; spreads are supported with gutter-aware split. Overall, the workflow is coherent and end-to-end functional.

## 10) FAQ and Additional Explanations

### Does the page preview use the same rendering algorithm as the final page render?
Yes. Both preview and final page downloads call the same page renderer `pkg/pagelayout/renderer.RenderPage`. The preview endpoint `GET /api/laid-out-pages/:id/preview?variant=...` triggers `PagesService.RenderPage`, which renders all variants (full, combined, thumbnail, left/right for spreads) and streams the requested variant. Export for a single page similarly serves a rendered variant already produced by the same renderer.

In other words, there is no separate “preview-only” algorithm; the preview image is produced by the same code path that generates the full-resolution page variant. Thumbnails are derived directly from the full render via the thumbnail downscaler inside the renderer.

### How page composition works (easy mental model)
1) The image crop/fit math happens once, at the laid-out image stage, using the imagelayout engine. This yields a `ViewportResult` with the exact source crop region in pixels and the target placement intent.
2) The page renderer receives a `PageLayoutSettings` (page size, margins, spread/gutter, optional border) and the source image. It first crops the source using `ViewportResult.SourceRect` when provided, then places the result onto the page’s content rectangle:
   - `fill`/`snap`: cover-scale into the content rect, keeping aspect ratio and center-cropping at edges.
   - `absolute`: map image inches (x, y, width, height) to pixels and scale the image into that rectangle.
3) If the page is a spread, a single combined render is created and then split into `left` and `right` with gutter markers.
4) The renderer always produces multiple variants: `full`, `combined` (alias of full), `thumbnail`, and for spreads `left` and `right`.

### Imagelayout algorithm overview (cropping and positioning)
- Inputs normalize paper inches → pixels via DPI, handle orientation and margins to derive a content rectangle, and capture crop/fit preferences, anchor, and optional focus.
- If a crop ratio is set, or `crop_to_fill` is true, the engine determines a crop rectangle in the source image so the destination can be contain/cover scaled precisely.
- Focus, when provided, overrides the default anchor offsets by aligning a source focus point with a target area (center-to-center by default) within the permissible crop range.
- A uniform scale is computed: `cover` picks the larger of width/height scales; `contain` picks the smaller. `user_scale` multiplies this scale for gentle zoom in/out. The final target rect is then centered/offset according to normalized `position_x/y`.

### Where do zine layout templates come from? How rotation/placement is applied?
- Zine imposition uses YAML presets loaded from the data root: `{DataRoot}/presets/<presetId>.yaml`. The server seeds built-in presets on startup (`pkg/serve/server.go` → `presets.SeedPresetsIfEmpty`). Examples live in `data/presets/`.
- Each preset decodes into `pkg/zinelayout.ZineLayout`, which defines:
  - `PageSetup`: grid size and page-level margins/border
  - `OutputPages[]`: a list of logical print sheets
  - Each `OutputPage` has `Layout[]` entries, one per input page slot, with fields:
    - `input_index` (which laid-out page to place)
    - `position` (grid row/column)
    - `rotation` (0, 90, 180, 270 degrees)
    - per-cell margin and optional border
- The imposition service collects rendered page variants (preferring `combined`, then `full`, then `thumbnail`), and for each `OutputPage` calls `ZineLayout.CreateOutputImage`. That function:
  - Computes cell sizes and positions based on the grid and per-cell margins
  - For each layout, looks up the input image by `input_index`, applies rotation with `rotateImage` (90/180/270 supported), and draws it at the computed destination point
  - Draws optional borders (layout-level and page/global)
  - Adds page setup and per-output-page margins, producing the final imposed sheet image
- Rotation is implemented in `pkg/zinelayout/rotation.go` with pixel-accurate 90/180/270 transforms. Placement is determined by the grid row/column, margins, and computed cell positions.

### Practical implications for contributors
- If a preview looks right, the exported page will match, because they share the same renderer.
- To tweak crop/fit behavior, edit imagelayout templates (viewport settings). To tweak page sizing, margins, spreads, or borders, edit page templates. To control print imposition (which pages go where, in what orientation), edit the YAML zine presets.
- For a new printer/preset, add a YAML in `data/presets` (or `{DataRoot}/presets` at runtime). Then export your zine with `?preset=<your-preset>`.
