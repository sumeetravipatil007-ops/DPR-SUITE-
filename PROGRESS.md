# CAD Reader Upgrade – Progress Tracker

## Completed Tasks
- **Phase 1: Scene Builder Fixes** (Completed)
  - `src/types/cad.ts`: Added `SpatialIndex`, `CadLinetype`, extended `CadEntity` with `handle`, `lineTypeName`, `lineWeight`, `textHeight`, `textRotation`, `textAlign`, `linetypeScale`. Extended `CadDrawingData` with `spatialIndex`, `linetypes`, `textStyles`, `layouts`.
  - `src/utils/cadGeometry.ts`: Implemented `arcBoundingBox` (tight bounding box covering only arc sector), `angleBetween`, `midpoint`, `closestPointOnSegment`, `segmentIntersection`, `buildSpatialIndex`, `queryViewport`, `queryPoint`.
  - `src/utils/cadParser.ts`:
    - Exploded anonymous dimension blocks (`*D...`) instead of guessing points, with strict rejection of (0,0) fallback definition points.
    - Fixed Layer-0 child inheritance and ByBlock color chain propagation through recursive INSERT explosion.
    - Preserved negative scaling (mirroring) and rotation in block transforms.
    - Enhanced ARC bounding box using `arcBoundingBox`.
    - Added `POINT` entity parsing.
    - Added `cleanDxfText` to parse `\P` to newlines, decode symbols (`%%c` -> `Ø`, `%%d` -> `°`, `%%p` -> `±`), and clean MTEXT formatting tags.
    - Integrated `buildSpatialIndex` for O(1)/O(K) hit-testing and fast viewport culling.
    - Added standard AutoCAD linetypes dictionary (`CONTINUOUS`, `DASHED`, `HIDDEN`, `CENTER`, `PHANTOM`, `DOT`, `DASHDOT`, etc.) and DXF LTYPE table parsing.
    - Extracted text styles table.
  - `src/utils/storage.ts` & `src/components/cad/CadViewport.tsx`: Fixed pre-existing TypeScript type errors.
  - `scripts/test-cad-parser.ts` & `scripts/test-sample-drawings.ts`: Tests passing.

## In Progress
**Phase 2: Missing Entity Types & Rendering Enhancements**
- Step 2.1: Canvas rendering of HATCH fills (solid fills & hatch pattern lines)
- Step 2.2: Text rendering with proper rotation, height, alignment, and multi-line support
- Step 2.3: Canvas dashed/dotted linetype rendering using `ctx.setLineDash` mapped from `CadLinetype`
- Step 2.4: Real DXF line weights rendering
- Step 2.5: Spatial index acceleration in `CadViewport.tsx` for hit-testing and viewport frustum culling

## Remaining To-Do
- Phase 3: Layers panel and entity properties (full-text search, zoom-to-entity, full property inspector)
- Phase 4: Measuring and snapping (continuous length, radius, angle, arc length, midpoint/intersection/nearest snapping, magnifier/virtual cursor, custom scale)
- Phase 5: Markups (text, lines, shapes, cloud, photo, voice, pin/flag, JSON import/export)
- Phase 6: DWG conversion hardening (auto-detect ODA converter, retry UX)

## Where to Continue
File: `src/components/cad/CadViewport.tsx` → integrate linetype rendering, HATCH fills, text styling, and spatial index query.

## Known Bugs / Unsupported
- HATCH fills not yet drawn on canvas (Phase 2)
- Text currently rendered with fixed 11px font without rotation (Phase 2)
- Dashed linetypes not yet active on canvas (Phase 2)
- Measuring tools missing continuous length, radius, angle (Phase 4)
- Markup layer absent (Phase 5)

## Build & Test Status
- `tsc --noEmit`: PASSED (0 errors)
- `scripts/test-cad-parser.ts`: PASSED
- `scripts/test-sample-drawings.ts`: PASSED
- `vite build`: PASSED (built in 514ms)
