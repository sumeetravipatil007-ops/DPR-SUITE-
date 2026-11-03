import ACI_INDEX_COLORS from 'dxf-parser/dist/AutoCadColorIndex.js';

// AutoCAD Color Index (ACI) standard mapping and CAD Layer color palette
export const ACI_COLORS: Record<number, string> = {
  1: '#EF4444', // Red
  2: '#EAB308', // Yellow
  3: '#22C55E', // Green
  4: '#06B6D4', // Cyan
  5: '#3B82F6', // Blue
  6: '#EC4899', // Magenta
  7: '#F8FAFC', // White / ByLayer
  8: '#64748B', // Dark Gray
  9: '#94A3B8', // Light Gray
  10: '#DC2626',
  20: '#EA580C',
  30: '#F97316',
  40: '#F59E0B',
  50: '#84CC16',
  60: '#16A34A',
  70: '#10B981',
  80: '#14B8A6',
  90: '#06B6D4',
  110: '#0284C7',
  130: '#0EA5E9',
  150: '#2563EB',
  170: '#6366F1',
  190: '#7C3AED',
  200: '#A855F7',
  210: '#D946EF',
  220: '#EC4899',
  230: '#F43F5E',
  240: '#475569',
  250: '#334155',
  255: '#FFFFFF',
};

// Rich, high-contrast architectural & structural CAD palette presets
export const CAD_PALETTE_SWATCHES = [
  { name: 'Red (Columns / Priority)', hex: '#EF4444' },
  { name: 'Orange (Openings / Cutouts)', hex: '#F97316' },
  { name: 'Amber (Slabs / Flooring)', hex: '#F59E0B' },
  { name: 'Yellow (Walls / Partitions)', hex: '#EAB308' },
  { name: 'Lime (Landscaping / Levels)', hex: '#84CC16' },
  { name: 'Green (Doors / Entry)', hex: '#22C55E' },
  { name: 'Emerald (Structural Framing)', hex: '#10B981' },
  { name: 'Teal (Stairs / Circulation)', hex: '#14B8A6' },
  { name: 'Cyan (Glazing / Windows)', hex: '#06B6D4' },
  { name: 'Sky (Dimensions / Text)', hex: '#38BDF8' },
  { name: 'Blue (Furniture / Fixtures)', hex: '#3B82F6' },
  { name: 'Indigo (Grid / Centerlines)', hex: '#6366F1' },
  { name: 'Violet (Beams / Lintels)', hex: '#8B5CF6' },
  { name: 'Purple (Plumbing / MEP)', hex: '#A855F7' },
  { name: 'Fuchsia (Equipment)', hex: '#D946EF' },
  { name: 'Pink (Perimeter Outline)', hex: '#EC4899' },
  { name: 'Rose (Highlight / Safety)', hex: '#F43F5E' },
  { name: 'White / Neutral (Layer 0)', hex: '#F8FAFC' },
  { name: 'Slate (Hatch / Shading)', hex: '#64748B' },
  { name: 'Light Gray (Annotations)', hex: '#94A3B8' },
];

export const CAD_PALETTE_COLORS = CAD_PALETTE_SWATCHES.map((s) => s.hex);

/**
 * Return ACI color or default
 */
export function getAciColor(colorIndex?: number, defaultColor = '#94A3B8'): string {
  if (colorIndex === undefined || colorIndex === null) return defaultColor;
  const absIndex = Math.abs(colorIndex);
  if (absIndex === 256 || absIndex === 0) return defaultColor; // BYLAYER or BYBLOCK
  const rgb = ACI_INDEX_COLORS[absIndex];
  if (typeof rgb === 'number') return `#${rgb.toString(16).padStart(6, '0').toUpperCase()}`;
  return ACI_COLORS[absIndex] || defaultColor;
}

/**
 * Hash string to deterministic palette index
 */
function hashStringToIndex(str: string, max: number): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash) % max;
}

/**
 * Smart suggestion for layer color based on standard architectural/structural naming conventions
 */
export function suggestLayerColor(layerName: string, fallbackIndex?: number): string {
  const upper = (layerName || '').toUpperCase();

  // Standard architectural & civil conventions
  if (upper.includes('WALL') || upper.includes('BRICK') || upper.includes('MASON')) return '#EAB308'; // Yellow
  if (upper.includes('COL') || upper.includes('PILLAR')) return '#EF4444'; // Red
  if (upper.includes('BEAM') || upper.includes('LINTEL')) return '#8B5CF6'; // Violet
  if (upper.includes('DOOR')) return '#22C55E'; // Green
  if (upper.includes('GLAZ') || upper.includes('WIND') || upper.includes('GLASS')) return '#06B6D4'; // Cyan
  if (upper.includes('FLOR') || upper.includes('SLAB') || upper.includes('FLOOR')) return '#F59E0B'; // Amber
  if (upper.includes('STRS') || upper.includes('STAIR')) return '#14B8A6'; // Teal
  if (upper.includes('FURN')) return '#3B82F6'; // Blue
  if (upper.includes('DIM') || upper.includes('ANNO') || upper.includes('TEXT') || upper.includes('IDEN')) return '#38BDF8'; // Sky
  if (upper.includes('OUTLINE') || upper.includes('OUT LINE') || upper.includes('BOUND')) return '#EC4899'; // Pink
  if (upper.includes('CUTOUT') || upper.includes('OPEN')) return '#F97316'; // Orange
  if (upper.includes('HATCH') || upper.includes('PATT')) return '#64748B'; // Slate
  if (upper.includes('GRID') || upper.includes('AXIS') || upper.includes('CENTER')) return '#6366F1'; // Indigo
  if (upper === '0' || upper === 'DEFPOINTS') return '#F8FAFC'; // White/Default

  // Deterministic fallback from palette
  const idx = fallbackIndex !== undefined ? fallbackIndex % CAD_PALETTE_COLORS.length : hashStringToIndex(layerName, CAD_PALETTE_COLORS.length);
  return CAD_PALETTE_COLORS[idx];
}
