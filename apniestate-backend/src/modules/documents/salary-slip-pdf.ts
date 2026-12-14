import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import type { UnifiedDocumentTemplateConfig } from "@/modules/documents/unified-document.service";

function hexToRgb(hex?: string): [number, number, number] {
  const clean = (hex || "#0F172A").replace("#", "");
  if (clean.length !== 6) return [15, 23, 42];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return [15, 23, 42];
  return [r, g, b];
}

async function resolveImageDataUrlForPdf(src?: string): Promise<{ dataUrl: string; format: "PNG" | "JPEG" } | null> {
  if (!src) return null;
  if (src.startsWith("data:image/")) {
    const isPng = src.toLowerCase().includes("image/png") || src.toLowerCase().includes("image/webp");
    return { dataUrl: src, format: isPng ? "PNG" : "JPEG" };
  }
  if (!src.startsWith("http://") && !src.startsWith("https://")) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(src, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    const arrayBuf = await res.arrayBuffer();
    const base64 = Buffer.from(arrayBuf).toString("base64");
    const format: "PNG" | "JPEG" = contentType.includes("png") ? "PNG" : "JPEG";
    return { dataUrl: `data:image/${format === "PNG" ? "png" : "jpeg"};base64,${base64}`, format };
  } catch {
    return null;
  }
}

export interface SalarySlipPdfInput {
  payload: {
    docNumber: string;
    issueDate: string;
    partyTitle?: string;
    partyName: string;
    partyDetails: string[];
    metaFields: { label: string; value: string }[];
    verifiedRows: string[][];
    totals: { label: string; value: string; emphasis?: boolean }[];
  };
  templateConfig: UnifiedDocumentTemplateConfig;
}

