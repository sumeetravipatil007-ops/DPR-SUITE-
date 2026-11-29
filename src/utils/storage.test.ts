import assert from 'node:assert/strict';
import test from 'node:test';
import { Project } from '../types/project';
import { serializeProjects } from './storage';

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