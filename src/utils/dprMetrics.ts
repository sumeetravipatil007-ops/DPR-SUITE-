import { ConstructionActivityType, ConstructionElement, DPRRecord, Project, ProjectWorkScopeKey, ProjectWorkScopeTotals } from '../types/project';

const PLASTERING_ACTIVITIES = new Set([
  'Internal Plaster',
  'Internal Wall Plaster',
  'Ceiling Plaster',
  'External Plaster',
]);

const FLOORING_ACTIVITIES = new Set([
  'Flooring',
  'Floor Tile',
  'Corridor Granite',
  'Toilet Flooring',
  'Skirting',
  'Screed',
]);

export const isPlasteringActivity = (activity: string): boolean => PLASTERING_ACTIVITIES.has(activity);

export const isFlooringActivity = (activity: string): boolean => FLOORING_ACTIVITIES.has(activity);

export const getBoqScopeTotals = (
  boqQuantities?: Partial<Record<ConstructionActivityType, number>>
): ProjectWorkScopeTotals => {
  const totals: ProjectWorkScopeTotals = {};

  Object.entries(boqQuantities || {}).forEach(([activity, quantity]) => {
    const value = Number(quantity);
    if (!Number.isFinite(value) || value < 0) return;

    switch (activity) {
      case 'Concrete':
      case 'Slab Concrete':
        totals.concrete = (totals.concrete ?? 0) + value;
        break;
      case 'Bars Used':
        totals.barsUsed = (totals.barsUsed ?? 0) + value;
        break;
      case 'Brickwork':
        totals.brickwork = (totals.brickwork ?? 0) + value;
        break;
      case 'Internal Plaster':
      case 'Internal Wall Plaster':
      case 'Ceiling Plaster':
      case 'External Plaster':
        totals.plaster = (totals.plaster ?? 0) + value;
        break;
      case 'Shuttering':
        totals.shuttering = (totals.shuttering ?? 0) + value;
        break;
      case 'Flooring':
      case 'Floor Tile':
      case 'Corridor Granite':
      case 'Toilet Flooring':
      case 'Skirting':
      case 'Screed':
        totals.flooring = (totals.flooring ?? 0) + value;
        break;
      default:
        break;
    }
  });

  return totals;
};

export const getProjectScopeTotals = (project: Pick<Project, 'workScopeTotals' | 'boqQuantities'>): ProjectWorkScopeTotals => {
  const boqTotals = getBoqScopeTotals(project.boqQuantities);
  const effective: ProjectWorkScopeTotals = {
    concrete: boqTotals.concrete ?? project.workScopeTotals?.concrete,
    barsUsed: boqTotals.barsUsed ?? project.workScopeTotals?.barsUsed,
    brickwork: boqTotals.brickwork ?? project.workScopeTotals?.brickwork,
    plaster: boqTotals.plaster ?? project.workScopeTotals?.plaster,
    shuttering: boqTotals.shuttering ?? project.workScopeTotals?.shuttering,
    flooring: boqTotals.flooring ?? project.workScopeTotals?.flooring,
  };

  return Object.fromEntries(
    Object.entries(effective).filter(([, value]) => value !== undefined)
  ) as ProjectWorkScopeTotals;
};

export const getProjectWorkQuantities = (records: DPRRecord[]) => {
  const totals = {
    concrete: 0,
    barsUsed: 0,
    brickwork: 0,
    plaster: 0,
    shuttering: 0,
    flooring: 0,
  };

  records.forEach((record) => {
    if ((record.activity === 'Concrete' || record.activity === 'Slab Concrete') && record.unit === 'm³') {
      totals.concrete += record.quantity;
    }
    if (record.activity === 'Bars Used' && record.unit === 'kg') totals.barsUsed += record.quantity;
    if (record.activity === 'Brickwork' && record.unit === 'm³') totals.brickwork += record.quantity;
    if (isPlasteringActivity(record.activity) && record.unit === 'm²') totals.plaster += record.quantity;
    if (record.activity === 'Shuttering' && record.unit === 'm²') totals.shuttering += record.quantity;
    if (isFlooringActivity(record.activity) && record.unit === 'm²') totals.flooring += record.quantity;
  });

  return totals;
};

export const getLoggedWallEntityIdsByActivity = (
  records: DPRRecord[],
  elements: ConstructionElement[],
  floorId: string,
  drawingId?: string
): Partial<Record<ConstructionActivityType, string[]>> => {
  const entityIdsByActivity = new Map<ConstructionActivityType, Set<string>>();

  records.forEach((record) => {
    if (record.floorId !== floorId) return;
    const element = elements.find((item) => item.id === record.elementId);
    if (!element || (drawingId && element.drawingId && element.drawingId !== drawingId)) return;
    const entityIds = entityIdsByActivity.get(record.activity) || new Set<string>();
    if (element.cadEntityId) entityIds.add(element.cadEntityId);
    element.cadBoundaryEntityIds?.forEach((entityId) => entityIds.add(entityId));
    record.wallBoundaryEntityIds?.forEach((entityId) => entityIds.add(entityId));
    entityIdsByActivity.set(record.activity, entityIds);
  });

  const result: Partial<Record<ConstructionActivityType, string[]>> = {};
  entityIdsByActivity.forEach((entityIds, activity) => {
    result[activity] = [...entityIds];
  });
  return result;
};