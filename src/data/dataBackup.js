// Ma'lumotlarni zaxiralash: har bir bo'limni yoki hammasini Excel / PDF ga yuklash,
// hamda har kuni avtomatik Excel saqlash: papka tanlanmagan bo'lsa Yuklanmalar papkasiga tushadi,
// u yerdan "zaxira/ornatish.ps1" o'rnatgan Windows vazifasi faylni Ish stolidagi "Zaxira malumot" papkasiga ko'chiradi.
import * as XLSX from "xlsx";
import { getData } from "../supabase/db";

/* ---------------- Bo'limlar ---------------- */

const list = (key) => {
  try { const value = getData(key, []); return Array.isArray(value) ? value : []; } catch { return []; }
};
const financeOf = (field) => {
  try { const value = getData("crm_finance_operations_v1", null); return Array.isArray(value?.[field]) ? value[field] : []; } catch { return []; }
};
const withKassa = (rows, kassa) => rows.map((row) => ({ ...row, kassa }));

const saleLines = () => [
  ...withKassa(list("crm_sales"), "Asosiy"),
  ...withKassa(list("crm_additional_pos_sales"), "Qo'shimcha"),
].flatMap((sale) => (Array.isArray(sale.items) ? sale.items : []).map((item) => ({
  receiptNumber: sale.receiptNumber || sale.id,
  date: sale.date || sale.createdAt,
  customer: sale.customerName || sale.customer,
  customerPhone: sale.customerPhone,
  name: item.name,
  qty: item.qty ?? item.quantity,
  price: item.price,
  total: item.total ?? Number(item.price || 0) * Number(item.qty || 0),
  isDefectSale: item.isDefectSale ? "Ha" : "",
  kassa: sale.kassa,
})));

export const BACKUP_SECTIONS = [
  { key: "products", label: "Mahsulotlar", read: () => list("crm_products") },
  { key: "sales", label: "Sotuvlar", read: () => [...withKassa(list("crm_sales"), "Asosiy"), ...withKassa(list("crm_additional_pos_sales"), "Qo'shimcha")] },
  { key: "saleLines", label: "Sotilgan mahsulotlar", read: saleLines },
  { key: "customers", label: "Mijozlar", read: () => [...withKassa(list("crm_customers"), "Asosiy"), ...withKassa(list("crm_additional_pos_customers"), "Qo'shimcha")] },
  { key: "debtPayments", label: "Qarz to'lovlari", read: () => list("crm_debt_payments_v1") },
  { key: "returns", label: "Qaytarishlar", read: () => list("crm_returns") },
  { key: "orders", label: "Band qilinganlar", read: () => list("crm_customer_orders_v1") },
  { key: "drafts", label: "Qoralamalar", read: () => list("crm_saved_sale_drafts_v1") },
  { key: "suppliers", label: "Ta'minotchilar", read: () => list("crm_suppliers") },
  { key: "receipts", label: "Ta'minot kirimlari", read: () => list("crm_supplier_receipts") },
  { key: "supplierReturns", label: "Ta'minotchiga qaytarish", read: () => list("crm_supplier_returns") },
  { key: "incomes", label: "Moliya kirimlari", read: () => financeOf("incomes") },
  { key: "expenses", label: "Moliya chiqimlari", read: () => financeOf("expenses") },
  { key: "employees", label: "Xodimlar", read: () => list("crm_employees") },
  { key: "ustalar", label: "Ustalar", read: () => list("crm_ustalar") },
];

/* ---------------- Ustunlar ---------------- */

