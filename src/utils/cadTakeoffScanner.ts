import { CadDrawingData, CadEntity } from '../types/cad';
import { ConstructionElement, ElementCategory } from '../types/project';
import { inferCadElementCategory, isCadAnnotationLayer } from './cadClassification';

export interface TakeoffCategorySummary {
  category: ElementCategory;
  count: number;
  totalLength: number; // in meters
  totalArea: number;   // in meters²
  entities: CadEntity[];
  estimatedVolume?: number; // m³
}

export interface DrawingTakeoffAnalysis {
  drawingId: string;
  fileName: string;
  totalEntities: number;
  layersAnalyzed: number;
  wallSummary: TakeoffCategorySummary;
  columnSummary: TakeoffCategorySummary;
  beamSummary: TakeoffCategorySummary;
  slabSummary: TakeoffCategorySummary;
  openingSummary: TakeoffCategorySummary;
  otherSummary: TakeoffCategorySummary;
  grandTotalLinearMeters: number;
  grandTotalPlanArea: number;
  detectedElements: ConstructionElement[];
}

/**
 * Intelligent CAD Drawing Scanner & Takeoff Classifier
 * Analyzes layers, geometry, areas, and aspect ratios to classify civil construction elements.
 */
export function analyzeDrawingTakeoff(
  drawing: CadDrawingData,
  floorId: string,
  floorName: string,
  defaultFloorHeight = 3.0
): DrawingTakeoffAnalysis {
  const scale = drawing.unitScaleFactor || 1.0;

  const wallEntities: CadEntity[] = [];
  const columnEntities: CadEntity[] = [];
  const beamEntities: CadEntity[] = [];
  const slabEntities: CadEntity[] = [];
  const openingEntities: CadEntity[] = [];
  const otherEntities: CadEntity[] = [];

  drawing.entities.forEach((ent) => {
    // Only inspect visible or structural entities
    const layerLower = (ent.layer || '').toLowerCase();
    const type = ent.type;

    if (['TEXT', 'MTEXT', 'DIMENSION', 'HATCH'].includes(type) || isCadAnnotationLayer(layerLower)) return;

    const lenMeters = (ent.length || 0) * scale;
    const areaSqMeters = (ent.area || 0) * scale * scale;
    const layerCategory = inferCadElementCategory(ent.layer);
    const isClosedShape = Boolean(ent.isClosed && ent.vertices && ent.vertices.length >= 3);
    const bounds = ent.boundingBox;
    const widthMeters = bounds ? (bounds.maxX - bounds.minX) * scale : 0;
    const heightMeters = bounds ? (bounds.maxY - bounds.minY) * scale : 0;
    const aspectRatio = Math.max(widthMeters, heightMeters) / Math.max(0.001, Math.min(widthMeters, heightMeters));
    const excludedShapeLayer = /furn|door|window|glaz|hatch|area|room|zone|title|detail|out[\s_-]*line/i.test(layerLower);

    if (layerCategory === 'Column' || (
      !layerCategory && !excludedShapeLayer && isClosedShape &&
      areaSqMeters > 0.04 && areaSqMeters < 1.2 && aspectRatio <= 2.5
    )) {
      columnEntities.push(ent);
    } else if (layerCategory === 'Beam') {
      beamEntities.push(ent);
    } else if (layerCategory === 'Slab' || (
      !layerCategory && !excludedShapeLayer && isClosedShape && areaSqMeters >= 4.0
    )) {
      slabEntities.push(ent);
    } else if (layerCategory === 'Door' || layerCategory === 'Window' || layerCategory === 'Opening') {
      openingEntities.push(ent);
    } else if (layerCategory === 'Wall') {
      wallEntities.push(ent);
    } else {
      otherEntities.push(ent);
    }
  });

  // Calculate summaries
  const summarize = (cat: ElementCategory, list: CadEntity[]): TakeoffCategorySummary => {
    let totalLen = 0;
    let totalAr = 0;
    list.forEach((e) => {
      totalLen += (e.length || 0) * scale;
      totalAr += (e.area || 0) * scale * scale;
    });
    return {
      category: cat,
      count: list.length,
      totalLength: Number(totalLen.toFixed(2)),
      totalArea: Number(totalAr.toFixed(2)),
      entities: list,
    };
  };

  const wallSum = summarize('Wall', wallEntities);
  const colSum = summarize('Column', columnEntities);
  const bmSum = summarize('Beam', beamEntities);
  const slabSum = summarize('Slab', slabEntities);
  const openSum = summarize('Opening', openingEntities);
  const othSum = summarize('Other', otherEntities);

  // Generate automatically identified construction elements
  const detectedElements: ConstructionElement[] = [];

  // Group walls by layer
  wallEntities.forEach((ent, i) => {
    const lenMeters = Number(((ent.length || 0) * scale).toFixed(2));
    if (lenMeters < 0.2) return;
    const isExternal = ent.layer.toLowerCase().includes('ext');
    const width = isExternal ? 0.23 : 0.15;
    detectedElements.push({
      id: `WAL-${isExternal ? 'EXT' : 'INT'}-${String(i + 1).padStart(2, '0')}`,
      name: `${isExternal ? 'External' : 'Internal'} Wall Section (${ent.layer})`,
      category: 'Wall',
      floorId,
      floorName,
      cadEntityId: ent.id,
      cadLayer: ent.layer,
      drawingId: drawing.id,
      geometricLength: lenMeters,
      geometricArea: 0,
      perimeter: lenMeters,
      siteWidth: width,
      siteHeight: defaultFloorHeight,
      siteThickness: width,
      openingDeductions: 0,
      remarks: `Auto-scanned ${width * 1000}mm masonry wall from layer ${ent.layer}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });

  // Columns
  columnEntities.forEach((ent, i) => {
    const arMeters = Number(((ent.area || 0) * scale * scale).toFixed(3));
    if (arMeters <= 0 || !ent.boundingBox) return;
    const columnWidth = Number(((ent.boundingBox.maxX - ent.boundingBox.minX) * scale).toFixed(3));
    const columnDepth = Number(((ent.boundingBox.maxY - ent.boundingBox.minY) * scale).toFixed(3));
    if (columnWidth <= 0 || columnDepth <= 0) return;
    const dimensionLabel = `${Math.round(columnWidth * 1000)}x${Math.round(columnDepth * 1000)}`;
    detectedElements.push({
      id: `COL-C${i + 1}`,
      name: `RCC Column C${i + 1} (${dimensionLabel})`,
      category: 'Column',
      floorId,
      floorName,
      cadEntityId: ent.id,
      cadLayer: ent.layer,
      drawingId: drawing.id,
      geometricLength: Math.max(columnWidth, columnDepth),
      geometricArea: arMeters,
      perimeter: Number((2 * (columnWidth + columnDepth)).toFixed(2)),
      siteWidth: columnWidth,
      siteHeight: defaultFloorHeight,
      siteThickness: columnDepth,
      openingDeductions: 0,
      remarks: `Auto-scanned RCC column ${dimensionLabel} from DXF outline on layer ${ent.layer}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });

  // Beams
  beamEntities.forEach((ent, i) => {
    const span = Number(((ent.length || 0) * scale).toFixed(2));
    detectedElements.push({
      id: `BM-PB${i + 1}`,
      name: `RCC Beam PB-${i + 1} (Span ${span}m)`,
      category: 'Beam',
      floorId,
      floorName,
      cadEntityId: ent.id,
      cadLayer: ent.layer,
      drawingId: drawing.id,
      geometricLength: span,
      geometricArea: 0,
      perimeter: Number((span * 2).toFixed(2)),
      siteWidth: 0.25,
      siteHeight: 0.45,
      siteThickness: 0.25,
      openingDeductions: 0,
      remarks: `Auto-scanned 250x450mm RCC beam from layer ${ent.layer}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });

  // Slabs
  slabEntities.forEach((ent, i) => {
    const slabArea = Number(((ent.area || 0) * scale * scale).toFixed(2));
    if (slabArea <= 0) return;
    detectedElements.push({
      id: `SLB-S${i + 1}`,
      name: `Suspended Slab Panel S${i + 1} (${slabArea} m²)`,
      category: 'Slab',
      floorId,
      floorName,
      cadEntityId: ent.id,
      cadLayer: ent.layer,
      drawingId: drawing.id,
      geometricLength: Number(((ent.length || 0) * scale).toFixed(2)),
      geometricArea: slabArea,
      perimeter: Number(((ent.perimeter || 0) * scale).toFixed(2)),
      siteWidth: 0,
      siteHeight: 0,
      siteThickness: 0.15,
      openingDeductions: 0,
      remarks: `Auto-scanned 150mm thick RCC slab panel from ${ent.layer}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });

  // Doors & Windows
  openingEntities.forEach((ent, i) => {
    const lenMeters = Number(((ent.length || 0) * scale).toFixed(2));
    const isDoor = ent.layer.toLowerCase().includes('door');
    const height = isDoor ? 2.1 : 1.5;
    const width = lenMeters > 0.5 && lenMeters < 3.0 ? lenMeters : isDoor ? 1.0 : 1.5;
    const dedArea = Number((width * height).toFixed(2));

    detectedElements.push({
      id: `${isDoor ? 'DOR' : 'WIN'}-${i + 1}`,
      name: `${isDoor ? 'Door' : 'Window'} Opening (${Math.round(width * 1000)}x${Math.round(height * 1000)})`,
      category: isDoor ? 'Door' : 'Window',
      floorId,
      floorName,
      cadEntityId: ent.id,
      cadLayer: ent.layer,
      drawingId: drawing.id,
      geometricLength: width,
      geometricArea: dedArea,
      perimeter: Number(((width + height) * 2).toFixed(2)),
      siteWidth: 0.15,
      siteHeight: height,
      siteThickness: 0.05,
      openingDeductions: dedArea,
      remarks: `Auto-scanned opening deduction from layer ${ent.layer}`,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  });

  return {
    drawingId: drawing.id,
    fileName: drawing.fileName,
    totalEntities: drawing.entities.length,
    layersAnalyzed: Object.keys(drawing.layers).length,
    wallSummary: wallSum,
    columnSummary: colSum,
    beamSummary: bmSum,
    slabSummary: slabSum,
    openingSummary: openSum,
    otherSummary: othSum,
    grandTotalLinearMeters: Number((wallSum.totalLength + bmSum.totalLength).toFixed(2)),
    grandTotalPlanArea: Number((slabSum.totalArea + colSum.totalArea).toFixed(2)),
    detectedElements,
  };
}
