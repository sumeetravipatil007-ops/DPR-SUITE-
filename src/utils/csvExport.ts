import { DPRRecord, Project } from '../types/project';

export function exportDprToCsv(project: Project, records: DPRRecord[], filenamePrefix = 'DPR_Records'): void {
  const headers = [
    'Sl. No.',
    'Date',
    'Project Code',
    'Project Name',
    'Floor Level',
    'Element ID',
    'Element Name',
    'Construction Activity',
    'Quantity',
    'Unit',
    'Derivation Method',
    'Remarks',
    'Status',
    'Engineer',
  ];

  const escapeField = (val: any) => {
    if (val === null || val === undefined) return '""';
    const str = String(val).replace(/"/g, '""');
    return `"${str}"`;
  };

  const rows = records.map((rec, idx) => [
    idx + 1,
    rec.date,
    project.code,
    project.name,
    rec.floorName,
    rec.elementId,
    rec.elementName,
    rec.activity,
    rec.quantity,
    rec.unit,
    rec.calculatedFromCad ? 'CAD Extraction' : 'Manual Site Input',
    rec.remarks || '',
    rec.status,
    rec.engineerName || project.siteEngineer,
  ]);

  const csvContent = [
    headers.map(escapeField).join(','),
    ...rows.map(row => row.map(escapeField).join(',')),
  ].join('\r\n');

  // Add UTF-8 BOM for Microsoft Excel proper character handling
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filenamePrefix}_${project.code}_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
