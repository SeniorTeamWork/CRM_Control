// A4 hujjatni printer oynasisiz, to'g'ridan-to'g'ri .pdf fayl qilib yuklaydi.
// Dizayn a4Document.js bilan bir xil: o'sha HTML sahifalarga bo'linib, PDF ichiga joylanadi (o'zbekcha, kirill va ruscha harflar buzilmaydi).
// Kutubxonalar faqat tugma bosilganda yuklanadi, saytning ochilishini sekinlashtirmaydi.
import { a4SafeFileName, buildA4Html, printA4Html } from "./a4Document";

const PAGE_WIDTH = 710; // 188 mm (A4 minus chetlari), 96 dpi
const PAGE_HEIGHT = 1024; // 271 mm
const MM_PER_PX = 188 / PAGE_WIDTH;

// Sahifa jadval qatori yoki summa bloki o'rtasidan kesilmasin: breaks — xavfsiz kesish nuqtalari (px).
const lastBreak = (points, from, limit) => points.filter((point) => point > from && point <= limit).pop() || limit;
export function pdfPageSlices(totalHeight, breaks, pageHeight = PAGE_HEIGHT) {
  const points = [...new Set(breaks.map((value) => Math.ceil(value)))].sort((a, b) => a - b);
  const slices = [];
  let start = 0;
  while (start < totalHeight) {
    if (totalHeight - start <= pageHeight) { slices.push([start, totalHeight - start]); break; }
    const cut = lastBreak(points, start, start + pageHeight);
    slices.push([start, cut - start]);
    start = cut;
  }
  return slices;
}

const waitForImages = (doc) => Promise.all([...doc.images].filter((image) => !image.complete).map((image) => new Promise((resolve) => {
  image.addEventListener("load", resolve, { once: true });
  image.addEventListener("error", resolve, { once: true });
  window.setTimeout(resolve, 2000);
})));

async function renderPdf(html, fileName) {
  const [{ jsPDF }, { default: html2canvas }] = await Promise.all([import("jspdf"), import("html2canvas")]);
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${PAGE_WIDTH}px;height:${PAGE_HEIGHT}px;border:0;`;
  document.body.appendChild(frame);
  // html2canvas shrift chizig'ini asosiy sahifadagi 1px rasm bilan o'lchaydi; saytning "img { display: block }" uslubi bu o'lchovni buzib, matnni pastga suradi.
  const measureStyle = document.createElement("style");
  measureStyle.textContent = 'body > div > img[src^="data:image/gif;base64,R0lGOD"] { display: inline !important; }';
  document.head.appendChild(measureStyle);
  try {
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    await waitForImages(doc);
    const { body } = doc;
    body.style.width = `${PAGE_WIDTH}px`;
    const height = Math.ceil(body.scrollHeight) + 8;
    const breaks = [...doc.querySelectorAll("tr, .top, .info, .bottom, .note, .sign, .thanks")].map((element) => element.getBoundingClientRect().bottom);
    const slices = pdfPageSlices(height, breaks);
    const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
    for (let index = 0; index < slices.length; index += 1) {
      const [y, sliceHeight] = slices[index];
      // eslint-disable-next-line no-await-in-loop
      const canvas = await html2canvas(body, { scale: 2, y, height: sliceHeight, width: PAGE_WIDTH, windowWidth: PAGE_WIDTH, windowHeight: height, backgroundColor: "#ffffff", logging: false });
      if (index) pdf.addPage();
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.92), "JPEG", 11, 12, 188, sliceHeight * MM_PER_PX);
      if (slices.length > 1) { pdf.setFontSize(8); pdf.setTextColor(120); pdf.text(`${index + 1} / ${slices.length}`, 199, 291, { align: "right" }); }
    }
    pdf.save(`${fileName}.pdf`);
  } finally {
    measureStyle.remove();
    frame.remove();
  }
}

// PDF tayyorlab bo'lmasa (masalan, juda eski brauzer), hujjat yo'qolmasin: printer oynasi ochiladi, u yerda "PDF sifatida saqlash" bor.
export async function downloadA4Pdf(spec) {
  const html = buildA4Html(spec);
  try {
    await renderPdf(html, a4SafeFileName(spec.fileName || `${spec.title || "Hujjat"}-${spec.number || ""}`));
    return true;
  } catch (error) {
    console.error("PDF tayyorlanmadi:", error);
    printA4Html(html);
    return false;
  }
}
