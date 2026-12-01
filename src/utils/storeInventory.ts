import { DPRRecord, MaterialReceipt, MaterialUsageRate, StoreMaterial } from '../types/project';

export interface MaterialBalance {
  received: number;
  used: number;
  remaining: number;
}

export interface MaterialReceiptLedgerRow {
  receipt: MaterialReceipt;
  previousQuantity: number;
  cumulativeQuantity: number;
}

export function getMaterialReceiptLedger(receipts: MaterialReceipt[]): MaterialReceiptLedgerRow[] {
  const orderedReceipts = receipts.slice().sort((a, b) =>
    a.date.localeCompare(b.date) ||
    a.createdAt.localeCompare(b.createdAt) ||
    a.id.localeCompare(b.id)
  );
  let cumulativeQuantity = 0;
  return orderedReceipts.map((receipt) => {
    const previousQuantity = cumulativeQuantity;
    cumulativeQuantity += receipt.quantity;
    return { receipt, previousQuantity, cumulativeQuantity };
  });
}

export function calculateMaterialBalances(
  materials: StoreMaterial[],
  receipts: MaterialReceipt[],
  rates: MaterialUsageRate[],
  dprRecords: DPRRecord[]
): Record<string, MaterialBalance> {
  const balances: Record<string, MaterialBalance> = {};

  for (const material of materials) {
    const received = receipts
      .filter((receipt) => receipt.materialId === material.id)
      .reduce((total, receipt) => total + receipt.quantity, 0);

    const usageRates = rates.filter((rate) => rate.materialId === material.id);
    const used = dprRecords.reduce((total, record) => {
      const applicableRate = usageRates.reduce<MaterialUsageRate | undefined>((latest, rate) => {
        if (rate.activity !== record.activity || rate.dprUnit !== record.unit || rate.validFrom > record.date) {
          return latest;
        }
        return !latest || rate.validFrom >= latest.validFrom ? rate : latest;
      }, undefined);
      return total + (applicableRate ? record.quantity * applicableRate.quantityPerDprUnit : 0);
    }, 0);

    balances[material.id] = { received, used, remaining: received - used };
  }

  return balances;
}
