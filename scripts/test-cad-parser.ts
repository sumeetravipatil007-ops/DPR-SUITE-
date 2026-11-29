import assert from 'node:assert/strict';
import { parseDxfString } from '../src/utils/cadParser';
import { ensureDrawingSpatialIndex } from '../src/utils/cadGeometry';

const entity = (type: string, fields: [number, string | number][]) =>
  `0\n${type}\n${fields.map(([code, value]) => `${code}\n${value}\n`).join('')}`;

const layer = entity('LAYER', [[2, 'TEST'], [70, 0], [62, 3], [420, 3368703]]);
const frozenLayer = entity('LAYER', [[2, 'FROZEN'], [70, 1], [62, -5]]);
const block = entity('BLOCK', [[2, 'B'], [3, 'B'], [10, 10], [20, 20], [30, 0]]) +
  entity('LINE', [[5, 'B1'], [8, '0'], [10, 10], [20, 20], [11, 20], [21, 20]]) +
  entity('ENDBLK', []);

const dimBlock = entity('BLOCK', [[2, '*D1'], [3, '*D1'], [10, 0], [20, 0], [30, 0]]) +
  entity('LINE', [[5, 'DIM_LINE'], [8, '0'], [10, 0], [20, 5], [11, 20], [21, 5]]) +
  entity('ENDBLK', []);

const entities = [
  entity('POINT', [[5, 'PT1'], [8, 'TEST'], [10, 15], [20, 25]]),
  entity('LINE', [[5, 'L1'], [8, 'TEST'], [62, 256], [10, 0], [20, 0], [11, 10], [21, 0]]),
  entity('LINE', [[5, 'L2'], [8, 'FROZEN'], [10, 0], [20, 1], [11, 10], [21, 1]]),
  entity('LWPOLYLINE', [[5, 'LP'], [8, 'TEST'], [90, 3], [70, 1], [10, 0], [20, 0], [42, 0.41421356237], [10, 10], [20, 0], [10, 10], [20, 10]]),
  entity('POLYLINE', [[5, 'PL'], [8, 'TEST'], [70, 1]]) +
    entity('VERTEX', [[10, 0], [20, 0]]) + entity('VERTEX', [[10, 5], [20, 0]]) +
    entity('VERTEX', [[10, 5], [20, 5]]) + entity('SEQEND', []),
  entity('ARC', [[8, 'TEST'], [10, 0], [20, 0], [40, 5], [50, 0], [51, 90]]),
  entity('CIRCLE', [[8, 'TEST'], [10, 0], [20, 0], [40, 2]]),
  entity('ELLIPSE', [[8, 'TEST'], [10, 0], [20, 0], [11, 5], [21, 0], [40, 0.5], [41, 0], [42, 6.28318530718]]),
  entity('SPLINE', [[8, 'TEST'], [70, 0], [71, 2], [72, 6], [73, 3], [40, 0], [40, 0], [40, 0], [40, 1], [40, 1], [40, 1], [10, 0], [20, 0], [10, 5], [20, 10], [10, 10], [20, 0]]),
  entity('TEXT', [[8, 'TEST'], [10, 1], [20, 2], [40, 1], [1, '%%c20\\PLine2']]),
  entity('MTEXT', [[8, 'TEST'], [10, 2], [20, 3], [40, 1], [1, '{\\fArial;MText\\PSecondLine}']]),
  entity('DIMENSION', [[8, 'TEST'], [2, '*D1'], [13, 0], [23, 0], [14, 20], [24, 0], [42, 20], [1, '20']]),
  entity('INSERT', [[8, 'TEST'], [2, 'B'], [10, 100], [20, 0], [41, -2], [42, 1], [50, 90]]),
  entity('LEADER', [[8, 'TEST'], [10, 0], [20, 0], [10, 5], [20, 5]]),
  entity('HATCH', [[8, 'TEST'], [91, 1], [92, 3], [72, 0], [73, 1], [93, 4], [10, 0], [20, 0], [10, 10], [20, 0], [10, 10], [20, 10], [10, 0], [20, 10], [97, 0]]),
  entity('HATCH', [[5, 'HATCH_EDGE'], [8, 'TEST'], [70, 0], [52, 15], [41, 2], [91, 1], [92, 1], [93, 2], [72, 1], [10, 0], [20, 0], [11, 10], [21, 0], [72, 2], [10, 5], [20, 0], [40, 5], [50, 0], [51, 180], [73, 1], [78, 1], [53, 45], [43, 0], [44, 0], [45, 0], [46, -2], [79, 0]]),
  entity('HATCH', [[5, 'HATCH_SOLID'], [8, 'TEST'], [70, 1], [91, 1], [92, 3], [72, 0], [73, 1], [93, 4], [10, 20], [20, 20], [10, 30], [20, 20], [10, 30], [20, 30], [10, 20], [20, 30]]),
].join('');

