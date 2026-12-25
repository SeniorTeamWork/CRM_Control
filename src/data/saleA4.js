// Sotuvdan keyin A4 varaqqa chiqadigan hujjat (yagona A4 dizayn: src/utils/a4Document.js).
// Mijoz, tovarlar jadvali, umumiy summa, naqd/karta, qarz va qarz muddati.
import { formatSaleMoney, saleCurrencyOf } from "./currency";
import { printA4Document } from "../utils/a4Document";

const AUTO_PRINT_KEY = "crm_sale_a4_auto_print_v1";
export const getSaleA4AutoPrint = () => { try { return window.localStorage.getItem(AUTO_PRINT_KEY) !== "0"; } catch { return true; } };
export const setSaleA4AutoPrint = (value) => { try { window.localStorage.setItem(AUTO_PRINT_KEY, value ? "1" : "0"); } catch { /* sessiyada ishlaydi */ } };

const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const dueText = (value) => {
  const match = String(value || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}.${match[2]}.${match[1]}` : String(value || "");
};
const phoneText = (value) => {
  const digits = String(value || "").replace(/\D/g, "").replace(/^998/, "");
  return digits.length === 9 ? `+998 ${digits.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, "$1 $2 $3 $4")}` : "";
};

export function saleA4Spec(sale, { companyName, payment, title = "Sotuv hujjati", refundAmount = 0 } = {}) {
  const items = Array.isArray(sale.items) ? sale.items : [];
  const usd = saleCurrencyOf(sale) === "USD";
  const qtyTotal = items.reduce((sum, item) => sum + num(item.qty ?? item.quantity), 0);
  const subtotal = num(sale.subtotal) || items.reduce((sum, item) => sum + num(item.total ?? num(item.price) * num(item.qty)), 0);
  const discount = num(sale.discountAmount);
  const total = num(sale.total ?? sale.amount);
  const paid = num(sale.initialPaidAmount ?? sale.paidAmount);
  const advance = Math.max(0, num(sale.paidAmount) - num(sale.initialPaidAmount ?? sale.paidAmount));
  const debt = Math.max(0, num(sale.debtBalance ?? total - paid - advance));
  const byCard = Boolean(sale.receivingCard) || sale.payment === "Karta";
  const customer = sale.customerName || sale.customer || "Ismsiz";
  return {
    companyName,
    title,
    number: sale.receiptNumber || sale.id,
    date: sale.date,
    info: [
      ["Oluvchi", customer],
      ["Telefon", phoneText(sale.customerPhone) || "Ko'rsatilmagan"],
      ["Manzil", sale.deliveryAddress],
      ["Sotuvchi", sale.employeeName],
      ["Valyuta", usd ? `USD (1$ = ${num(sale.usdRate).toLocaleString("en-US", { maximumFractionDigits: 2 })} so'm)` : ""],
    ],
    columns: [
      { label: "№", type: "text", align: "c", width: "6%", excelWidth: 6 },
      { label: "Nomi", type: "text", excelWidth: 44 },
      { label: "O'lch. birl.", type: "text", align: "c", width: "10%", excelWidth: 11 },
      { label: "Miqdor", type: "num", width: "9%", excelWidth: 10 },
      { label: "Narxi", type: "money", width: "16%", excelWidth: 16 },
      { label: "Summa", type: "money", width: "17%", excelWidth: 18 },
    ],
    rows: items.map((item, index) => [
      index + 1,
      `${item.name || "Mahsulot"}${item.isDefectSale ? " (brak)" : ""}`,
      item.unit || item.measurementUnit || "dona",
      num(item.qty ?? item.quantity),
      num(item.price),
      num(item.total ?? num(item.price) * num(item.qty)),
    ]),
    footer: ["", `Jami: ${items.length} xil tovar`, "", qtyTotal, "", subtotal],
    summary: [
      discount > 0 && { label: `Chegirma${num(sale.discountPercent) ? ` (${num(sale.discountPercent)}%)` : ""}`, value: -discount },
      num(sale.markupAmount) > 0 && { label: "Qo'shimcha", value: num(sale.markupAmount) },
      { label: "Umumiy summa", value: total, tone: "grand" },
      refundAmount > 0 && { label: "Qaytarilgan tovar puli", value: -refundAmount },
      advance > 0 && { label: "Oldindan to'langan", value: advance },
      { label: "Naqd to'landi", value: byCard ? 0 : paid },
      byCard && { label: "Kartaga to'landi", value: paid },
      payment && num(payment.amount) > 0 && { label: "Ushbu to'lov", value: num(payment.amount) },
      { label: "Qarzga", value: debt, tone: debt > 0 ? "debt" : "" },
      debt > 0 && sale.debtDueDate && { label: "Qarz qaytarish muddati", value: dueText(sale.debtDueDate), type: "text", tone: "debt" },
    ],
    money: (value) => formatSaleMoney(value, sale),
    excelMoney: (value) => (usd ? num(value) / num(sale.usdRate) : num(value)),
    excelDecimals: usd,
    currencyLabel: usd ? "USD" : "so'm",
    signatures: ["Topshirdi (imzo)", `Qabul qildi: ${customer} (imzo)`],
    fileName: `Sotuv-${sale.receiptNumber || sale.id}`,
    sheetName: "Sotuv",
  };
}

export function printSaleA4(sale, options = {}) {
  if (!sale) return false;
  return printA4Document(saleA4Spec(sale, options));
}
