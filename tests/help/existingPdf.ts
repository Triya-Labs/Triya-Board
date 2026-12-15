import { jsPDF } from "jspdf";

/**
 * A PDF to insert in the help page's pictures (IN-1): two pages of an "existing layout" made
 * for this repository, with a border, a title block and a simple plant room plan.
 */

const MM = 72 / 25.4;

function sheet(doc: jsPDF, width: number, height: number, title: string, page: number): void {
  doc.setDrawColor(40, 40, 40);
  doc.setLineWidth(1.2);
  doc.rect(10 * MM, 10 * MM, width - 20 * MM, height - 20 * MM);
  // Title block, bottom right.
  const blockW = 120 * MM;
  const blockH = 28 * MM;
  const bx = width - 10 * MM - blockW;
  const by = height - 10 * MM - blockH;
  doc.rect(bx, by, blockW, blockH);
  doc.line(bx, by + 12 * MM, bx + blockW, by + 12 * MM);
  doc.setFontSize(14);
  doc.setTextColor(30, 30, 30);
  doc.text(title, bx + 4 * MM, by + 8 * MM);
  doc.setFontSize(9);
  doc.text(`EX-10${page}   Rev 3   Existing arrangement, for reference`, bx + 4 * MM, by + 20 * MM);
}

function plan(doc: jsPDF, x: number, y: number, scale: number): void {
  const s = (value: number) => value * MM * scale;
  doc.setLineWidth(2.4);
  doc.setDrawColor(30, 30, 30);
  // Walls.
  doc.rect(x, y, s(220), s(140));
  doc.line(x + s(130), y, x + s(130), y + s(90));
  // Plinths and equipment.
  doc.setLineWidth(0.8);
  doc.setFillColor(225, 232, 240);
  doc.rect(x + s(20), y + s(20), s(60), s(35), "FD");
  doc.rect(x + s(20), y + s(80), s(60), s(35), "FD");
  doc.circle(x + s(170), y + s(45), s(18), "FD");
  doc.setFontSize(10 * scale);
  doc.text("Boiler 1", x + s(30), y + s(40));
  doc.text("Boiler 2", x + s(30), y + s(100));
  doc.text("Tank", x + s(162), y + s(47));
  // A pipe run with valves.
  doc.setLineWidth(1.6);
  doc.setDrawColor(40, 80, 160);
  doc.line(x + s(80), y + s(37), x + s(150), y + s(37));
  doc.line(x + s(80), y + s(97), x + s(120), y + s(97));
  doc.line(x + s(120), y + s(97), x + s(120), y + s(37));
  doc.setFontSize(7 * scale);
  doc.setTextColor(40, 80, 160);
  doc.text("LTHW flow 80 °C", x + s(85), y + s(33));
  doc.setTextColor(30, 30, 30);
}

export function existingLayoutPdf(): Buffer {
  const a3 = { width: 420 * MM, height: 297 * MM };
  const doc = new jsPDF({ unit: "pt", format: [a3.width, a3.height], orientation: "landscape" });
  sheet(doc, a3.width, a3.height, "Plant room, existing layout", 1);
  plan(doc, 40 * MM, 40 * MM, 1.4);
  doc.addPage([a3.width, a3.height], "landscape");
  sheet(doc, a3.width, a3.height, "Plant room, existing sections", 2);
  plan(doc, 60 * MM, 50 * MM, 1.1);
  return Buffer.from(doc.output("arraybuffer"));
}
