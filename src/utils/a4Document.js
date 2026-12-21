// Saytdagi barcha hujjatlar (chek, PDF, Excel) uchun yagona A4 dizayn.
// Boshida do'kon logotipi va nomi, keyin ma'lumotlar, Excel ko'rinishidagi to'r jadval, jami summalar va imzolar.
//  - printA4Document(spec): yashirin iframe orqali darhol printerga yuboradi (PDF uchun printerda "Save as PDF").
//  - downloadA4Excel(spec): xuddi shu tuzilishdagi .xlsx faylni yuklaydi.
import brandMark from "../assets/brand/osonsavdo-belgi.svg";
import { formatCurrency } from "../data/currency";
import { getTenantCompanyName } from "../data/tenantBrand";
import { downloadStyledXlsx } from "./styledXlsx";

const escapeHtml = (value) => String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
export const a4DateText = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime())
    ? date.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
    : "—";
};
export const a4SafeFileName = (value) => String(value || "hujjat").replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "hujjat";

const cellText = (value, column, money) => {
  if (value === null || value === undefined || value === "") return "";
  if (column?.type === "money") return money(Number(value) || 0);
  if (column?.type === "num") return Number(value || 0).toLocaleString("uz-UZ");
  return String(value);
};

/*
  spec = {
    title, subtitle, number, date, status,
    info: [[label, value], ...],
    columns: [{ label, type: "text" | "num" | "money", align, width, excelWidth }],
    rows: [[cell, ...], ...],                 // xom qiymatlar (pul — asosiy so'mda)
    footer: [cell, ...],                      // jadval ostidagi jami qatori (ixtiyoriy)
    summary: [{ label, value, type: "money" | "text", tone: "grand" | "debt" }],
    money: (value) => string,                 // HTML uchun pul formati (standart: formatCurrency)
    excelMoney: (value) => number,            // Excel uchun pul qiymati (standart: o'zi)
    excelDecimals: false,                     // USD kabi kasrli valyuta
    currencyLabel: "so'm",
    signatures: ["Topshirdi", "Qabul qildi"],
    note, fileName, sheetName, companyName
  }
*/
export function buildA4Html(spec) {
  const companyName = spec.companyName || getTenantCompanyName();
  const money = spec.money || formatCurrency;
  const logo = new URL(brandMark, window.location.href).href;
  const columns = spec.columns || [];
  const align = (column) => column.align || (column.type === "money" || column.type === "num" ? (column.type === "num" ? "c" : "r") : "l");
  const head = columns.map((column) => `<th${column.width ? ` style="width:${column.width}"` : ""}>${escapeHtml(column.label)}</th>`).join("");
  const body = (spec.rows || []).map((row) => `<tr>${columns.map((column, index) => `<td class="${align(column)}">${escapeHtml(cellText(row[index], column, money))}</td>`).join("")}</tr>`).join("")
    || `<tr><td class="c" colspan="${columns.length}">Ma'lumot yo'q</td></tr>`;
  const foot = spec.footer ? `<tfoot><tr>${columns.map((column, index) => `<td class="${align(column)}">${escapeHtml(cellText(spec.footer[index], column, money))}</td>`).join("")}</tr></tfoot>` : "";
  const info = (spec.info || []).filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([label, value]) => `<div><span>${escapeHtml(label)}:</span> <strong>${escapeHtml(value)}</strong></div>`).join("");
  const summary = (spec.summary || []).filter(Boolean)
    .map((item) => `<div class="pay-row ${item.tone || ""}"><span>${escapeHtml(item.label)}</span><strong>${escapeHtml(item.type === "text" ? item.value : money(Number(item.value) || 0))}</strong></div>`).join("");
  const signatures = (spec.signatures === undefined ? ["Topshirdi (imzo)", "Qabul qildi (imzo)"] : spec.signatures || [])
    .map((label) => `<div>${escapeHtml(label)}</div>`).join("");

  return `<!DOCTYPE html><html lang="uz"><head><meta charset="utf-8"><title>${escapeHtml(spec.title || "Hujjat")} ${escapeHtml(spec.number || "")}</title>
<style>
  @page { size: A4 portrait; margin: 12mm 11mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: Calibri, "Segoe UI", Arial, sans-serif; color: #111827; font-size: 12.5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .top { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding-bottom: 10px; border-bottom: 2px solid #E8772E; }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand img { width: 52px; height: 52px; border-radius: 14px; display: block; }
  .brand h1 { margin: 0; font-size: 22px; line-height: 1.15; }
  .brand p { margin: 2px 0 0; color: #6b7280; font-size: 12px; }
  .doc { text-align: right; font-size: 12px; color: #374151; }
  .doc strong { display: block; font-size: 15px; color: #111827; }
  .doc em { display: inline-block; margin-top: 3px; padding: 1px 8px; border-radius: 10px; background: #fff3e8; color: #c2410c; font-style: normal; font-weight: 700; }
  .info { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; margin: 12px 0 10px; }
  .info span { color: #6b7280; }
  table { width: 100%; border-collapse: collapse; }
  th, td { border: 1px solid #111; padding: 4px 6px; vertical-align: middle; }
  th { background: #f3f4f6; font-weight: 700; text-align: center; }
  td.c { text-align: center; white-space: nowrap; }
  td.r { text-align: right; white-space: nowrap; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  tfoot td { font-weight: 700; background: #fafafa; }
  .bottom { display: flex; justify-content: flex-end; margin-top: 12px; page-break-inside: avoid; }
  .pay { width: 340px; border: 1px solid #111; }
  .pay-row { display: flex; justify-content: space-between; gap: 12px; padding: 5px 8px; border-bottom: 1px solid #d1d5db; }
  .pay-row:last-child { border-bottom: 0; }
  .pay-row.grand { background: #fff3e8; font-size: 14px; }
  .pay-row.grand strong { color: #c2410c; }
  .pay-row.debt strong { color: #b91c1c; }
  .note { margin-top: 12px; color: #374151; font-size: 11.5px; }
  .sign { display: flex; justify-content: space-between; gap: 40px; margin-top: 36px; font-size: 12px; page-break-inside: avoid; }
  .sign div { flex: 1; border-top: 1px solid #111; padding-top: 4px; color: #374151; }
  .thanks { margin-top: 18px; text-align: center; color: #6b7280; font-size: 11px; }
</style></head><body>
  <div class="top">
    <div class="brand"><img src="${escapeHtml(logo)}" alt=""><div><h1>${escapeHtml(companyName)}</h1><p>${escapeHtml(spec.title || "Hujjat")}${spec.subtitle ? ` · ${escapeHtml(spec.subtitle)}` : ""}</p></div></div>
    <div class="doc">${spec.number ? `Hujjat raqami<strong>${escapeHtml(spec.number)}</strong>` : ""}${escapeHtml(a4DateText(spec.date || new Date()))}${spec.status ? `<br><em>${escapeHtml(spec.status)}</em>` : ""}</div>
  </div>
  ${info ? `<div class="info">${info}</div>` : ""}
  ${columns.length ? `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table>` : ""}
  ${summary ? `<div class="bottom"><div class="pay">${summary}</div></div>` : ""}
  ${spec.note ? `<p class="note">${escapeHtml(spec.note)}</p>` : ""}
  ${signatures ? `<div class="sign">${signatures}</div>` : ""}
  <p class="thanks">${escapeHtml(companyName)} · Hujjat chiqarilgan vaqt: ${escapeHtml(a4DateText(new Date()))}</p>
</body></html>`;
}

