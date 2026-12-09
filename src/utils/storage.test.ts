import assert from 'node:assert/strict';
import test from 'node:test';
import { Project } from '../types/project';
import { normalizeProjectDrawings, serializeProjects } from './storage';

test('serializeProjects omits rebuildable CAD spatial indexes but keeps drawing geometry', () => {
  const projects = [{
    floors: [{
      drawingsByWorkArea: {
        finishing: {
          id: 'drawing-1',
          entities: [{ id: 'wall-1', type: 'LINE' }],
          spatialIndex: { cellSize: 1, cells: { '0,0': [0] }, bounds: {} },
        },
      },
    }],
  }] as unknown as Project[];

  const serialized = serializeProjects(projects);
  const drawing = JSON.parse(serialized)[0].floors[0].drawingsByWorkArea.finishing;

  assert.equal(drawing.spatialIndex, undefined);
  assert.deepEqual(drawing.entities, [{ id: 'wall-1', type: 'LINE' }]);
});

test('serializeProjects omits the duplicate legacy floors array when work-area floors exist', () => {
  const floors = [{ id: 'floor-1', elements: [] }];
  const projects = [{
    floors,
    floorsByWorkArea: { finishing: floors },
  }] as unknown as Project[];

  const serializedProject = JSON.parse(serializeProjects(projects))[0];

  assert.equal(serializedProject.floors, undefined);
  assert.deepEqual(serializedProject.floorsByWorkArea.finishing, floors);
});

test('normalizeProjectDrawings defers spatial index creation until a drawing is active', () => {
  const drawing = {
    id: 'drawing-1',
    entities: [],
    layers: {},
    bounds: { minX: 0, minY: 0, maxX: 1, maxY: 1, width: 1, height: 1 },
  };
  const projects = [{
    id: 'project-1',
    floors: [],
    dprRecords: [],
    floorsByWorkArea: {
      rcc: [],
      finishing: [{
        id: 'floor-1',
        name: 'Ground Floor',
        elements: [],
        drawingsByWorkArea: { finishing: drawing },
      }],
      electrical: [],
      hvac: [],
    },
  }] as unknown as Project[];

  const normalized = normalizeProjectDrawings(projects);
  const normalizedDrawing = normalized[0].floorsByWorkArea?.finishing?.[0]
    .drawingsByWorkArea?.finishing;

  assert.ok(normalizedDrawing);
  assert.equal(normalizedDrawing.spatialIndex, undefined);
  assert.ok(normalizedDrawing.modelBounds);
});