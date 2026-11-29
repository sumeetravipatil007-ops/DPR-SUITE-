import assert from 'node:assert/strict';
import test from 'node:test';
import { DPRRecord } from '../types/project';
import { getBlockworkStageColor, getBlockworkTotals } from './blockworkProgress';

test('blockwork totals aggregate daily lower and upper progress for one wall', () => {
  const records = [
    { blockworkProgress: { stage: 'upper', height: 0.4, totalWallHeight: 2.5, lowerWallHeight: 1.2, sillBandThickness: 0.1 } },
    { blockworkProgress: { stage: 'sill_band', height: 0.1, totalWallHeight: 2.5, lowerWallHeight: 1.2, sillBandThickness: 0.1 } },
    { blockworkProgress: { stage: 'lower', height: 0.6, totalWallHeight: 2.5, lowerWallHeight: 1.2, sillBandThickness: 0.1 } },
    { blockworkProgress: { stage: 'lower', height: 0.6, totalWallHeight: 2.5, lowerWallHeight: 1.2, sillBandThickness: 0.1 } },
  ] as DPRRecord[];

  assert.deepEqual(getBlockworkTotals(records), {
    lowerHeight: 1.2,
    upperHeight: 0.4,
    totalWallHeight: 2.5,
    lowerWallHeight: 1.2,
    sillBandThickness: 0.1,
    hasSillBand: true,
  });
});

test('blockwork stage colors use orange, blue, and green', () => {
  assert.equal(getBlockworkStageColor('lower'), '#f59e0b');
  assert.equal(getBlockworkStageColor('sill_band'), '#38bdf8');
  assert.equal(getBlockworkStageColor('upper'), '#22c55e');
});