const dxf = `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n` +
  `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n2\n${layer}${frozenLayer}0\nENDTAB\n0\nENDSEC\n` +
  `0\nSECTION\n2\nBLOCKS\n${block}${dimBlock}0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${entities}0\nENDSEC\n0\nEOF\n`;

const drawing = parseDxfString(dxf, 'synthetic-parser-smoke.dxf', 'm');
const sourceTypes = new Set(drawing.entities.map((item) => item.sourceType || item.type));
for (const type of ['POINT', 'LINE', 'LWPOLYLINE', 'POLYLINE', 'ARC', 'CIRCLE', 'ELLIPSE', 'SPLINE', 'TEXT', 'MTEXT', 'LEADER', 'HATCH']) {
  assert(sourceTypes.has(type), `Expected parser output for ${type}`);
}
assert.equal(drawing.units, 'mm', '$INSUNITS should override the passed default');
assert.equal(drawing.layers.FROZEN.visible, false, 'Frozen/off layer state should be preserved');
assert.equal(drawing.layers.TEST.color, '#3366FF', 'Layer true colour should override ACI');
assert(drawing.entities.some((item) => item.id.includes('B1') && item.startPoint?.x === 100 && item.startPoint?.y === 0), 'Mirrored and rotated INSERT geometry should be transformed');
assert(drawing.entities.some((item) => item.sourceType === 'HATCH' && item.isClosed), 'Closed HATCH boundary should be extracted');
const edgeHatch = drawing.entities.find((item) => item.handle === 'HATCH_EDGE');
assert((edgeHatch?.hatchLoops?.[0]?.length ?? 0) > 3, 'Edge-based HATCH should include sampled arc boundary points');
assert.equal(edgeHatch?.hatchPatternLines?.[0]?.angle, 45, 'HATCH pattern angle should be retained');
assert.equal(edgeHatch?.hatchScale, 2, 'HATCH pattern scale should be retained');
const solidHatch = drawing.entities.find((item) => item.handle === 'HATCH_SOLID');
assert.equal(solidHatch?.hatchSolid, true, 'Solid HATCH flag should be retained');
assert(drawing.entities.some((item) => item.id.includes('DIM_LINE')), 'Dimension anonymous block should be exploded into child entities');
assert(drawing.spatialIndex, 'Spatial index should be built');
assert(drawing.spatialIndex.cells.size > 0, 'Spatial index should have populated cells');
const restoredDrawing = ensureDrawingSpatialIndex(JSON.parse(JSON.stringify(drawing)));
assert(restoredDrawing.spatialIndex?.cells instanceof Map, 'Spatial index Map should be restored after JSON storage round-trip');
assert(restoredDrawing.spatialIndex.cells.size > 0, 'Restored spatial index should contain indexed cells');

// Test Arc tight bounding box
const arcEnt = drawing.entities.find((e) => e.type === 'ARC');
assert(arcEnt && arcEnt.boundingBox, 'ARC should have boundingBox');
assert(arcEnt.boundingBox.minX >= 0, 'Arc 0..90 deg minX should be >= 0 (tight, not -radius)');
assert(arcEnt.boundingBox.minY >= 0, 'Arc 0..90 deg minY should be >= 0 (tight, not -radius)');

// Test cleanDxfText on TEXT/MTEXT
const textEnt = drawing.entities.find((e) => e.type === 'TEXT');
assert(textEnt?.text?.includes('Ø20'), '%%c should be decoded to Ø');
const mtextEnt = drawing.entities.find((e) => e.type === 'MTEXT');
assert(!mtextEnt?.text?.includes('\\fArial'), '\\f formatting codes should be cleaned');
assert(mtextEnt?.text?.includes('SecondLine'), 'MTEXT second line should be preserved');

console.log(`DXF parser smoke test passed (${drawing.entities.length} normalized entities).`);
