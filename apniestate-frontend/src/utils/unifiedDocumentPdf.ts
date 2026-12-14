import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type {
  UnifiedDocType,
  UnifiedDocumentPayload,
  UnifiedDocumentTemplateConfig,
  UnifiedSectionId,
} from '@/api/documents';

function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#0F172A').replace('#', '');
  if (clean.length !== 6) return [15, 23, 42];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return [15, 23, 42];
  return [r, g, b];
}

async function fetchImageAsDataUrl(src?: string): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG' } | null> {
  if (!src) return null;
  if (src.startsWith('data:image/')) {
    const isPng = src.toLowerCase().includes('image/png') || src.toLowerCase().includes('image/webp');
    return { dataUrl: src, format: isPng ? 'PNG' : 'JPEG' };
  }
  try {
    const res = await fetch(src);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.readAsDataURL(blob);
    });
    if (!dataUrl) return null;
    const isPng = blob.type.includes('png');
    return { dataUrl, format: isPng ? 'PNG' : 'JPEG' };
  } catch {
    return null;
  }
}

export async function generateUnifiedDocumentPdf(
  docType: UnifiedDocType,
  payload: UnifiedDocumentPayload,
  config: UnifiedDocumentTemplateConfig,
  options?: { download?: boolean; filename?: string; openPrint?: boolean }
): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const ink = hexToRgb(config.accentColor);
  const baseFontSize = config.fontSize === 'sm' ? 8.5 : config.fontSize === 'lg' ? 10.5 : 9.5;
  let y = 14;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - 20) {
      doc.addPage();
      y = 16;
    }
  };

  const [logoImg, sigImg] = await Promise.all([
    fetchImageAsDataUrl(config.logoUrl),
    fetchImageAsDataUrl(config.signatoryImage),
  ]);

  const sectionOrder: UnifiedSectionId[] =
    Array.isArray(config.sectionOrder) && config.sectionOrder.length > 0
      ? config.sectionOrder
      : ['header', 'meta', 'table', 'totals', 'custom_blocks', 'notes_terms', 'signatory_footer'];

  for (const section of sectionOrder) {
    if (section === 'header') {
      ensureSpace(34);
      const startY = y;

      if (config.headerAlign === 'center') {
        if (logoImg) {
          try {
            doc.addImage(logoImg.dataUrl, logoImg.format, pageWidth / 2 - 12, y, 24, 14, undefined, 'FAST');
            y += 16;
          } catch {}
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(14);
        doc.setTextColor(...ink);
        doc.text(config.companyName || 'Company Name', pageWidth / 2, y + 4, { align: 'center' });
        y += 6;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        const contactParts = [config.companyAddress, config.contactPhone, config.contactEmail, config.gstin ? `GSTIN: ${config.gstin}` : '']
          .filter(Boolean);
        if (contactParts.length > 0) {
          const wrapped = doc.splitTextToSize(contactParts.join(' · '), contentWidth);
          doc.text(wrapped, pageWidth / 2, y + 2, { align: 'center' });
          y += wrapped.length * 3.8 + 2;
        }
        doc.setDrawColor(...ink);
        doc.setLineWidth(0.5);
        doc.line(margin, y + 1, pageWidth - margin, y + 1);
        y += 5;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12);
        doc.setTextColor(...ink);
        doc.text(config.docHeading || 'DOCUMENT', pageWidth / 2, y + 3, { align: 'center' });
        y += 5;
        if (config.docSubheading) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(100, 116, 139);
          doc.text(config.docSubheading, pageWidth / 2, y + 2, { align: 'center' });
          y += 5;
        }
      } else {
        let leftX = margin;
        if (logoImg) {
          try {
            doc.addImage(logoImg.dataUrl, logoImg.format, margin, y, 22, 16, undefined, 'FAST');
            leftX = margin + 26;
          } catch {}
        }
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(13.5);
        doc.setTextColor(...ink);
        doc.text(config.companyName || 'Company Name', leftX, y + 4);

        let leftY = y + 8.5;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        if (config.tagline) {
          doc.text(config.tagline, leftX, leftY);
          leftY += 3.8;
        }
        const addrLines = config.companyAddress ? doc.splitTextToSize(config.companyAddress, 90) : [];
        if (addrLines.length) {
          doc.text(addrLines, leftX, leftY);
          leftY += addrLines.length * 3.6;
        }
        const contactLine = [config.contactPhone, config.contactEmail, config.gstin ? `GSTIN: ${config.gstin}` : '']
          .filter(Boolean)
          .join(' | ');
        if (contactLine) {
          doc.text(contactLine, leftX, leftY);
          leftY += 4;
        }

        // Right-aligned Document Heading & Number
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(12.5);
        doc.setTextColor(...ink);
        doc.text(config.docHeading || 'DOCUMENT', pageWidth - margin, startY + 4, { align: 'right' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(71, 85, 105);
        if (config.docSubheading) {
          doc.text(config.docSubheading, pageWidth - margin, startY + 9, { align: 'right' });
        }
        doc.text(`Ref #: ${payload.docNumber || '—'}`, pageWidth - margin, startY + 13.5, { align: 'right' });
        doc.text(`Date: ${payload.issueDate || '—'}`, pageWidth - margin, startY + 17.8, { align: 'right' });

        y = Math.max(leftY + 2, startY + 21);
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.35);
        doc.line(margin, y, pageWidth - margin, y);
        y += 5;
      }
    } else if (section === 'meta') {
      ensureSpace(22);
      const hasParty = Boolean(payload.partyName || (payload.partyDetails && payload.partyDetails.length > 0));
      const fields = payload.metaFields || [];

      if (hasParty || fields.length > 0) {
        const boxStart = y;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);

        const colHalf = contentWidth / 2 - 4;
        let leftY = boxStart + 5;
        let rightY = boxStart + 5;

        const measureLinesLeft: string[] = [];
        if (payload.partyTitle) measureLinesLeft.push(payload.partyTitle.toUpperCase());
        if (payload.partyName) measureLinesLeft.push(payload.partyName);
        (payload.partyDetails || []).forEach((d) => {
          if (d) measureLinesLeft.push(d);
        });

        const estimatedH = Math.max(
          16,
          Math.max(measureLinesLeft.length * 4.2 + 6, fields.length * 4.5 + 6)
        );
        doc.roundedRect(margin, boxStart, contentWidth, estimatedH, 1.5, 1.5, 'FD');

        if (payload.partyTitle) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(7.5);
          doc.setTextColor(100, 116, 139);
          doc.text(payload.partyTitle.toUpperCase(), margin + 4, leftY);
          leftY += 4.2;
        }
        if (payload.partyName) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(baseFontSize + 0.5);
          doc.setTextColor(15, 23, 42);
          doc.text(payload.partyName, margin + 4, leftY);
          leftY += 4.5;
        }
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(71, 85, 105);
        (payload.partyDetails || []).forEach((line) => {
          if (!line) return;
          const wrapped = doc.splitTextToSize(line, colHalf);
          doc.text(wrapped, margin + 4, leftY);
          leftY += wrapped.length * 3.8;
        });

        // Right metadata fields
        fields.forEach((f) => {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8);
          doc.setTextColor(100, 116, 139);
          doc.text(`${f.label}:`, pageWidth / 2 + 2, rightY);
          doc.setFont('helvetica', 'normal');
          doc.setTextColor(15, 23, 42);
          doc.text(String(f.value || '—'), pageWidth - margin - 4, rightY, { align: 'right' });
          rightY += 4.4;
        });

        y = boxStart + estimatedH + 5;
      }
    } else if (section === 'table') {
      ensureSpace(25);
      const cols = config.columns || [];
      const colCount = Math.max(1, cols.length);
      const padRow = (cells: string[]) => {
        const out = [...cells];
        while (out.length < colCount) out.push('');
        return out.slice(0, colCount);
      };

      const bodyRows = [
        ...(payload.verifiedRows || []).map((r) => padRow(r)),
        ...(config.extraRows || []).map((r) => padRow(r.cells || [])),
      ];

      const columnStyles: Record<number, any> = {};
      const sumWidth = cols.reduce((s, c) => s + (c.widthPct || 25), 0) || 100;
      cols.forEach((c, idx) => {
        columnStyles[idx] = {
          cellWidth: (contentWidth * (c.widthPct || 25)) / sumWidth,
          halign: c.align || 'left',
        };
      });

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [cols.map((c) => c.label)],
        body: bodyRows.length > 0 ? bodyRows : [padRow(['No line items'])],
        theme: 'grid',
        headStyles: {
          fillColor: ink,
          textColor: [255, 255, 255],
          fontStyle: 'bold',
          fontSize: baseFontSize - 0.5,
          cellPadding: 2.8,
        },
        bodyStyles: {
          fontSize: baseFontSize - 0.5,
          textColor: [30, 41, 59],
          cellPadding: 2.6,
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
        },
        alternateRowStyles: {
          fillColor: [248, 250, 252],
        },
        columnStyles,
      });

      y = ((doc as any).lastAutoTable?.finalY || y + 20) + 5;
    } else if (section === 'totals') {
      if (payload.totals && payload.totals.length > 0) {
        ensureSpace(payload.totals.length * 6 + 10);
        const boxW = 82;
        const boxX = pageWidth - margin - boxW;
        payload.totals.forEach((line) => {
          if (line.emphasis) {
            doc.setFillColor(...ink);
            doc.rect(boxX, y - 3.5, boxW, 7, 'F');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(baseFontSize);
            doc.setTextColor(255, 255, 255);
            doc.text(line.label, boxX + 3, y + 1);
            doc.text(line.value, pageWidth - margin - 3, y + 1, { align: 'right' });
            y += 7;
          } else {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(baseFontSize - 0.5);
            doc.setTextColor(71, 85, 105);
            doc.text(line.label, boxX + 3, y);
            doc.setFont('helvetica', 'bold');
            doc.setTextColor(15, 23, 42);
            doc.text(line.value, pageWidth - margin - 3, y, { align: 'right' });
            doc.setDrawColor(226, 232, 240);
            doc.line(boxX, y + 1.8, pageWidth - margin, y + 1.8);
            y += 5.5;
          }
        });
        y += 3;
      }
    } else if (section === 'custom_blocks') {
      if (config.customBlocks && config.customBlocks.length > 0) {
        for (const blk of config.customBlocks) {
          if (!blk.title && !blk.content) continue;
          const lines = blk.content ? doc.splitTextToSize(blk.content, contentWidth - 8) : [];
          const h = (blk.title ? 6 : 2) + lines.length * 4 + 5;
          ensureSpace(h + 4);
          doc.setFillColor(248, 250, 252);
          doc.setDrawColor(203, 213, 225);
          doc.roundedRect(margin, y, contentWidth, h, 1.5, 1.5, 'FD');
          let by = y + 4.5;
          const align = blk.align || 'left';
          const textX = align === 'center' ? pageWidth / 2 : align === 'right' ? pageWidth - margin - 4 : margin + 4;
          if (blk.title) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(...ink);
            doc.text(blk.title, textX, by, { align });
            by += 4.5;
          }
          if (lines.length > 0) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.2);
            doc.setTextColor(51, 65, 85);
            doc.text(lines, textX, by, { align });
          }
          y += h + 4;
        }
      }
    } else if (section === 'notes_terms') {
      if (config.notesText || config.termsText) {
        ensureSpace(20);
        if (config.notesText) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(...ink);
          doc.text('Notes', margin, y);
          y += 4;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(71, 85, 105);
          const nLines = doc.splitTextToSize(config.notesText, contentWidth);
          doc.text(nLines, margin, y);
          y += nLines.length * 3.8 + 4;
        }
        if (config.termsText) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(...ink);
          doc.text('Terms & Declaration', margin, y);
          y += 4;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(8);
          doc.setTextColor(71, 85, 105);
          const tLines = doc.splitTextToSize(config.termsText, contentWidth);
          doc.text(tLines, margin, y);
          y += tLines.length * 3.8 + 4;
        }
      }
    } else if (section === 'signatory_footer') {
      ensureSpace(26);
      y += 3;
      const sigX = pageWidth - margin - 52;
      if (sigImg) {
        try {
          doc.addImage(sigImg.dataUrl, sigImg.format, sigX + 6, y, 36, 12, undefined, 'FAST');
        } catch {}
      }
      const lineY = y + 14;
      doc.setDrawColor(148, 163, 184);
      doc.line(sigX, lineY, pageWidth - margin, lineY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(15, 23, 42);
      if (config.signatoryName) {
        doc.text(config.signatoryName, pageWidth - margin - 26, lineY + 4, { align: 'center' });
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(config.signatoryLabel || 'Authorized Signatory', pageWidth - margin - 26, lineY + 8, { align: 'center' });
      y = lineY + 12;
    }
  }

  // Add consistent page footer & pagination across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    if (config.footerText) {
      doc.text(config.footerText, margin, pageHeight - 7);
    }
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }

  if (options?.openPrint) {
    doc.autoPrint();
    const url = doc.output('bloburl');
    window.open(url, '_blank');
  } else if (options?.download !== false) {
    const safeName = (options?.filename || `${docType}_${payload.docNumber || 'document'}`)
      .replace(/[^a-zA-Z0-9_-]+/g, '_');
    doc.save(`${safeName}.pdf`);
  }

  return doc;
}
