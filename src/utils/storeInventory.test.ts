import assert from 'node:assert/strict';
import test from 'node:test';
import { DPRRecord, MaterialReceipt, MaterialUsageRate, StoreMaterial } from '../types/project';
import { calculateMaterialBalances } from './storeInventory';

test('material balance applies configured rates by DPR activity, unit, and effective date', () => {
  const materials = [{ id: 'block', name: 'Concrete block', category: 'Civil', unit: 'No.', reorderLevel: 10 }] as StoreMaterial[];
  const receipts = [{ id: 'receipt', materialId: 'block', quantity: 100 }] as MaterialReceipt[];
  const rates = [
    { id: 'old', materialId: 'block', activity: 'Brickwork', dprUnit: 'm³', quantityPerDprUnit: 12, validFrom: '2026-01-01' },
    { id: 'new', materialId: 'block', activity: 'Brickwork', dprUnit: 'm³', quantityPerDprUnit: 10, validFrom: '2026-02-01' },
    { id: 'revised', materialId: 'block', activity: 'Brickwork', dprUnit: 'm³', quantityPerDprUnit: 9, validFrom: '2026-02-01' },
  ] as MaterialUsageRate[];
  const records = [
    { id: 'before', activity: 'Brickwork', quantity: 2, unit: 'm³', date: '2026-01-15' },
    { id: 'after', activity: 'Brickwork', quantity: 3, unit: 'm³', date: '2026-02-05' },
    { id: 'other-unit', activity: 'Brickwork', quantity: 50, unit: 'm²', date: '2026-02-05' },
  ] as DPRRecord[];

  assert.deepEqual(calculateMaterialBalances(materials, receipts, rates, records).block, {
    received: 100,
    used: 51,
    remaining: 49,
  });
});

test('material balance warns through a negative remaining quantity instead of blocking DPR usage', () => {
  const materials = [{ id: 'cement', name: 'Cement', category: 'Civil', unit: 'bag', reorderLevel: 2 }] as StoreMaterial[];
  const rates = [{ id: 'rate', materialId: 'cement', activity: 'Concrete', dprUnit: 'm³', quantityPerDprUnit: 8, validFrom: '2026-01-01' }] as MaterialUsageRate[];
  const records = [{ id: 'dpr', activity: 'Concrete', quantity: 1, unit: 'm³', date: '2026-01-02' }] as DPRRecord[];

  assert.equal(calculateMaterialBalances(materials, [], rates, records).cement.remaining, -8);
});
