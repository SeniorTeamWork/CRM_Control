// Tashqi kutubxonasiz uslubli (rang, chegara, shrift, birlashtirilgan katak) .xlsx yasash.
// .xlsx — bu ichida XML fayllar bo'lgan ZIP arxiv. Bu yerda arxiv siqilmasdan (STORE) yoziladi.
//
// Foydalanish:
//   downloadStyledXlsx({ fileName, sheetName, columns: [12, 30], rows: [[{ v: "Matn", s: "title" }, ...]],
//     merges: ["A1:F1"], rowHeights: { 1: 30 } })
// Katak: { v: qiymat, s: uslub nomi } yoki null (bo'sh). Son qiymatlar son sifatida yoziladi.

// TextEncoder faqat fayl yasalganda olinadi: modul import qilinganda (masalan test muhitida) talab qilinmaydi.
let encoder = null;
const enc = { encode: (text) => (encoder ||= new TextEncoder()).encode(text) };

// ---------- ZIP (STORE) ----------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
const crc32 = (bytes) => {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  files.forEach(({ name, data }) => {
    const nameBytes = enc.encode(name);
    const bytes = typeof data === "string" ? enc.encode(data) : data;
    const crc = crc32(bytes);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 nomlar
    local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, bytes.length, true);
    local.setUint32(22, bytes.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, bytes);

    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, dosTime, true);
    entry.setUint16(14, dosDate, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, bytes.length, true);
    entry.setUint32(24, bytes.length, true);
    entry.setUint16(28, nameBytes.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), nameBytes);
    offset += 30 + nameBytes.length + bytes.length;
  });
  const centralSize = central.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

// ---------- Uslublar ----------
const ORANGE = "FFE8772E";
const DARK = "FF1E293B";
const ZEBRA = "FFFFF7ED";
const SOFT = "FFF6F8FC";
const MUTED = "FF64748B";

// fonts: 0 oddiy, 1 qalin, 2 sarlavha oq katta, 3 oq, 4 kulrang kichik, 5 qalin oq, 6 kulrang kursiv, 7 qalin to'q sariq
const FONTS = [
  '<font><sz val="11"/><color rgb="FF172033"/><name val="Calibri"/></font>',
  '<font><b/><sz val="11"/><color rgb="FF172033"/><name val="Calibri"/></font>',
  '<font><b/><sz val="18"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
  '<font><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
  `<font><sz val="10"/><color rgb="${MUTED}"/><name val="Calibri"/></font>`,
  '<font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
  `<font><i/><sz val="9"/><color rgb="${MUTED}"/><name val="Calibri"/></font>`,
  `<font><b/><sz val="12"/><color rgb="${ORANGE}"/><name val="Calibri"/></font>`,
];
const solid = (rgb) => `<fill><patternFill patternType="solid"><fgColor rgb="${rgb}"/><bgColor indexed="64"/></patternFill></fill>`;
// fills: 0 none, 1 gray125 (majburiy), 2 orange, 3 dark, 4 zebra, 5 soft
const FILLS = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>', solid(ORANGE), solid(DARK), solid(ZEBRA), solid(SOFT)];
// borders: 0 yo'q, 1 ingichka kulrang, 2 ustida qalin
const thin = '<left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom>';
// 3 — faqat pastki ingichka chiziq, 4 — pastki qalin chiziq (minimal jadval sarlavhasi)
const BORDERS = ['<border><left/><right/><top/><bottom/><diagonal/></border>', `<border>${thin}<diagonal/></border>`, `<border><left/><right/><top style="medium"><color rgb="${DARK}"/></top><bottom/><diagonal/></border>`, '<border><left/><right/><top/><bottom style="thin"><color rgb="FFE5E7EB"/></bottom><diagonal/></border>', `<border><left/><right/><top/><bottom style="medium"><color rgb="${DARK}"/></bottom><diagonal/></border>`];
const MONEY_FMT = 164;
const NUM_FMTS = `<numFmts count="1"><numFmt numFmtId="${MONEY_FMT}" formatCode="#,##0&quot; so'm&quot;"/></numFmts>`;

