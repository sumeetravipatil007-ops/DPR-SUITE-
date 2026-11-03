import assert from 'node:assert/strict';
import { parseDxfString } from '../src/utils/cadParser';
import { SAMPLE_ARCHITECTURAL_DXF } from '../src/utils/sampleDxfDrawings';

console.log('Testing SAMPLE_ARCHITECTURAL_DXF...');
const drawing = parseDxfString(SAMPLE_ARCHITECTURAL_DXF, 'sample-arch.dxf', 'm');

console.log(`Parsed ${drawing.entities.length} entities across ${Object.keys(drawing.layers).length} layers.`);
console.log(`Bounds: ${drawing.bounds.width.toFixed(2)} x ${drawing.bounds.height.toFixed(2)} (${drawing.units})`);
console.log(`Model bounds: ${drawing.modelBounds?.width.toFixed(2)} x ${drawing.modelBounds?.height.toFixed(2)}`);
assert(drawing.entities.length >= 30, 'Should have parsed architectural entities');
assert(drawing.spatialIndex, 'Spatial index must exist');
assert(drawing.spatialIndex.cells.size > 0, 'Spatial index must have cells');

console.log('Sample architectural DXF test PASSED!');
