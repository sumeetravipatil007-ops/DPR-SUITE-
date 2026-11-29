import { BlockworkProgress, DPRRecord } from '../types/project';

export interface BlockworkTotals {
  lowerHeight: number;
  upperHeight: number;
  totalWallHeight: number;
  lowerWallHeight: number;
  sillBandThickness: number;
  hasSillBand: boolean;
}

export const getBlockworkTotals = (records: DPRRecord[]): BlockworkTotals => {
  const progress = records
    .map((record) => record.blockworkProgress)
    .filter((entry): entry is BlockworkProgress => Boolean(entry));
  const lowerRecords = progress.filter((entry) => entry.stage === 'lower');
  const upperRecords = progress.filter((entry) => entry.stage === 'upper');
  const sillBand = progress.find((entry) => entry.stage === 'sill_band');

  return {
    lowerHeight: lowerRecords.reduce((total, entry) => total + entry.height, 0),
    upperHeight: upperRecords.reduce((total, entry) => total + entry.height, 0),
    totalWallHeight: Math.max(0, ...progress.map((entry) => entry.totalWallHeight)),
    lowerWallHeight: Math.max(0, ...progress.map((entry) => entry.lowerWallHeight)),
    sillBandThickness: sillBand?.sillBandThickness || 0.1,
    hasSillBand: Boolean(sillBand),
  };
};

export const getBlockworkStageColor = (stage: BlockworkProgress['stage']): string => ({
  lower: '#f59e0b',
  sill_band: '#38bdf8',
  upper: '#22c55e',
}[stage]);