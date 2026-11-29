import assert from 'node:assert/strict';
import { Floor, Project } from '../src/types/project';
import { getWorkAreaFloors, initializeWorkAreaFloors, setWorkAreaFloors } from '../src/utils/workAreaFloors';

const legacyProject = {
  id: 'project',
  name: 'Test Project',
  code: 'TEST',
  location: 'Site',
  client: 'Client',
  contractor: 'Contractor',
  siteEngineer: 'Engineer',
  projectManager: 'Manager',
  startDate: '2026-01-01',
  targetEndDate: '2026-12-31',
  status: 'Active',
  defaultUnits: 'm',
  floors: [{
    id: 'ground',
    name: 'Ground',
    levelNumber: 0,
    height: 3,
    elements: [],
    createdAt: '2026-01-01',
    drawingsByWorkArea: {
      rcc: { fileName: 'rcc.dxf' } as Floor['drawing'],
      hvac: { fileName: 'hvac.dxf' } as Floor['drawing'],
    },
  }],
  dprRecords: [{
    slNo: 1,
    id: 'rcc-record',
    workArea: 'rcc',
    date: '2026-01-01',
    projectId: 'project',
    projectName: 'Test Project',
    floorId: 'ground',
    floorName: 'Ground',
    elementId: 'element',
    elementName: 'Concrete',
    activity: 'Concrete',
    quantity: 1,
    unit: 'm³',
    calculatedFromCad: false,
    remarks: '',
    status: 'Completed',
  }],
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
} as Project;

const migrated = initializeWorkAreaFloors(legacyProject);
assert.equal(migrated.floorsByWorkArea?.rcc?.length, 1);
assert.equal(migrated.floorsByWorkArea?.finishing?.length, 1);
assert.notEqual(migrated.floorsByWorkArea?.rcc?.[0].id, migrated.floorsByWorkArea?.hvac?.[0].id);
assert.equal(migrated.floorsByWorkArea?.rcc?.[0].drawingsByWorkArea?.rcc?.fileName, 'rcc.dxf');
assert.equal(migrated.floorsByWorkArea?.rcc?.[0].drawingsByWorkArea?.hvac, undefined);
assert.equal(migrated.floorsByWorkArea?.hvac?.[0].drawingsByWorkArea?.hvac?.fileName, 'hvac.dxf');
assert.equal(migrated.floorsByWorkArea?.hvac?.[0].drawingsByWorkArea?.rcc, undefined);
assert.equal(migrated.dprRecords[0].floorId, migrated.floorsByWorkArea?.rcc?.[0].id);

const rccFloors = [...getWorkAreaFloors(migrated, 'rcc'), { ...getWorkAreaFloors(migrated, 'rcc')[0], id: 'rcc-new', levelNumber: 1 }];
const changed = setWorkAreaFloors(migrated, 'rcc', rccFloors);
assert.equal(getWorkAreaFloors(changed, 'rcc').length, 2);
assert.equal(getWorkAreaFloors(changed, 'hvac').length, 1);
assert.equal(getWorkAreaFloors(changed, 'finishing').length, 1);

console.log('Work-area floor isolation tests passed.');