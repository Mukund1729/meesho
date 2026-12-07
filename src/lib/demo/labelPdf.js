import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';

export async function makeTextLabelPdf(specs) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  specs.forEach((spec, index) => drawLabel(pdf, font, bold, spec, index));
  return pdf.save();
}

function drawLabel(pdf, font, bold, spec, index) {
  const landscape = !!spec.landscape;
  const width = landscape ? 595.28 : 396;
  const height = landscape ? 396 : 612;
  const page = pdf.addPage([width, height]);
  if (spec.rotate) page.setRotation(degrees(spec.rotate));
  const draw = (text, x, y, size, face = font) => {
    page.drawText(String(text), { x, y, size, font: face });
  };

  let y = height - 42;
  draw('MEESHO', 28, y, 14, bold);
  y -= 22;
  draw('Shipping label', 28, y, 10);
  y -= 28;
  draw(`Order ${100000 + index}`, 28, y, 11);
  y -= 18;
  draw(`AWB ${159384750000 + index}`, 28, y, 11);
  y -= 28;

  if (spec.sku && spec.format !== 'none') {
    if (spec.format === 'next-line') {
      draw('SKU', 28, y, 12, bold);
      y -= 18;
      draw(spec.sku, 28, y, 12, bold);
    } else if (spec.format === 'sku-id') {
      draw(`SKU ID: ${spec.sku}`, 28, y, 12, bold);
    } else if (spec.format === 'sku-no') {
      draw(`SKU No. ${spec.sku}`, 28, y, 12, bold);
    } else {
      draw(`SKU: ${spec.sku}`, 28, y, 12, bold);
    }
    y -= 22;
    draw('Qty: 1', 28, y, 11);
  }

  y -= 36;
  draw('Ship To', 28, y, 11, bold);
  y -= 16;
  draw(spec.recipient || 'Asha Verma', 28, y, 11);
  y -= 16;
  draw('12 Residency Road', 28, y, 11);
  y -= 16;
  draw('Bengaluru 560025', 28, y, 11);
  y -= 16;
  draw('Phone 9845011122', 28, y, 11);
  y -= 28;
  draw('||||| |||| | ||| ||||', 28, y, 12);
}
