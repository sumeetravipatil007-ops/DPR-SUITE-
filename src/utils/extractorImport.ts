import type { ProjectWorkScopeTotals } from '../types/project';

export interface ExtractorSummaryData {
  projectName?: string;
  projectCode?: string;
  exportTimestamp?: string;
  totalSteelWeightKg?: number;
  totalSteelWeightWithWastageKg?: number;
  totalSteelTonnes?: number;
  totalRCCVolumeM3?: number;
  totalPCCVolumeM3?: number;
  totalShutteringAreaM2?: number;
  raw?: Record<string, any>;
}

const normalizeNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
};

const csvToObject = (csvText: string): Record<string, string> | null => {
  const lines = csvText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;

  const headers = lines[0].split(',').map((value) => value.trim().replace(/^"|"$/g, ''));
  const values = lines[1].split(',').map((value) => value.trim().replace(/^"|"$/g, ''));

  if (!headers.length || !values.length || headers.length !== values.length) return null;

  return headers.reduce<Record<string, string>>((acc, header, index) => {
    acc[header] = values[index] ?? '';
    return acc;
  }, {});
};

export function parseExtractorSummary(raw: unknown): ExtractorSummaryData | null {
  if (!raw || typeof raw !== 'object') return null;

  const record = raw as Record<string, any>;
  const summary = record.summary && typeof record.summary === 'object' ? record.summary as Record<string, any> : record;

  if (!summary || typeof summary !== 'object') return null;

  const totalSteelWeightKg = normalizeNumber(summary.totalSteelWeightKg ?? record.totalSteelWeightKg);
  const totalSteelWeightWithWastageKg = normalizeNumber(summary.totalSteelWeightWithWastageKg ?? record.totalSteelWeightWithWastageKg);
  const totalSteelTonnes = normalizeNumber(summary.totalSteelTonnes ?? record.totalSteelTonnes);
  const totalRCCVolumeM3 = normalizeNumber(summary.totalRCCVolumeM3 ?? record.totalRCCVolumeM3);
  const totalPCCVolumeM3 = normalizeNumber(summary.totalPCCVolumeM3 ?? record.totalPCCVolumeM3);
  const totalShutteringAreaM2 = normalizeNumber(summary.totalShutteringAreaM2 ?? record.totalShutteringAreaM2);

  if (
    totalSteelWeightKg === undefined &&
    totalSteelWeightWithWastageKg === undefined &&
    totalSteelTonnes === undefined &&
    totalRCCVolumeM3 === undefined &&
    totalPCCVolumeM3 === undefined &&
    totalShutteringAreaM2 === undefined
  ) {
    return null;
  }

  return {
    projectName: typeof record.project?.title === 'string' ? record.project.title : undefined,
    projectCode: typeof record.project?.projectCode === 'string' ? record.project.projectCode : undefined,
    exportTimestamp: typeof record.exportTimestamp === 'string' ? record.exportTimestamp : undefined,
    totalSteelWeightKg,
    totalSteelWeightWithWastageKg,
    totalSteelTonnes,
    totalRCCVolumeM3,
    totalPCCVolumeM3,
    totalShutteringAreaM2,
    raw: record,
  };
}

export function mapExtractorSummaryToProjectScope(summary: ExtractorSummaryData): ProjectWorkScopeTotals {
  return {
    concrete: summary.totalRCCVolumeM3,
    barsUsed: summary.totalSteelWeightWithWastageKg ?? summary.totalSteelWeightKg,
    shuttering: summary.totalShutteringAreaM2,
    flooring: undefined,
    plaster: undefined,
    brickwork: undefined,
  };
}

export async function parseExtractorFile(file: File): Promise<ExtractorSummaryData | null> {
  const name = file.name.toLowerCase();

  try {
    const text = await file.text();
    const trimmed = text.trim();

    if (!trimmed) return null;

    if (name.endsWith('.json')) {
      const parsed = JSON.parse(trimmed);
      return parseExtractorSummary(parsed);
    }

    if (name.endsWith('.csv')) {
      const mapped = csvToObject(trimmed);
      if (!mapped) return null;

      const summary = {
        totalSteelWeightKg: normalizeNumber(mapped.totalSteelWeightKg ?? mapped['Total Steel Weight (kg)']),
        totalSteelWeightWithWastageKg: normalizeNumber(mapped.totalSteelWeightWithWastageKg ?? mapped['Total Steel Weight With Wastage (kg)'] ?? mapped['Total Steel Weight with Wastage (kg)']),
        totalSteelTonnes: normalizeNumber(mapped.totalSteelTonnes ?? mapped['Total Steel Tonnes']),
        totalRCCVolumeM3: normalizeNumber(mapped.totalRCCVolumeM3 ?? mapped['Total RCC Volume (m3)'] ?? mapped['Concrete Volume (m3)']),
        totalPCCVolumeM3: normalizeNumber(mapped.totalPCCVolumeM3 ?? mapped['Total PCC Volume (m3)']),
        totalShutteringAreaM2: normalizeNumber(mapped.totalShutteringAreaM2 ?? mapped['Total Shuttering Area (m2)']),
      };

      const candidate = parseExtractorSummary(summary);
      return candidate;
    }
  } catch {
    return null;
  }

  return null;
}