export async function generateSalarySlipPdfBuffer(input: SalarySlipPdfInput): Promise<Buffer> {
  const { payload, templateConfig: cfg } = input;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  const ink = hexToRgb(cfg.accentColor);
  let y = 14;

  const [logoImg, sigImg] = await Promise.all([
    resolveImageDataUrlForPdf(cfg.logoUrl),
    resolveImageDataUrlForPdf(cfg.signatoryImage),
  ]);

  const sections =
    Array.isArray(cfg.sectionOrder) && cfg.sectionOrder.length > 0
      ? cfg.sectionOrder
      : ["header", "meta", "table", "totals", "custom_blocks", "notes_terms", "signatory_footer"];

  for (const sec of sections) {
    if (sec === "header") {
      let leftX = margin;
      const startY = y;
      if (logoImg) {
        try {
          doc.addImage(logoImg.dataUrl, logoImg.format, margin, y, 22, 16, undefined, "FAST");
          leftX = margin + 26;
        } catch {}
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(13.5);
      doc.setTextColor(...ink);
      doc.text(cfg.companyName || "Organization", leftX, y + 4);

      let leftY = y + 8.5;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      if (cfg.companyAddress) {
        const lines = doc.splitTextToSize(cfg.companyAddress, 92);
        doc.text(lines, leftX, leftY);
        leftY += lines.length * 3.6;
      }
      const contactLine = [cfg.contactPhone, cfg.contactEmail, cfg.gstin ? `GSTIN: ${cfg.gstin}` : ""]
        .filter(Boolean)
        .join(" | ");
      if (contactLine) {
        doc.text(contactLine, leftX, leftY);
        leftY += 4;
      }

      doc.setFont("helvetica", "bold");
      doc.setFontSize(12);
      doc.setTextColor(...ink);
      doc.text(cfg.docHeading || "PAYSLIP / SALARY VOUCHER", pageWidth - margin, startY + 4, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(71, 85, 105);
      if (cfg.docSubheading) {
        doc.text(cfg.docSubheading, pageWidth - margin, startY + 9, { align: "right" });
      }
      doc.text(`Slip #: ${payload.docNumber}`, pageWidth - margin, startY + 13.5, { align: "right" });
      doc.text(`Date: ${payload.issueDate}`, pageWidth - margin, startY + 17.8, { align: "right" });

      y = Math.max(leftY + 2, startY + 21);
      doc.setDrawColor(203, 213, 225);
      doc.line(margin, y, pageWidth - margin, y);
      y += 5;
    } else if (sec === "meta") {
      const boxStart = y;
      const estimatedH = Math.max(20, Math.max(payload.partyDetails.length * 4.4 + 12, payload.metaFields.length * 4.6 + 8));
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(margin, boxStart, contentWidth, estimatedH, 1.5, 1.5, "FD");

      let ly = boxStart + 5;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text((payload.partyTitle || "EMPLOYEE DETAILS").toUpperCase(), margin + 4, ly);
      ly += 4.2;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      doc.text(payload.partyName, margin + 4, ly);
      ly += 4.5;

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.2);
      doc.setTextColor(71, 85, 105);
      payload.partyDetails.forEach((d) => {
        if (d) {
          doc.text(d, margin + 4, ly);
          ly += 4;
        }
      });

      let ry = boxStart + 5.5;
      payload.metaFields.forEach((m) => {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8);
        doc.setTextColor(100, 116, 139);
        doc.text(`${m.label}:`, pageWidth / 2 + 2, ry);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(15, 23, 42);
        doc.text(m.value, pageWidth - margin - 4, ry, { align: "right" });
        ry += 4.4;
      });

      y = boxStart + estimatedH + 5;
    } else if (sec === "table") {
      const cols = cfg.columns?.length ? cfg.columns : [
        { key: "component", label: "Earnings / Deductions", widthPct: 55, align: "left" as const },
        { key: "type", label: "Category", widthPct: 20, align: "center" as const },
        { key: "amount", label: "Amount (INR)", widthPct: 25, align: "right" as const },
      ];
      const colCount = cols.length;
      const pad = (r: string[]) => {
        const out = [...r];
        while (out.length < colCount) out.push("");
        return out.slice(0, colCount);
      };

      const body = [
        ...payload.verifiedRows.map((r) => pad(r)),
        ...(cfg.extraRows || []).map((r) => pad(r.cells || [])),
      ];

      autoTable(doc, {
        startY: y,
        margin: { left: margin, right: margin },
        head: [cols.map((c) => c.label)],
        body,
        theme: "grid",
        headStyles: { fillColor: ink, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 9 },
        bodyStyles: { fontSize: 8.8, textColor: [30, 41, 59] },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });

      y = ((doc as any).lastAutoTable?.finalY || y + 24) + 5;
    } else if (sec === "totals") {
      const boxW = 84;
      const boxX = pageWidth - margin - boxW;
      payload.totals.forEach((t) => {
        if (t.emphasis) {
          doc.setFillColor(...ink);
          doc.rect(boxX, y - 3.5, boxW, 7.5, "F");
          doc.setFont("helvetica", "bold");
          doc.setFontSize(9.5);
          doc.setTextColor(255, 255, 255);
          doc.text(t.label, boxX + 3, y + 1.2);
          doc.text(t.value, pageWidth - margin - 3, y + 1.2, { align: "right" });
          y += 8;
        } else {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8.8);
          doc.setTextColor(71, 85, 105);
          doc.text(t.label, boxX + 3, y);
          doc.setFont("helvetica", "bold");
          doc.setTextColor(15, 23, 42);
          doc.text(t.value, pageWidth - margin - 3, y, { align: "right" });
          doc.setDrawColor(226, 232, 240);
          doc.line(boxX, y + 1.8, pageWidth - margin, y + 1.8);
          y += 5.5;
        }
      });
      y += 4;
    } else if (sec === "custom_blocks" && cfg.customBlocks?.length) {
      for (const blk of cfg.customBlocks) {
        if (!blk.title && !blk.content) continue;
        const lines = blk.content ? doc.splitTextToSize(blk.content, contentWidth - 8) : [];
        const h = (blk.title ? 6 : 2) + lines.length * 4 + 4;
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(margin, y, contentWidth, h, 1.5, 1.5, "FD");
        let by = y + 4.5;
        if (blk.title) {
          doc.setFont("helvetica", "bold");
          doc.setFontSize(8.5);
          doc.setTextColor(...ink);
          doc.text(blk.title, margin + 4, by);
          by += 4.5;
        }
        if (lines.length) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          doc.setTextColor(51, 65, 85);
          doc.text(lines, margin + 4, by);
        }
        y += h + 4;
      }
    } else if (sec === "notes_terms" && (cfg.notesText || cfg.termsText)) {
      if (cfg.notesText) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(...ink);
        doc.text("Notes", margin, y);
        y += 4;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        const lines = doc.splitTextToSize(cfg.notesText, contentWidth);
        doc.text(lines, margin, y);
        y += lines.length * 3.8 + 4;
      }
      if (cfg.termsText) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.5);
        doc.setTextColor(...ink);
        doc.text("Terms & Declaration", margin, y);
        y += 4;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(8);
        doc.setTextColor(71, 85, 105);
        const lines = doc.splitTextToSize(cfg.termsText, contentWidth);
        doc.text(lines, margin, y);
        y += lines.length * 3.8 + 4;
      }
    } else if (sec === "signatory_footer") {
      y += 4;
      const sigX = pageWidth - margin - 52;
      if (sigImg) {
        try {
          doc.addImage(sigImg.dataUrl, sigImg.format, sigX + 6, y, 36, 12, undefined, "FAST");
        } catch {}
      }
      const lineY = y + 14;
      doc.setDrawColor(148, 163, 184);
      doc.line(sigX, lineY, pageWidth - margin, lineY);
      if (cfg.signatoryName) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.2);
        doc.setTextColor(15, 23, 42);
        doc.text(cfg.signatoryName, pageWidth - margin - 26, lineY + 4, { align: "center" });
      }
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(cfg.signatoryLabel || "Authorized Signatory", pageWidth - margin - 26, lineY + 8, { align: "center" });
    }
  }

  doc.setDrawColor(226, 232, 240);
  doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  if (cfg.footerText) doc.text(cfg.footerText, margin, pageHeight - 7);
  doc.text("Page 1 of 1", pageWidth - margin, pageHeight - 7, { align: "right" });

  return Buffer.from(doc.output("arraybuffer"));
}
