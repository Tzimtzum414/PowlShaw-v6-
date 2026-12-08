import { PDFDocument } from "pdf-lib";

// Landscape A4 in PostScript points (`297mm × 210mm`)
const A4_LANDSCAPE_W = 841.89;
const A4_LANDSCAPE_H = 595.28;
const HALF_A4_W = A4_LANDSCAPE_W / 2;

/**
 * Pure client-side A4 Landscape Double-Sided Saddle-Stitch Imposition (`09 §3 R2`):
 * Pads source page count to multiple of 4 (`P`), then imposes each sheet `s = 0..P/4-1`:
 * - Front side: `[P - 2s, 2s + 1]` (1-indexed)
 * - Back side:  `[2s + 2, P - 2s - 1]` (1-indexed)
 */
export async function imposeSaddleStitchA4Pdf(sourceBytes: Uint8Array): Promise<Uint8Array> {
  const srcDoc = await PDFDocument.load(sourceBytes);
  const srcCount = srcDoc.getPageCount();
  if (srcCount === 0) {
    throw new Error("empty_pdf");
  }

  const paddedTotal = Math.ceil(srcCount / 4) * 4;
  const outDoc = await PDFDocument.create();

  const drawSlot = async (
    targetPage: ReturnType<PDFDocument["addPage"]>,
    oneBasedPageNumber: number,
    slotX: number,
  ) => {
    if (oneBasedPageNumber < 1 || oneBasedPageNumber > srcCount) return;
    const [embedded] = await outDoc.embedPdf(srcDoc, [oneBasedPageNumber - 1]);
    if (!embedded) return;
    const scale = Math.min(HALF_A4_W / embedded.width, A4_LANDSCAPE_H / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    const offsetX = slotX + (HALF_A4_W - drawW) / 2;
    const offsetY = (A4_LANDSCAPE_H - drawH) / 2;
    targetPage.drawPage(embedded, {
      x: offsetX,
      y: offsetY,
      width: drawW,
      height: drawH,
    });
  };

  const sheetCount = paddedTotal / 4;
  for (let s = 0; s < sheetCount; s += 1) {
    // Front side: [P - 2s, 2s + 1]
    const front = outDoc.addPage([A4_LANDSCAPE_W, A4_LANDSCAPE_H]);
    await drawSlot(front, paddedTotal - 2 * s, 0);
    await drawSlot(front, 2 * s + 1, HALF_A4_W);

    // Back side: [2s + 2, P - 2s - 1]
    const back = outDoc.addPage([A4_LANDSCAPE_W, A4_LANDSCAPE_H]);
    await drawSlot(back, 2 * s + 2, 0);
    await drawSlot(back, paddedTotal - 2 * s - 1, HALF_A4_W);
  }

  return outDoc.save();
}