// Hujjatni yashirin iframe'da ochib darhol printer oynasini chaqiradi (popup bloklanmaydi).
export function printA4Html(html) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  let printed = false;
  const print = () => {
    if (printed) return;
    printed = true;
    try { frame.contentWindow.focus(); frame.contentWindow.print(); } finally { window.setTimeout(() => frame.remove(), 60000); }
  };
  const image = doc.querySelector("img");
  if (image && !image.complete) {
    image.addEventListener("load", print, { once: true });
    image.addEventListener("error", print, { once: true });
    window.setTimeout(print, 1500);
  } else {
    window.setTimeout(print, 50);
  }
  return true;
}

export const printA4Document = (spec) => printA4Html(buildA4Html(spec));

// Xuddi shu hujjatning Excel varianti (to'r jadval, logotipsiz — Excel rasm qo'ymaydi).
export function downloadA4Excel(spec) {
  const companyName = spec.companyName || getTenantCompanyName();
  const columns = spec.columns || [];
  const toMoney = spec.excelMoney || ((value) => Number(value) || 0);
  const decimals = Boolean(spec.excelDecimals);
  const moneyStyle = decimals ? "mNum2" : "mNum";
  const totalMoneyStyle = decimals ? "mTotalNum2" : "mTotalNum";
  const label = spec.currencyLabel || "so'm";
  const last = Math.max(1, columns.length) - 1;
  const excelCell = (value, column, total = false) => {
    if (value === null || value === undefined || value === "") return total ? { v: "", s: "mTotal" } : { v: "", s: "mCell" };
    if (column?.type === "money") return { v: Math.round(toMoney(value) * 100) / 100, s: total ? totalMoneyStyle : moneyStyle };
    if (column?.type === "num") return { v: Number(value) || 0, s: total ? "mTotalNum" : "mNum" };
    return { v: String(value), s: total ? "mTotal" : (column?.align === "c" ? "mCenter" : "mCell") };
  };
  const rows = [
    [{ v: companyName, s: "mTitle" }],
    [{ v: `${spec.title || "Hujjat"}${spec.number ? ` · ${spec.number}` : ""}`, s: "mTotal" }],
    [{ v: `Sana: ${a4DateText(spec.date || new Date())}${spec.status ? ` · ${spec.status}` : ""}`, s: "mNote" }],
    ...(spec.info || []).filter(([, value]) => value !== undefined && value !== null && value !== "").map(([key, value]) => [{ v: key, s: "mNote" }, { v: String(value), s: "mTotal" }]),
    [],
    columns.map((column) => ({ v: column.type === "money" ? `${column.label} (${label})` : column.label, s: column.type === "money" || column.type === "num" ? "mHeadRight" : "mHead" })),
    ...(spec.rows || []).map((row) => columns.map((column, index) => excelCell(row[index], column))),
  ];
  if (spec.footer) rows.push(columns.map((column, index) => excelCell(spec.footer[index], column, true)));
  const summary = (spec.summary || []).filter(Boolean);
  if (summary.length) {
    rows.push([]);
    summary.forEach((item) => {
      const row = Array(last + 1).fill(null);
      row[Math.max(0, last - 1)] = { v: item.label, s: "mTotalRight" };
      row[last] = item.type === "text" ? { v: String(item.value ?? ""), s: "mTotalRight" } : { v: Math.round(toMoney(item.value) * 100) / 100, s: totalMoneyStyle };
      rows.push(row);
    });
  }
  if (spec.note) rows.push([], [{ v: spec.note, s: "mNote" }]);
  downloadStyledXlsx({
    fileName: spec.fileName || a4SafeFileName(`${spec.title || "Hujjat"}-${spec.number || ""}`),
    sheetName: spec.sheetName || spec.title || "Hujjat",
    columns: columns.map((column) => column.excelWidth || (column.type === "text" ? 30 : 14)),
    rows,
    rowHeights: { 1: 24 },
  });
}

// Excel tugmasi: faylni yuklaydi va shu zahoti A4 varaqni printerga yuboradi.
export function exportA4(spec, { excel = false } = {}) {
  if (excel) downloadA4Excel(spec);
  return printA4Document(spec);
}
