// POS savatchasidagi tanlangan tovarlar ro'yxati — yagona A4 dizaynda (src/utils/a4Document.js).
// Tugma bosilganda varaq darhol printerga yuboriladi. Narxlar joriy mijoz oynasining valyutasida (UZS yoki USD).
import { formatCurrency, getCurrencySettings, toDisplayMoney } from "./currency";
import { a4SafeFileName, exportA4 } from "../utils/a4Document";
import { downloadA4Pdf } from "../utils/a4Pdf";
import { cartTotals } from "./cartTotals";

const phoneText = (value) => {
  const digits = String(value || "").replace(/\D/g, "").replace(/^998/, "");
  return digits.length === 9 ? `+998 ${digits.replace(/(\d{2})(\d{3})(\d{2})(\d{2})/, "$1 $2 $3 $4")}` : "";
};

function cartListSpec({ title, phone, items, globalDiscount = 0, customTotal = null }) {
  const usd = getCurrencySettings().code === "USD";
  let total = 0;
  const rows = items.map((item, index) => {
    const discount = Math.min(100, Math.max(0, Number(item.discount) || 0));
    const price = Number(item.price) * (1 - discount / 100);
    const sum = price * Number(item.qty || 0);
    total += sum;
    return [index + 1, item.name, item.unit || "dona", Number(item.qty || 0), price, sum];
  });
  const totals = cartTotals(items, globalDiscount, customTotal);
  return {
    title: "Tanlangan tovarlar ro'yxati",
    date: new Date(),
    info: [["Mijoz", title], ["Telefon", phoneText(phone)], ["Valyuta", usd ? "USD" : "so'm"]],
    columns: [
      { label: "№", type: "text", align: "c", width: "6%", excelWidth: 6 },
      { label: "Nomi", type: "text", excelWidth: 46 },
      { label: "O'lch. birl.", type: "text", align: "c", width: "10%", excelWidth: 11 },
      { label: "Miqdor", type: "num", width: "9%", excelWidth: 10 },
      { label: "Narxi", type: "money", width: "15%", excelWidth: 16 },
      { label: "Summa", type: "money", width: "17%", excelWidth: 18 },
    ],
    rows,
    footer: ["", `Jami: ${items.length} xil tovar`, "", items.reduce((sum, item) => sum + Number(item.qty || 0), 0), "", total],
    summary: [
      totals.discountAmount > 0 && { label: totals.discountPercent > 0 ? `Chegirma ${totals.discountPercent}%` : "Chegirma", value: -totals.discountAmount },
      totals.markupAmount > 0 && { label: "Qo'shimcha", value: totals.markupAmount },
      { label: "To'lanadigan summa", value: totals.total, tone: "grand" },
    ],
    money: formatCurrency,
    excelMoney: (value) => toDisplayMoney(value),
    excelDecimals: usd,
    currencyLabel: usd ? "USD" : "so'm",
    signatures: [],
    fileName: `Royxat-${a4SafeFileName(title)}`,
    sheetName: "Ro'yxat",
  };
}

export const printCartSheet = (data) => exportA4(cartListSpec(data));
export const downloadCartPdf = (data) => downloadA4Pdf(cartListSpec(data));
export const downloadCartListExcel = (data) => exportA4(cartListSpec(data), { excel: true });
