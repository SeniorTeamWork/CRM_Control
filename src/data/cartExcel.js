// Band qilingan buyurtma va sotuv qoralamasi — yagona A4 dizaynda (src/utils/a4Document.js).
// Excel tugmasi faylni yuklaydi va shu zahoti A4 varaqni printerga yuboradi.
import { a4SafeFileName, exportA4 } from "../utils/a4Document";
import { cartTotals } from "./cartTotals";

const phoneText = (value) => {
  const digits = String(value || "").replace(/\D/g, "").replace(/^998/, "");
  return digits.length === 9 ? `+998 ${digits.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, "$1 $2 $3 $4")}` : (value ? String(value) : "—");
};
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const isDefect = (item) => Boolean(item.isDefectSale || item.isDefective || item.defectId);

function cartSpec({ title, number, date, customer, phone, items, globalDiscount = 0, customTotal = null, extraSummary = [], fileName, sheetName }) {
  let subtotal = 0;
  let qtyTotal = 0;
  const rows = items.map((item, index) => {
    const qty = num(item.qty ?? item.quantity);
    const price = num(item.price);
    const discount = Math.min(100, Math.max(0, num(item.discount)));
    const sum = Math.round(price * qty * (1 - discount / 100));
    subtotal += sum;
    qtyTotal += qty;
    return [index + 1, `${item.name || "Mahsulot"}${isDefect(item) ? " (brak)" : ""}`, item.measurementUnit || item.unit || "dona", qty, price, discount ? `${discount}%` : "", sum];
  });
  const totals = cartTotals(items, globalDiscount, customTotal);
  return {
    title,
    number,
    date,
    info: [["Mijoz", customer || "—"], ["Telefon", phoneText(phone)]],
    columns: [
      { label: "№", type: "text", align: "c", width: "5%", excelWidth: 6 },
      { label: "Nomi", type: "text", excelWidth: 40 },
      { label: "O'lch. birl.", type: "text", align: "c", width: "10%", excelWidth: 11 },
      { label: "Miqdor", type: "num", width: "8%", excelWidth: 10 },
      { label: "Narxi", type: "money", width: "15%", excelWidth: 16 },
      { label: "Chegirma", type: "text", align: "c", width: "9%", excelWidth: 10 },
      { label: "Summa", type: "money", width: "16%", excelWidth: 18 },
    ],
    rows,
    footer: ["", `Jami: ${items.length} xil tovar`, "", qtyTotal, "", "", subtotal],
    summary: [
      totals.discountAmount > 0 && { label: totals.discountPercent > 0 ? `Umumiy chegirma ${totals.discountPercent}%` : "Chegirma", value: -totals.discountAmount },
      totals.markupAmount > 0 && { label: "Qo'shimcha", value: totals.markupAmount },
      { label: "To'lanadigan summa", value: Math.round(totals.total), tone: "grand" },
      ...extraSummary,
    ],
    fileName,
    sheetName,
  };
}

export function downloadOrderExcel(order) {
  const number = order.orderNumber || order.id;
  const total = num(order.total);
  const advance = Math.min(total, num(order.advancePayment));
  exportA4(cartSpec({
    title: "Band qilingan buyurtma",
    number,
    date: order.updatedAt || order.createdAt,
    customer: order.customerName,
    phone: order.customerPhone,
    items: order.cart || [],
    globalDiscount: order.globalDiscount,
    customTotal: order.customTotal,
    extraSummary: advance > 0 ? [
      { label: `Oldindan to'langan (${order.advancePaymentMethod === "card" ? "karta" : "naqd"})`, value: advance },
      { label: "Qolgan to'lov", value: Math.max(0, total - advance), tone: "debt" },
    ] : [],
    fileName: `Band-qilingan-${a4SafeFileName(number)}`,
    sheetName: "Band qilingan",
  }), { excel: true });
}

export function downloadDraftExcel(draft) {
  const number = `Q-${String(draft.id || "").slice(-6).toUpperCase() || "1"}`;
  exportA4(cartSpec({
    title: "Sotuv qoralamasi",
    number,
    date: draft.savedAt || draft.openedAt,
    customer: draft.customerName,
    phone: draft.customerPhone,
    items: draft.cart || [],
    globalDiscount: draft.globalDiscount,
    customTotal: draft.customTotal,
    fileName: `Qoralama-${a4SafeFileName(draft.customerName || number)}`,
    sheetName: "Qoralama",
  }), { excel: true });
}