const LABELS = {
  id: "ID", sku: "Artikul", receiptNumber: "Chek raqami", orderNumber: "Raqam", name: "Nomi", lastName: "Familiya",
  product: "Mahsulot", category: "Kategoriya", brand: "Brend", price: "Narxi", cost: "Tannarx", stock: "Qoldiq",
  minStock: "Minimal qoldiq", qty: "Miqdor", quantity: "Miqdor", unit: "Birlik", measurementUnit: "Birlik",
  measurementType: "O'lchov turi", total: "Jami", amount: "Summa", subtotal: "Oraliq summa", discount: "Chegirma",
  discountPercent: "Chegirma %", discountAmount: "Chegirma summasi", globalDiscount: "Umumiy chegirma %",
  paidAmount: "To'langan", initialPaidAmount: "Dastlabki to'lov", overpaidAmount: "Ortiqcha to'lov",
  debtBalance: "Qarz qoldig'i", debt: "Qarz", debtDueDate: "Qarz muddati", advancePayment: "Oldindan to'lov",
  advancePaymentMethod: "Oldindan to'lov turi", payment: "To'lov turi", paymentMethod: "To'lov turi", method: "To'lov turi",
  customer: "Mijoz", customerName: "Mijoz", customerPhone: "Mijoz telefoni", phone: "Telefon", email: "Email",
  region: "Hudud", address: "Manzil", deliveryAddress: "Yetkazish manzili", supplier: "Ta'minotchi", supplierName: "Ta'minotchi",
  role: "Lavozim", specialty: "Mutaxassislik", percentage: "Foiz", balance: "Balans", rating: "Reyting",
  status: "Holat", reason: "Sabab", note: "Izoh", notes: "Izoh", comment: "Izoh", description: "Tavsif",
  category_name: "Kategoriya", purchases: "Xaridlar", spent: "Sarflangan", revenue: "Tushum", sales: "Sotuvlar",
  monthlySalary: "Oylik maosh", login: "Login", items: "Mahsulotlar", products: "Mahsulotlar", cart: "Mahsulotlar",
  date: "Sana", createdAt: "Yaratilgan", updatedAt: "Yangilangan", savedAt: "Saqlangan", lastPurchase: "Oxirgi xarid",
  lastOrder: "Oxirgi buyurtma", lastActive: "Oxirgi faollik", deliveryDate: "Yetkazish sanasi", kassa: "Kassa",
  isDefectSale: "Brak",
};
// Maxfiy yoki keraksiz maydonlar Excel'ga chiqmaydi.
const SKIP = new Set(["passwordHash", "password", "salt", "permissions", "avatar", "image", "malumot", "ilova_id", "customerId", "supplierId", "employeeId", "productId", "saleId", "addressId", "groupId", "salaryPayments", "deliveryAddresses", "credentialId"]);
const DATE_KEYS = /(^date$|At$|Date$|lastPurchase|lastOrder|lastActive)/;

const dateText = (value) => {
  const time = new Date(value).getTime();
  if (!value || Number.isNaN(time)) return value ?? "";
  return new Date(time).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
};
const itemsText = (items) => items.map((item) => {
  if (!item || typeof item !== "object") return String(item ?? "");
  const name = item.name || item.product || item.nomi || "Mahsulot";
  const qty = item.qty ?? item.quantity ?? item.soni;
  return qty !== undefined ? `${name} × ${qty}` : name;
}).join("; ");

const cellValue = (key, value) => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) return itemsText(value);
  if (typeof value === "object") return "";
  if (typeof value === "boolean") return value ? "Ha" : "Yo'q";
  if (DATE_KEYS.test(key) && typeof value === "string") return dateText(value);
  return value;
};

// Har bir yozuvni tekis jadval qatoriga aylantiradi (ustunlar barcha yozuvlardan yig'iladi).
export function sectionTable(section) {
  const rows = section.read();
  const keys = [];
  rows.forEach((row) => Object.keys(row || {}).forEach((key) => {
    if (SKIP.has(key) || keys.includes(key)) return;
    const value = row[key];
    if (value && typeof value === "object" && !Array.isArray(value)) return;
    keys.push(key);
  }));
  const headers = keys.map((key) => LABELS[key] || key);
  const body = rows.map((row) => keys.map((key) => cellValue(key, row?.[key])));
  return { headers, body, count: rows.length };
}

/* ---------------- Excel ---------------- */

