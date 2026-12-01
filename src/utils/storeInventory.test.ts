import assert from 'node:assert/strict';
import test from 'node:test';
import { DPRRecord, MaterialReceipt, MaterialUsageRate, StoreMaterial } from '../types/project';
import { calculateMaterialBalances, getMaterialReceiptLedger } from './storeInventory';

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

test('material receipt ledger sorts by date and calculates previous and cumulative quantities', () => {
  const receipts = [
    { id: 'later', materialId: 'cement', date: '2026-03-02', quantity: 20, createdAt: '2026-03-02T10:00:00Z' },
    { id: 'first', materialId: 'cement', date: '2026-03-01', quantity: 100, createdAt: '2026-03-01T10:00:00Z' },
    { id: 'same-day', materialId: 'cement', date: '2026-03-02', quantity: 5, createdAt: '2026-03-02T09:00:00Z' },
  ] as MaterialReceipt[];

  assert.deepEqual(getMaterialReceiptLedger(receipts).map((row) => ({
    id: row.receipt.id,
    previousQuantity: row.previousQuantity,
    cumulativeQuantity: row.cumulativeQuantity,
  })), [
    { id: 'first', previousQuantity: 0, cumulativeQuantity: 100 },
    { id: 'same-day', previousQuantity: 100, cumulativeQuantity: 105 },
    { id: 'later', previousQuantity: 105, cumulativeQuantity: 125 },
  ]);
});
