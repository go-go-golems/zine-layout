# Frontend Preview Integration Changelog

## 2025-10-13 · Baseline review
- Walked through `web/src/views/tabs/ImageLayoutsTab.tsx`; preview currently depends on a manual **Update Preview** button that creates/updates a persisted laid-out image before rendering.
- Confirmed backend `GET /api/laid-out-images/:id/preview` now streams PNG variants and `GET /api/laid-out-images/:id/computation` exposes the placement payload—these will back the realtime UI.
- Identified UX gap: form changes do not propagate until clicking the button, and rendered PNG requests fire immediately on every click (no throttling).
- Target outcome: automatically recompute layout overrides while typing, surface the computation JSON instantly, and debounce the heavyweight PNG refresh so we avoid hammering the renderer.

## 2025-10-13 · Auto-preview plumbing
- Added preview state machine (`previewStatus`/`previewComputation`/`previewImageVersion`) so template edits push overrides automatically and gate the rendered PNG behind a 600 ms debounce.
- Refactored preview orchestration into `ensurePreviewRecord` + `requestPreviewRefresh`, letting the effect reuse one laid-out image row per preview session while force-refreshing on demand.
- Preview panel now surfaces placement telemetry (mode, target rect, crop rect, scale) alongside a collapsible JSON payload, giving immediate feedback even before the PNG refresh lands.
- Cleared timers on unmount and on successive edits to prevent stale preview fetches; manual refresh resets the applied key to guarantee the next effect run.
- Still using persisted laid-out image rows under the hood—acceptable for now, but note that a dedicated ephemeral preview API would avoid polluting project data.

## 2025-10-13 · UI documentation pass
- Expanded `index.md` with a frontend section so future contributors can find the React entry points (`ProjectDetail`, `ImageLayoutsTab`, supporting components, and the RTK query layer).
- Highlighted the new auto-preview flow in the index so it is obvious that the tab now debounces PNG fetches and surfaces computation diagnostics.

## 2025-10-13 · Preview boot fix
- React dev server surfaced a runtime error because `buildSettingsFromForm` (a `const` arrow) was referenced in `useMemo` before declaration. Wrapped it in `useCallback` and hoisted the definition ahead of preview hooks so the function can be safely reused across form handlers and preview computations.
- Removed the legacy duplicate declaration further down the file to keep the module tree clean and silence the Vite “already been declared” compile error.
- Follow-up: hoisted `getLaidOutImagePreviewUrl` into a `useCallback` before the preview image memo so React won’t trip over another temporal dead zone during initial render.

## 2025-10-13 · Landscape orientation bugfix
- `InputsFromSettings` always swapped width/height whenever `orientation` was set to landscape, even when the template already specified a wider page. Added guard logic so we only swap when the page dimensions contradict the requested orientation (and mirror behaviour for portrait). Added a regression test to lock in the expected 10×8in → 3000×2400px canvas path.
- Tweaked ImageLayouts thumbnails to wrap rendered PNGs with a border so white margins show against the card background, and mirrored the styling on the large and drawer previews for consistency.
- Hardened template deletion flow: warn when a template still owns laid-out images, cascade-delete those layouts on confirmation, and surface an alert if any step fails to avoid foreign key explosions.
- Backend route now calls a layout-service helper that removes dependent laid-out images (using the new `ListByTemplate` repo method) before dropping the template, ensuring FK constraints can't block API-driven deletions.
- Reinstated the Page Layout template builder: users can define page dimensions, margins, spreads, positioning mode, and border options inside a dedicated form (global/project scopes supported), with cards for existing templates and guarded deletion that cleans up dependent pages.
- Fixed page preview rendering stalls by always requesting `/preview` thumbnails for cards, cache-busting with `updated_at`, and layering a loading/error overlay so the UI no longer idles on “Rendering…” without issuing the PNG fetch.
- Laid-out image overrides now trigger a debounced recompute that bumps only the edited thumbnail’s cache key; slider drags refresh the preview automatically, and the final Save also invalidates just that image’s card, preventing full-grid refetch storms.