const stamp = (date = new Date()) => {
  const p = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}`;
};
const sheetName = (label, used) => {
  let base = label.replace(/[\\/?*[\]:]/g, "").slice(0, 31) || "Varaq";
  let name = base;
  for (let i = 2; used.has(name); i += 1) name = `${base.slice(0, 28)} ${i}`;
  used.add(name);
  return name;
};

export function buildWorkbookBytes(sections = BACKUP_SECTIONS) {
  const workbook = XLSX.utils.book_new();
  const used = new Set();
  const summary = [["Bo'lim", "Yozuvlar soni"]];
  const tables = sections.map((section) => ({ section, table: sectionTable(section) }));
  if (sections.length > 1) {
    tables.forEach(({ section, table }) => summary.push([section.label, table.count]));
    summary.push([], ["Yaratilgan", dateText(new Date().toISOString())]);
    const sheet = XLSX.utils.aoa_to_sheet(summary);
    sheet["!cols"] = [{ wch: 28 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName("Umumiy", used));
  }
  tables.forEach(({ section, table }) => {
    const sheet = XLSX.utils.aoa_to_sheet([table.headers, ...table.body]);
    sheet["!cols"] = table.headers.map((header, index) => {
      const longest = table.body.reduce((max, row) => Math.max(max, String(row[index] ?? "").length), String(header).length);
      return { wch: Math.min(48, Math.max(10, longest + 2)) };
    });
    XLSX.utils.book_append_sheet(workbook, sheet, sheetName(section.label, used));
  });
  return XLSX.write(workbook, { bookType: "xlsx", type: "array" });
}

export const backupFileName = (sections = BACKUP_SECTIONS, date = new Date()) => (
  `${sections.length > 1 ? "CRM-zaxira" : `CRM-${sections[0].label.replace(/[^\p{L}\p{N}]+/gu, "-")}`}_${stamp(date)}.xlsx`
);

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function downloadExcel(sections = BACKUP_SECTIONS) {
  const blob = new Blob([buildWorkbookBytes(sections)], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = backupFileName(sections);
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ---------------- PDF (brauzerning "PDF sifatida saqlash" oynasi orqali) ---------------- */

const esc = (value) => String(value ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
const fmt = (value) => (typeof value === "number" ? value.toLocaleString("ru-RU") : value);

export function printPdf(sections = BACKUP_SECTIONS, title = "CRM ma'lumotlari") {
  const parts = sections.map((section) => {
    const table = sectionTable(section);
    const head = table.headers.map((h) => `<th>${esc(h)}</th>`).join("");
    const body = table.body.length
      ? table.body.map((row) => `<tr>${row.map((v) => `<td${typeof v === "number" ? ' class="n"' : ""}>${esc(fmt(v))}</td>`).join("")}</tr>`).join("")
      : `<tr><td colspan="${Math.max(1, table.headers.length)}" class="e">Ma'lumot yo'q</td></tr>`;
    return `<section><h2>${esc(section.label)} <small>(${table.count})</small></h2><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></section>`;
  }).join("");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)} ${stamp()}</title><style>
    @page { size: A4 landscape; margin: 10mm; }
    body { font-family: Arial, sans-serif; color: #111; font-size: 9px; }
    h1 { font-size: 16px; margin: 0 0 4px; } .meta { color: #666; margin-bottom: 12px; }
    h2 { font-size: 12px; margin: 16px 0 6px; } h2 small { color: #777; font-weight: normal; }
    section + section { page-break-before: always; }
    table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; }
    th, td { border-bottom: 1px solid #ddd; padding: 3px 4px; text-align: left; vertical-align: top; word-break: break-word; }
    th { border-bottom: 1.5px solid #333; font-weight: bold; } td.n { text-align: right; white-space: nowrap; } td.e { color: #888; text-align: center; }
  </style></head><body><h1>${esc(title)}</h1><div class="meta">${esc(dateText(new Date().toISOString()))}</div>${parts}</body></html>`;
  const frame = document.createElement("iframe");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open(); doc.write(html); doc.close();
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 60000);
  }, 300);
}

/* ---------------- Avtomatik zaxira (har kuni) ---------------- */

const SETTINGS_KEY = "crm_auto_backup_v1";
export const AUTO_INTERVAL_MS = 24 * 60 * 60 * 1000;
export const BACKUP_FOLDER = "CRM-Zaxira";
const DB_NAME = "crm-backup";
const STORE = "handles";

export const folderPickerSupported = () => typeof window !== "undefined" && typeof window.showDirectoryPicker === "function";

