// Complete AutoCAD Color Index (ACI 0-255) palette + TrueColor resolver

const ACI_STANDARD: Record<number, string> = {
  1: '#FF2E2E', // Red
  2: '#FACC15', // Yellow
  3: '#22C55E', // Green
  4: '#22D3EE', // Cyan
  5: '#3B82F6', // Blue
  6: '#E879F9', // Magenta
  7: '#E2E8F0', // White / Black (adjusted for dark CAD canvas)
  8: '#64748B', // Dark Gray
  9: '#94A3B8', // Light Gray
};

// Generate remaining standard AutoCAD ACI 10-255 hues accurately
const HUE_BASE_COLORS: Array<[number, number, number]> = [
  [255, 0, 0],     // 10: Red
  [255, 63, 0],    // 20
  [255, 127, 0],   // 30: Orange
  [255, 191, 0],   // 40
  [255, 255, 0],   // 50: Yellow
  [191, 255, 0],   // 60
  [127, 255, 0],   // 70
  [63, 255, 0],    // 80
  [0, 255, 0],     // 90: Green
  [0, 255, 63],    // 100
  [0, 255, 127],   // 110
  [0, 255, 191],   // 120
  [0, 255, 255],   // 130: Cyan
  [0, 191, 255],   // 140
  [0, 127, 255],   // 150
  [0, 63, 255],    // 160
  [0, 0, 255],     // 170: Blue
  [63, 0, 255],    // 180
  [127, 0, 255],   // 190
  [191, 0, 255],   // 200
  [255, 0, 255],   // 210: Magenta
  [255, 0, 191],   // 220
  [255, 0, 127],   // 230
  [255, 0, 63],    // 240
];

const GRAY_RAMP = [
  '#333333', // 250
  '#545454', // 251
  '#767676', // 252
  '#989898', // 253
  '#BABABA', // 254
  '#EBEBEB', // 255
];

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n)))
    .toString(16)
    .padStart(2, '0');
}

export function aciToHex(aci: number, darkBackground = true): string {
  const idx = Math.abs(Math.trunc(aci));
  if (idx === 7) {
    return darkBackground ? '#E6EDF6' : '#0F172A';
  }
  if (ACI_STANDARD[idx]) {
    return ACI_STANDARD[idx];
  }
  if (idx >= 250 && idx <= 255) {
    return GRAY_RAMP[idx - 250];
  }
  if (idx >= 10 && idx <= 249) {
    const hueIdx = Math.floor((idx - 10) / 10);
    const subIdx = (idx - 10) % 10;
    const [r0, g0, b0] = HUE_BASE_COLORS[hueIdx] ?? [200, 200, 200];
    // Brightness and tint modulation per AutoCAD ACI table
    const row = Math.floor(subIdx / 2); // 0..4 (1.0, 0.8, 0.6, 0.45, 0.3)
    const isLight = subIdx % 2 === 1;
    const scaleTable = [1.0, 0.8, 0.6, 0.45, 0.3];
    const scale = scaleTable[row] ?? 1.0;

    let r = r0 * scale;
    let g = g0 * scale;
    let b = b0 * scale;
    if (isLight) {
      r = r + (255 - r) * 0.5;
      g = g + (255 - g) * 0.5;
      b = b + (255 - b) * 0.5;
    }
    return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
  }
  return darkBackground ? '#E6EDF6' : '#0F172A';
}

export function trueColorToHex(trueColor: number): string {
  const r = (trueColor >> 16) & 0xff;
  const g = (trueColor >> 8) & 0xff;
  const b = trueColor & 0xff;
  // Ensure very dark truecolors remain legible on dark CAD viewport
  if (r < 24 && g < 24 && b < 24) {
    return '#CBD5E1';
  }
  return `#${toHexByte(r)}${toHexByte(g)}${toHexByte(b)}`;
}

export function resolveEntityColor(options: {
  entityTrueColor?: number;
  entityColorIndex?: number;
  layerColorIndex: number;
  layerTrueColor?: number;
  inheritedBlockHex?: string;
  inheritedBlockSource?: string;
  darkBackground?: boolean;
}): { hex: string; source: string } {
  const darkBg = options.darkBackground ?? true;

  // 1. Explicit 24-bit TrueColor on entity
  if (options.entityTrueColor !== undefined && options.entityTrueColor !== 0) {
    const hex = trueColorToHex(options.entityTrueColor);
    const r = (options.entityTrueColor >> 16) & 0xff;
    const g = (options.entityTrueColor >> 8) & 0xff;
    const b = options.entityTrueColor & 0xff;
    return { hex, source: `TrueColor (${r}, ${g}, ${b})` };
  }

  const aci = options.entityColorIndex;

  // 2. ByBlock (0)
  if (aci === 0 && options.inheritedBlockHex) {
    return {
      hex: options.inheritedBlockHex,
      source: `ByBlock (${options.inheritedBlockSource ?? 'Inherited'})`,
    };
  }

  // 3. Explicit ACI (1..255)
  if (aci !== undefined && aci !== 256 && aci !== 0) {
    const absAci = Math.abs(aci);
    return {
      hex: aciToHex(absAci, darkBg),
      source: `ACI ${absAci}`,
    };
  }

  // 4. ByLayer (default or 256)
  if (options.layerTrueColor !== undefined && options.layerTrueColor !== 0) {
    return {
      hex: trueColorToHex(options.layerTrueColor),
      source: 'ByLayer (TrueColor)',
    };
  }

  const layerAci = Math.abs(options.layerColorIndex || 7);
  return {
    hex: aciToHex(layerAci, darkBg),
    source: `ByLayer (ACI ${layerAci})`,
  };
}
