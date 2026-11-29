import * as XLSX from 'xlsx';
import { DPRRecord, Project } from '../types/project';

const SHEET_PRIORITY = ['Block Work', 'Plastering', 'Tile Flooring'];
const SHEET_HEADERS = ['SI No', 'Location', 'Unit', 'Length', 'Width', 'Depth', 'Quantity'];

const getTodayDateKey = () => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${today.getFullYear()}-${month}-${day}`;
};

const normalizeActivitySheetName = (activity: string): string => {
  const value = (activity || '').trim();
  if (!value) return 'Other';
  if (/brickwork|block work|blockwork|masonry/i.test(value)) return 'Block Work';
  if (/plaster|putty|waterproofing|dado|skirting|painting|ceiling/i.test(value)) return 'Plastering';
  if (/tile|granite|flooring|floor tile|toilet flooring|corridor granite/i.test(value)) return 'Tile Flooring';
  return value;
};

const getElementForRecord = (project: Project, record: DPRRecord) => {
  for (const floor of project.floors) {
    const match = floor.elements.find((element) => element.id === record.elementId);
    if (match) return match;
  }
  return undefined;
};

const clampMetric = (value: number | undefined | null): number | '' => {
  if (value === undefined || value === null || Number.isNaN(value) || !Number.isFinite(value)) return '';
  return Number(value.toFixed(2));
};

const getMeasurementValues = (project: Project, record: DPRRecord) => {
  const element = getElementForRecord(project, record);

  if (!element) {
    return { length: '', width: '', depth: '' };
  }

  const length = clampMetric(element.geometricLength || element.perimeter || element.siteHeight || 0);
  const width = clampMetric(element.siteWidth || element.siteThickness || 0);
  const depth = clampMetric(element.siteHeight || element.siteThickness || 0);
  const drawingLength = clampMetric(element.geometricLength);
  const drawingWidth = clampMetric(element.siteWidth);
  const enteredHeight = clampMetric(element.siteHeight);

  switch (record.activity) {
    case 'Brickwork':
      return { length: drawingLength, width: drawingWidth, depth: enteredHeight };
    case 'Concrete':
    case 'Slab Concrete':
    case 'Shuttering':
      return { length, width, depth };
    case 'Internal Plaster':
    case 'Internal Wall Plaster':
    case 'Ceiling Plaster':
    case 'Wall Care Putty':
    case 'External Plaster':
    case 'Painting':
      return { length: drawingLength, width: enteredHeight, depth: '' };
    case 'Floor Tile':
    case 'Corridor Granite':
    case 'Toilet Flooring':
    case 'Flooring':
      return { length, width: depth, depth: '' };
    default:
      return { length, width, depth };
  }
};

const buildQuantityFormula = (rowNumber: number) =>
  `=IF(AND(D${rowNumber}="",E${rowNumber}="",F${rowNumber}=""),"",IF(D${rowNumber}="",1,D${rowNumber})*IF(E${rowNumber}="",1,E${rowNumber})*IF(F${rowNumber}="",1,F${rowNumber}))`;

const buildSheetNameOrder = (records: DPRRecord[]) => {
  const order: string[] = [];
  const seen = new Set<string>();

  for (const sheetName of SHEET_PRIORITY) {
    const hasEntries = records.some((record) => normalizeActivitySheetName(record.activity) === sheetName);
    if (hasEntries) {
      order.push(sheetName);
      seen.add(sheetName);
    }
  }

  const extras = Array.from(
    new Set(
      records
        .map((record) => normalizeActivitySheetName(record.activity))
        .filter((sheetName) => !seen.has(sheetName))
    )
  ).sort((a, b) => a.localeCompare(b));

  return [...order, ...extras];
};

const styleBorder = {
  top: { style: 'thin', color: { rgb: '000000' } },
  bottom: { style: 'thin', color: { rgb: '000000' } },
  left: { style: 'thin', color: { rgb: '000000' } },
  right: { style: 'thin', color: { rgb: '000000' } },
};

const applySheetFormatting = (sheet: XLSX.WorkSheet) => {
  const range = XLSX.utils.decode_range(sheet['!ref'] ?? 'A1:G1');
  for (let row = range.s.r; row <= range.e.r; row += 1) {
    for (let col = range.s.c; col <= range.e.c; col += 1) {
      const cellAddress = XLSX.utils.encode_cell({ r: row, c: col });
      const cell = sheet[cellAddress];
      if (!cell) continue;
      cell.s = {
        ...(cell.s || {}),
        border: styleBorder,
      };
      if (row === 0) {
        cell.s = {
          ...(cell.s || {}),
          font: { bold: true, color: { rgb: '000000' } },
          fill: { fgColor: { rgb: 'D9EAF7' } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: styleBorder,
        };
      }
      if (cell.t === 'n' && (col >= 3 && col <= 5)) {
        cell.z = '0.00';
      }
      if (cell.t === 'n' && col === 6) {
        cell.z = '0.00';
      }
    }
  }

  sheet['!freeze'] = { ySplit: 1 };
  sheet['!cols'] = [
    { wch: 10 },
    { wch: 16 },
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
  ];
};

export function buildDprWorkbook(project: Project, records: DPRRecord[]): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const orderedSheets = buildSheetNameOrder(records);

  orderedSheets.forEach((sheetName) => {
    const sheetRecords = records.filter((record) => normalizeActivitySheetName(record.activity) === sheetName);
    if (sheetRecords.length === 0) return;

    const rows: Array<Array<string | number>> = [SHEET_HEADERS];

    sheetRecords.forEach((record, index) => {
      const { length, width, depth } = getMeasurementValues(project, record);
      rows.push([
        index + 1,
        record.floorName,
        record.unit,
        length,
        width,
        depth,
        '',
      ]);
    });

    const totalRowIndex = rows.length + 1;
    rows.push(['TOTAL', '', '', '', '', '', '']);

    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheetRecords.forEach((_, index) => {
      const rowNumber = index + 2;
      sheet['G' + rowNumber] = {
        t: 'n',
        f: buildQuantityFormula(rowNumber),
        z: '0.00',
      };
    });
    sheet['G' + totalRowIndex] = {
      t: 'n',
      f: `=SUM(G2:G${totalRowIndex - 1})`,
      z: '0.00',
    };

    sheet.name = sheetName;
    const lastRow = rows.length;
    const lastColumn = XLSX.utils.encode_col(SHEET_HEADERS.length - 1);
    sheet['!ref'] = `A1:${lastColumn}${lastRow}`;
    applySheetFormatting(sheet);
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName.slice(0, 31));
  });

  return workbook;
}

export function exportDprToCsv(
  project: Project,
  records: DPRRecord[],
  filenamePrefix = 'DPR_Records',
  reportDate = getTodayDateKey()
): void {
  const workbook = buildDprWorkbook(project, records);
  const filename = `${filenamePrefix}_${project.code}_${reportDate}.xlsx`;
  XLSX.writeFile(workbook, filename);
}
