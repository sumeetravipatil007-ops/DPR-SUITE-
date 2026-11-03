# CAD Reader Upgrade – Progress Tracker

## Completed Tasks
- **Phase 1: Scene Builder Fixes** (Completed)
  - `src/types/cad.ts`: Added `SpatialIndex`, `CadLinetype`, extended `CadEntity` with `handle`, `lineTypeName`, `lineWeight`, `textHeight`, `textRotation`, `textAlign`, `linetypeScale`. Extended `CadDrawingData` with `spatialIndex`, `linetypes`, `textStyles`, `layouts`.
  - `src/utils/cadGeometry.ts`: Implemented `arcBoundingBox` (tight bounding box covering only arc sector), `angleBetween`, `midpoint`, `closestPointOnSegment`, `segmentIntersection`, `buildSpatialIndex`, `queryViewport`, `queryPoint`.
  - `src/utils/cadParser.ts`:
    - Exploded anonymous dimension blocks (`*D...`) with rejection of (0,0) fallback definition points.
    - Fixed Layer-0 child inheritance and ByBlock color chain propagation through recursive INSERT explosion.
    - Preserved negative scaling (mirroring) and rotation in block transforms.
    - Enhanced ARC bounding box using `arcBoundingBox`.
    - Added `POINT` entity parsing.
    - Added `cleanDxfText` to parse `\P` to newlines, decode symbols (`%%c` -> `Ø`, `%%d` -> `°`, `%%p` -> `±`), and clean MTEXT formatting tags.
    - Integrated `buildSpatialIndex` for O(1)/O(K) hit-testing and fast viewport culling.
    - Added standard AutoCAD linetypes dictionary (`CONTINUOUS`, `DASHED`, `HIDDEN`, `CENTER`, `PHANTOM`, `DOT`, `DASHDOT`, etc.) and DXF LTYPE table parsing.
- **Phase 2: Missing Entity Types & Rendering Enhancements** (Completed)
  - `src/components/cad/CadViewport.tsx`:
    - Implemented HATCH solid fills and transparent hatch loop fills with accurate layering.
    - Added canvas linetype dash patterns (`ctx.setLineDash`) mapped from `CadLinetype` with dynamic zoom scaling.
    - Implemented vector TEXT and MTEXT rendering with true font scaling (`textHeight * scale`), rotation, multi-line break handling, alignment, and unreadable-size culling (<2.5px).
    - Added `POINT` rendering with crosshair glyph.
    - Implemented spatial index viewport frustum culling (`queryViewport`) for smooth rendering on complex drawings.
    - Accelerated single-entity selection and magnetic snapping via `queryPoint` spatial index candidate lookup.
    - Added endpoint, midpoint, and center snapping.

## In Progress
**Phase 3: Layers Panel & Entity Properties**
- Step 3.1: Full-text search modal / toolbar input with instant zoom-to-entity
- Step 3.2: Zoom to layer extent on click/double-click in CadLayersPanel
- Step 3.3: Rich Entity Properties modal / drawer (Handle, Layer, Coordinates, BoundingBox, Length, Area, Text, Linetype, Lineweight)
- Step 3.4: Paper space / Model space layout toggle

## Remaining To-Do
- Phase 4: Measuring and snapping (continuous length, radius, angle, arc length, perpendicular snapping, magnifier/virtual cursor, custom scale)
- Phase 5: Markups (text, lines, shapes, cloud, photo, voice, pin/flag, JSON import/export)
- Phase 6: DWG conversion hardening (auto-detect ODA converter, retry UX)

## Where to Continue
File: `src/components/cad/CadLayersPanel.tsx` & `src/components/cad/CadViewport.tsx` → add drawing full-text search, zoom to entity, and comprehensive properties panel.

## Known Bugs / Unsupported
- Measuring tools missing continuous length, radius, angle (Phase 4)
- Markup layer absent (Phase 5)

## Build & Test Status
- `tsc --noEmit`: PASSED (0 errors)
- `scripts/test-cad-parser.ts`: PASSED
- `scripts/test-sample-drawings.ts`: PASSED
- `vite build`: PASSED (built in 431ms)
