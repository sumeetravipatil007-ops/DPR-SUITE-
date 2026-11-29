import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { DPRRecord, Project } from '../types/project';

export interface PdfExportOptions {
  project: Project;
  records: DPRRecord[];
  reportTitle?: string;
  reportDate?: string;
  floorFilter?: string;
  activityFilter?: string;
}

export function generateDprPdf(options: PdfExportOptions): void {
  const {
    project,
    records,
    reportTitle = 'DAILY PROGRESS REPORT (DPR)',
    reportDate = new Date().toISOString().split('T')[0],
    floorFilter,
    activityFilter,
  } = options;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Top header banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 28, 'F');

  // Accent line
  doc.setFillColor(245, 158, 11); // amber-500
  doc.rect(0, 28, pageWidth, 2, 'F');

  // Company / App title
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.text('DPR CONSTRUCTION CAD SUITE', 14, 12);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text('CAD-BASED AUTOMATED DAILY PROGRESS REPORTING & QUANTITY TAKEOFF', 14, 18);

  // Report Date on top right
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.text(reportTitle, pageWidth - 14, 12, { align: 'right' });

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(245, 158, 11);
  doc.text(`REPORT DATE: ${reportDate}  |  DOC REF: ${project.code}`, pageWidth - 14, 18, { align: 'right' });

  // Project Info Card
  doc.setFillColor(248, 250, 252); // slate-50
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.roundedRect(14, 34, pageWidth - 28, 24, 2, 2, 'FD');

  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105); // slate-600

  // Row 1
  doc.setFont('helvetica', 'bold');
  doc.text('Project:', 18, 41);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(project.name, 35, 41);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('Location:', 110, 41);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(project.location, 128, 41);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('Client:', 210, 41);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(project.client, 225, 41);

  // Row 2
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('Contractor:', 18, 51);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(project.contractor, 38, 51);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('Site Engineer:', 110, 51);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(project.siteEngineer, 134, 51);

  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'bold');
  doc.text('Scope Filter:', 210, 51);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(15, 23, 42);
  doc.text(`${floorFilter || 'All Floors'} | ${activityFilter || 'All Activities'}`, 233, 51);

  // Table Data
  const tableData = records.map((rec, index) => [
    index + 1,
    rec.date,
    rec.floorName,
    rec.elementId,
    rec.elementName,
    rec.activity,
    rec.quantity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    rec.unit,
    rec.calculatedFromCad ? 'CAD Derived' : 'Site Manual',
    rec.subcontractorName || '-',
    rec.remarks || '-',
    rec.status,
  ]);

  autoTable(doc, {
    startY: 62,
    head: [[
      'Sl.',
      'Date',
      'Floor Level',
      'Element ID',
      'Element Description',
      'Construction Activity',
      'Quantity',
      'Unit',
      'Source',
      'Subcontractor',
      'Engineer Remarks',
      'Status',
    ]],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: 'bold',
      halign: 'left',
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { cellWidth: 10, halign: 'center' },
      1: { cellWidth: 20 },
      2: { cellWidth: 32 },
      3: { cellWidth: 22, fontStyle: 'bold' },
      4: { cellWidth: 42 },
      5: { cellWidth: 32 },
      6: { cellWidth: 18, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 12, halign: 'center' },
      8: { cellWidth: 20, halign: 'center' },
      9: { cellWidth: 28 },
      10: { cellWidth: 'auto' },
      11: { cellWidth: 20, halign: 'center' },
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 14, right: 14, bottom: 35 },
  });

  // Calculate totals by activity
  const activityTotals: Record<string, { qty: number; unit: string }> = {};
  records.forEach((r) => {
    if (!activityTotals[r.activity]) {
      activityTotals[r.activity] = { qty: 0, unit: r.unit };
    }
    activityTotals[r.activity].qty += r.quantity;
  });

  // Check current page position
  const finalY = (doc as any).lastAutoTable.finalY || 140;
  let signatureY = finalY + 12;

  // Add new page if signatures would clip
  if (signatureY + 25 > pageHeight) {
    doc.addPage();
    signatureY = 25;
  }

  // Summary box of quantities
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);
  doc.text('PROGRESS QUANTITY SUMMARY:', 14, signatureY);

  const summaryStrings = Object.entries(activityTotals).map(
    ([act, val]) => `${act}: ${val.qty.toFixed(2)} ${val.unit}`
  );

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105);
  doc.text(summaryStrings.join('   |   ') || 'No activities logged.', 14, signatureY + 5);

  // Signatures
  const signBlockY = signatureY + 16;
  doc.setDrawColor(203, 213, 225);
  doc.line(14, signBlockY, 74, signBlockY);
  doc.line(pageWidth - 74, signBlockY, pageWidth - 14, signBlockY);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Prepared By: Site Engineer', 14, signBlockY + 4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(project.siteEngineer, 14, signBlockY + 8);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Reviewed & Approved By: Project Manager', pageWidth - 74, signBlockY + 4);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(100, 116, 139);
  doc.text(project.projectManager, pageWidth - 74, signBlockY + 8);

  // Footer on all pages
  const pageCount = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `DPR Construction CAD Suite · ISO 9001:2015 Compliant Progress Records · Generated on ${new Date().toLocaleString()}`,
      14,
      pageHeight - 6
    );
    doc.text(`Page ${i} of ${pageCount}`, pageWidth - 14, pageHeight - 6, { align: 'right' });
  }

  // Save the PDF
  const filename = `DPR_Report_${project.code}_${reportDate}.pdf`;
  doc.save(filename);
}