// [nom, font, fill, border, numFmt, gorizontal, vertikal, wrap]
const STYLE_DEFS = [
  ["default", 0, 0, 0, 0],
  ["title", 2, 2, 0, 0, "left", "center"],
  ["subtitle", 3, 2, 0, 0, "left", "center"],
  ["label", 4, 5, 1, 0, "left", "center"],
  ["value", 1, 0, 1, 0, "left", "center", true],
  ["head", 5, 3, 1, 0, "center", "center", true],
  ["cell", 0, 0, 1, 0, "left", "center", true],
  ["cellZebra", 0, 4, 1, 0, "left", "center", true],
  ["center", 0, 0, 1, 0, "center", "center"],
  ["centerZebra", 0, 4, 1, 0, "center", "center"],
  ["money", 0, 0, 1, MONEY_FMT, "right", "center"],
  ["moneyZebra", 0, 4, 1, MONEY_FMT, "right", "center"],
  ["moneyBold", 1, 0, 1, MONEY_FMT, "right", "center"],
  ["moneyBoldZebra", 1, 4, 1, MONEY_FMT, "right", "center"],
  ["totalLabel", 1, 0, 0, 0, "right", "center"],
  ["totalMoney", 1, 0, 0, MONEY_FMT, "right", "center"],
  ["grandLabel", 5, 2, 0, 0, "right", "center"],
  ["grandMoney", 5, 2, 0, MONEY_FMT, "right", "center"],
  ["footer", 6, 0, 2, 0, "left", "center"],
  ["section", 7, 0, 0, 0, "left", "center"],
  ["badge", 5, 2, 0, 0, "center", "center"],
  // Minimal (rangsiz) jadval
  ["mHead", 1, 0, 4, 0, "left", "center"],
  ["mHeadRight", 1, 0, 4, 0, "right", "center"],
  ["mCell", 0, 0, 3, 0, "left", "center"],
  ["mCenter", 0, 0, 3, 0, "center", "center"],
  ["mMoney", 0, 0, 3, MONEY_FMT, "right", "center"],
  ["mTotal", 1, 0, 0, 0, "left", "center"],
  ["mTotalRight", 1, 0, 0, 0, "right", "center"],
  ["mTotalMoney", 1, 0, 0, MONEY_FMT, "right", "center"],
  ["mNote", 4, 0, 0, 0, "left", "center"],
  // Valyutasiz sonlar (3 = #,##0, 4 = #,##0.00) — POS ro'yxati so'm yoki USD'da bo'lishi mumkin
  ["mNum", 0, 0, 3, 3, "right", "center"],
  ["mNum2", 0, 0, 3, 4, "right", "center"],
  ["mTotalNum", 1, 0, 0, 3, "right", "center"],
  ["mTotalNum2", 1, 0, 0, 4, "right", "center"],
  ["mTitle", 1, 0, 0, 0, "left", "center"],
];
const STYLE_INDEX = Object.fromEntries(STYLE_DEFS.map(([name], index) => [name, index]));

function stylesXml() {
  const xfs = STYLE_DEFS.map(([, font, fill, border, numFmt, h, v, wrap]) => {
    const align = h || v || wrap ? `<alignment${h ? ` horizontal="${h}"` : ""}${v ? ` vertical="${v}"` : ""}${wrap ? ' wrapText="1"' : ""}/>` : "";
    return `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1"${numFmt ? ' applyNumberFormat="1"' : ""}${align ? ' applyAlignment="1">' + align + "</xf>" : "/>"}`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${NUM_FMTS}<fonts count="${FONTS.length}">${FONTS.join("")}</fonts><fills count="${FILLS.length}">${FILLS.join("")}</fills><borders count="${BORDERS.length}">${BORDERS.join("")}</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${STYLE_DEFS.length}">${xfs}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
}

// ---------- Varaq ----------
// eslint-disable-next-line no-control-regex
const xmlEscape = (value) => String(value).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
const colName = (index) => { let name = ""; let n = index + 1; while (n > 0) { const r = (n - 1) % 26; name = String.fromCharCode(65 + r) + name; n = Math.floor((n - 1) / 26); } return name; };

function sheetXml({ columns = [], rows = [], merges = [], rowHeights = {} }) {
  const cols = columns.length ? `<cols>${columns.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join("")}</cols>` : "";
  const body = rows.map((row, r) => {
    const height = rowHeights[r + 1];
    const cells = (row || []).map((cell, c) => {
      if (!cell) return "";
      const ref = `${colName(c)}${r + 1}`;
      const s = STYLE_INDEX[cell.s] ?? 0;
      if (cell.v === undefined || cell.v === null || cell.v === "") return `<c r="${ref}" s="${s}"/>`;
      if (typeof cell.v === "number" && Number.isFinite(cell.v)) return `<c r="${ref}" s="${s}"><v>${cell.v}</v></c>`;
      return `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(cell.v)}</t></is></c>`;
    }).join("");
    return `<row r="${r + 1}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cells}</row>`;
  }).join("");
  const mergeXml = merges.length ? `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>` : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="18"/>${cols}<sheetData>${body}</sheetData>${mergeXml}<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup orientation="portrait" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}

export function buildStyledXlsx({ sheetName = "Varaq1", ...sheet }) {
  const safeSheet = xmlEscape(String(sheetName).replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Varaq1");
  return zip([
    { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>' },
    { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${safeSheet}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: "xl/styles.xml", data: stylesXml() },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml(sheet) },
  ]);
}

export function downloadStyledXlsx({ fileName = "hujjat.xlsx", ...options }) {
  const blob = buildStyledXlsx(options);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName.endsWith(".xlsx") ? fileName : `${fileName}.xlsx`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
