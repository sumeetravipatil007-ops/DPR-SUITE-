import assert from 'node:assert/strict';
import test from 'node:test';
import { ConstructionElement, DPRRecord } from '../types/project';
import { getLoggedWallEntityIdsByActivity, getProjectScopeTotals, getProjectWorkQuantities } from './dprMetrics';

test('getProjectWorkQuantities combines work areas and includes only matching units', () => {
  const records = [
    { activity: 'Concrete', quantity: 12, unit: 'm³', workArea: 'rcc' },
    { activity: 'Slab Concrete', quantity: 8, unit: 'm³', workArea: 'rcc' },
    { activity: 'Bars Used', quantity: 420, unit: 'kg', workArea: 'rcc' },
    { activity: 'Brickwork', quantity: 6, unit: 'm³', workArea: 'finishing' },
    { activity: 'Internal Wall Plaster', quantity: 50, unit: 'm²', workArea: 'finishing' },
    { activity: 'Ceiling Plaster', quantity: 20, unit: 'm²', workArea: 'finishing' },
    { activity: 'Shuttering', quantity: 30, unit: 'm²', workArea: 'rcc' },
    { activity: 'Floor Tile', quantity: 15, unit: 'm²', workArea: 'finishing' },
    { activity: 'Brickwork', quantity: 2, unit: 'm²', workArea: 'finishing' },
  ] as DPRRecord[];

  assert.deepEqual(getProjectWorkQuantities(records), {
    concrete: 20,
    barsUsed: 420,
    brickwork: 6,
    plaster: 70,
    shuttering: 30,
    flooring: 15,
  });
});

test('getProjectScopeTotals prefers BOQ quantities for dashboard completion baselines', () => {
  const totals = getProjectScopeTotals({
    workScopeTotals: {
      concrete: 100,
      barsUsed: 500,
      brickwork: 80,
      plaster: 200,
      shuttering: 60,
      flooring: 90,
    },
    boqQuantities: {
      Concrete: 35,
      'Bars Used': 180,
      Brickwork: 42,
      'Internal Wall Plaster': 75,
      Shuttering: 24,
      'Floor Tile': 30,
    },
  });

  assert.deepEqual(totals, {
    concrete: 35,
    barsUsed: 180,
    brickwork: 42,
    plaster: 75,
    shuttering: 24,
    flooring: 30,
  });
});

test('getLoggedWallEntityIdsByActivity blocks repeats per activity, floor, and drawing', () => {
  const records = [
    { floorId: 'floor-1', activity: 'Brickwork', elementId: 'wall-1', wallBoundaryEntityIds: ['edge-1', 'edge-2'] },
    { floorId: 'floor-1', activity: 'Internal Plaster', elementId: 'wall-1' },
    { floorId: 'floor-2', activity: 'Brickwork', elementId: 'wall-3' },
    { floorId: 'floor-1', activity: 'Brickwork', elementId: 'wall-4' },
  ] as DPRRecord[];
  const elements = [
    { id: 'wall-1', cadEntityId: 'edge-1', cadBoundaryEntityIds: ['edge-1', 'edge-2'], drawingId: 'drawing-1' },
    { id: 'wall-3', cadEntityId: 'edge-4', drawingId: 'drawing-1' },
    { id: 'wall-4', cadEntityId: 'edge-5', drawingId: 'drawing-2' },
  ] as ConstructionElement[];

  const brickworkOnly = getLoggedWallEntityIdsByActivity(
    records.filter((record) => record.activity === 'Brickwork'),
    elements,
    'floor-1',
    'drawing-1'
  );
  assert.deepEqual(brickworkOnly.Brickwork, ['edge-1', 'edge-2']);
  assert.equal(brickworkOnly['Internal Plaster'], undefined);

  const idsByActivity = getLoggedWallEntityIdsByActivity(records, elements, 'floor-1', 'drawing-1');
  assert.deepEqual(idsByActivity['Internal Plaster'], ['edge-1', 'edge-2']);
});