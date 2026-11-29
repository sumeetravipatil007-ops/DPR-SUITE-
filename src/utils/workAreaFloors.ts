import { Floor, Project, WorkArea } from '../types/project';

export const WORK_AREAS: WorkArea[] = ['rcc', 'finishing', 'electrical', 'hvac'];

export const getWorkAreaFloors = (project: Project, workArea: WorkArea): Floor[] =>
  project.floorsByWorkArea?.[workArea] || project.floors;

export const initializeWorkAreaFloors = (project: Project): Project => {
  if (WORK_AREAS.every((workArea) => project.floorsByWorkArea?.[workArea])) return project;

  const sourceFloors = project.floors || [];
  const floorsByWorkArea = { ...(project.floorsByWorkArea || {}) };
  const floorIdsByArea = new Map<WorkArea, Map<string, string>>();

  for (const workArea of WORK_AREAS) {
    if (floorsByWorkArea[workArea]) {
      floorIdsByArea.set(workArea, new Map(floorsByWorkArea[workArea]!.map((floor) => [floor.id, floor.id])));
      continue;
    }

    const idMap = new Map<string, string>();
    sourceFloors.forEach((floor) => idMap.set(floor.id, `${floor.id}__${workArea}`));
    floorIdsByArea.set(workArea, idMap);
    floorsByWorkArea[workArea] = sourceFloors.map((floor) => {
      const { drawing: legacyDrawing, ...floorData } = floor;
      const areaDrawing = floor.drawingsByWorkArea?.[workArea]
        || (workArea === 'finishing' ? legacyDrawing : undefined);
      return {
        ...floorData,
        id: idMap.get(floor.id)!,
        elements: (floor.elements || []).map((element) => ({
          ...element,
          floorId: idMap.get(floor.id)!,
          floorName: floor.name,
        })),
        drawingsByWorkArea: areaDrawing ? { [workArea]: areaDrawing } : {},
      };
    });
  }

  const dprRecords = (project.dprRecords || []).map((record) => {
    const workArea = record.workArea || 'finishing';
    const mappedFloorId = floorIdsByArea.get(workArea)?.get(record.floorId);
    const mappedFloor = floorsByWorkArea[workArea]?.find((floor) => floor.id === mappedFloorId);
    return mappedFloorId
      ? { ...record, workArea, floorId: mappedFloorId, floorName: mappedFloor?.name || record.floorName }
      : { ...record, workArea };
  });

  const normalizedFloorsByWorkArea = floorsByWorkArea as Record<WorkArea, Floor[]>;
  return {
    ...project,
    floors: normalizedFloorsByWorkArea.finishing || sourceFloors,
    floorsByWorkArea: normalizedFloorsByWorkArea,
    dprRecords,
  };
};

export const setWorkAreaFloors = (project: Project, workArea: WorkArea, floors: Floor[]): Project => {
  const initialized = initializeWorkAreaFloors(project);
  const floorsByWorkArea = { ...initialized.floorsByWorkArea!, [workArea]: floors };
  return {
    ...initialized,
    floorsByWorkArea,
    floors: floorsByWorkArea.finishing || initialized.floors,
  };
};