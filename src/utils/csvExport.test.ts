import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDprWorkbook } from './csvExport';

test('buildDprWorkbook creates activity sheets with measurement columns and formulas', () => {
  const project = {
    id: 'p1',
    name: 'Demo Project',
    code: 'DP-001',
    siteEngineer: 'Engineer',
    floors: [
      {
        id: 'f1',
        name: 'Ground Floor',
        elements: [
          {
            id: 'e1',
            name: 'Wall A',
            category: 'Wall',
            floorId: 'f1',
            floorName: 'Ground Floor',
            geometricLength: 5,
            area: 0,
            perimeter: 10,
            siteWidth: 0.2,
            siteHeight: 3,
            siteThickness: 0.2,
            openingDeductions: 0,
            cadLayer: 'WALL',
            createdAt: '',
            updatedAt: '',
          },
        ],
      },
    ],
    dprRecords: [
      {
        id: 'r1',
        slNo: 1,
        date: '2026-11-01',
        projectId: 'p1',
        projectName: 'Demo Project',
        floorId: 'f1',
        floorName: 'Ground Floor',
        elementId: 'e1',
        elementName: 'Wall A',
        activity: 'Brickwork',
        quantity: 3,
        unit: 'm³',
        calculatedFromCad: true,
        remarks: '',
        status: 'Completed',
        engineerName: 'Engineer',
      },
      {
        id: 'r2',
        slNo: 2,
        date: '2026-11-01',
        projectId: 'p1',
        projectName: 'Demo Project',
        floorId: 'f1',
        floorName: 'Ground Floor',
        elementId: 'e1',
        elementName: 'Wall A',
        activity: 'Internal Plaster',
        quantity: 15,
        unit: 'm²',
        calculatedFromCad: true,
        remarks: '',
        status: 'Completed',
        engineerName: 'Engineer',
      },
    ],
  } as any;

  const workbook = buildDprWorkbook(project, project.dprRecords);
  const sheetNames = workbook.SheetNames;
  assert.equal(sheetNames[0], 'Block Work');
  const sheet = workbook.Sheets['Block Work'];
  assert.ok(sheet);
  assert.equal(sheet['A1'].v, 'SI No');
  assert.deepEqual(
    ['B1', 'C1', 'D1', 'E1', 'F1', 'G1'].map((cell) => sheet[cell].v),
    ['Location', 'Unit', 'Length', 'Width', 'Depth', 'Quantity']
  );
  assert.deepEqual(
    ['B2', 'C2', 'D2', 'E2', 'F2'].map((cell) => sheet[cell].v),
    ['Ground Floor', 'm³', 5, 0.2, 3]
  );
  assert.equal(
    sheet['G2'].f,
    '=IF(AND(D2="",E2="",F2=""),"",IF(D2="",1,D2)*IF(E2="",1,E2)*IF(F2="",1,F2))'
  );
  assert.equal(sheet['G3'].f, '=SUM(G2:G2)');

  const plasterSheet = workbook.Sheets['Plastering'];
  assert.ok(plasterSheet);
  assert.equal(plasterSheet['D2'].v, 5);
  assert.equal(plasterSheet['E2'].v, 3);
  assert.equal(plasterSheet['F2']?.v ?? '', '');
  assert.equal(plasterSheet['G2'].f, sheet['G2'].f);
});
