import assert from 'node:assert/strict';
import { isFlooringActivity, isPlasteringActivity } from '../src/utils/dprMetrics';

for (const activity of ['Internal Plaster', 'Internal Wall Plaster', 'Ceiling Plaster', 'External Plaster']) {
  assert.equal(isPlasteringActivity(activity), true, `${activity} should count toward plaster totals`);
}

assert.equal(isPlasteringActivity('Wall Care Putty'), false, 'Putty should not be counted as plastering');

for (const activity of ['Flooring', 'Floor Tile', 'Corridor Granite', 'Toilet Flooring', 'Skirting', 'Screed']) {
  assert.equal(isFlooringActivity(activity), true, `${activity} should count toward flooring totals`);
}

console.log('DPR plaster and flooring activity tests passed.');