export function readAutoBackup() {
  try { return { enabled: true, lastAt: 0, folderName: "", ...(JSON.parse(localStorage.getItem(SETTINGS_KEY)) || {}) }; } catch { return { enabled: true, lastAt: 0, folderName: "" }; }
}
export function saveAutoBackup(patch) {
  const next = { ...readAutoBackup(), ...patch };
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(next)); } catch { /* xotira to'la */ }
  window.dispatchEvent(new CustomEvent("crm-auto-backup", { detail: next }));
  return next;
}

const idb = (mode, run) => new Promise((resolve, reject) => {
  const request = indexedDB.open(DB_NAME, 1);
  request.onupgradeneeded = () => request.result.createObjectStore(STORE);
  request.onerror = () => reject(request.error);
  request.onsuccess = () => {
    const tx = request.result.transaction(STORE, mode);
    const result = run(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(result?.result);
    tx.onerror = () => reject(tx.error);
  };
});
const saveHandle = (handle) => idb("readwrite", (store) => store.put(handle, "folder"));
const loadHandle = () => idb("readonly", (store) => store.get("folder")).catch(() => null);
export const clearFolder = () => idb("readwrite", (store) => store.delete("folder")).catch(() => null);

// Foydalanuvchi papka tanlaydi (masalan, Ish stoli). Ichida "CRM-Zaxira" papkasi yaratiladi.
export async function chooseBackupFolder() {
  const parent = await window.showDirectoryPicker({ id: "crm-backup", mode: "readwrite", startIn: "desktop" });
  const folder = parent.name === BACKUP_FOLDER ? parent : await parent.getDirectoryHandle(BACKUP_FOLDER, { create: true });
  await saveHandle(folder);
  saveAutoBackup({ enabled: true, folderName: `${parent.name === BACKUP_FOLDER ? "" : `${parent.name}\\`}${BACKUP_FOLDER}` });
  return folder;
}

async function permitted(handle, ask) {
  const opts = { mode: "readwrite" };
  if ((await handle.queryPermission(opts)) === "granted") return true;
  if (!ask) return false;
  return (await handle.requestPermission(opts)) === "granted";
}

// Zaxirani papkaga yozadi. Papka bo'lmasa (yoki brauzer qo'llamasa) — Yuklanmalar papkasiga yuklanadi.
// Natija: "folder" | "download" | "need-permission"
export async function writeBackupNow({ ask = false } = {}) {
  const handle = folderPickerSupported() ? await loadHandle() : null;
  if (handle) {
    if (!(await permitted(handle, ask))) return "need-permission";
    const file = await handle.getFileHandle(backupFileName(), { create: true });
    const writable = await file.createWritable();
    await writable.write(new Blob([buildWorkbookBytes()], { type: XLSX_MIME }));
    await writable.close();
    saveAutoBackup({ lastAt: Date.now() });
    return "folder";
  }
  downloadExcel();
  saveAutoBackup({ lastAt: Date.now() });
  return "download";
}

export const backupDue = (settings = readAutoBackup()) => settings.enabled && Date.now() - Number(settings.lastAt || 0) >= AUTO_INTERVAL_MS;

// Ilova ochiq turganda tekshiradi: 1 kun o'tgan bo'lsa zaxira yozadi.
// Brauzer papkaga ruxsatni qayta so'rasa, birinchi bosishda (foydalanuvchi harakati bilan) so'raladi.
export function startAutoBackup() {
  let busy = false;
  let waitingGesture = false;
  const onGesture = async () => {
    window.removeEventListener("pointerdown", onGesture, true);
    waitingGesture = false;
    if (!backupDue()) return;
    try { await writeBackupNow({ ask: true }); } catch { /* keyingi tekshiruvda */ }
  };
  const check = async () => {
    if (busy || !backupDue()) return;
    busy = true;
    try {
      const result = await writeBackupNow();
      if (result === "need-permission" && !waitingGesture) {
        waitingGesture = true;
        window.addEventListener("pointerdown", onGesture, true);
      }
    } catch { /* keyingi tekshiruvda */ } finally { busy = false; }
  };
  const first = setTimeout(check, 45000); // ma'lumot Supabase'dan yuklanib bo'lishini kutadi
  const timer = setInterval(check, 30 * 60 * 1000);
  return () => { clearTimeout(first); clearInterval(timer); window.removeEventListener("pointerdown", onGesture, true); };
}
