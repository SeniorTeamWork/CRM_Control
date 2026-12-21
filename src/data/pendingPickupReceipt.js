// Kutishdagi (keyin olib ketiladigan) tovarlar cheki — yagona A4 dizaynda (src/utils/a4Document.js).
// Chek / PDF tugmasi hujjatni darhol printerga yuboradi, Excel tugmasi faylni yuklab, varaqni ham chiqaradi.
import { formatSaleMoney } from "./currency";
import { a4DateText, a4SafeFileName, exportA4 } from "../utils/a4Document";

const itemsForDocument = (sale) => sale.pendingItems || sale.items || [];
const quantityOf = (item) => Number(item.qty ?? item.quantity ?? 0);
const priceOf = (item) => Number(item.price || 0);
const totalOf = (item) => Number(item.total ?? priceOf(item) * quantityOf(item));

export function pendingPickupA4Spec(sale) {
  const items = itemsForDocument(sale);
  const amount = Number(sale.amount ?? sale.total ?? 0);
  const debt = Number(sale.debtBalance || 0);
  const paid = Number(sale.paidAmount ?? sale.initialPaidAmount ?? Math.max(0, amount - debt));
  const waiting = items.reduce((sum, item) => sum + totalOf(item), 0);
  const usd = sale.currency === "USD" && Number(sale.usdRate) > 0;
  return {
    title: "Kutishdagi tovarlar cheki",
    subtitle: "mijozga keyin topshiriladi",
    number: sale.displayId || sale.receiptNumber || sale.id,
    date: sale.createdAt || sale.date,
    info: [
      ["Mijoz", sale.customer || sale.customerName || "—"],
      ["Telefon", sale.customerPhone || "—"],
      ["To'lov usuli", sale.payment || sale.paymentMethod],
      ["Sotgan xodim", sale.employeeName],
      ["Yetkazish manzili", sale.deliveryAddress],
    ],
    columns: [
      { label: "№", type: "text", align: "c", width: "5%", excelWidth: 6 },
      { label: "Mahsulot", type: "text", excelWidth: 32 },
      { label: "Miqdor", type: "num", width: "8%", excelWidth: 10 },
      { label: "Olish sanasi", type: "text", align: "c", width: "15%", excelWidth: 18 },
      { label: "Manzil", type: "text", excelWidth: 28 },
      { label: "Narxi", type: "money", width: "13%", excelWidth: 15 },
      { label: "Summa", type: "money", width: "14%", excelWidth: 17 },
    ],
    rows: items.map((item, index) => [index + 1, item.name || "Mahsulot", quantityOf(item), a4DateText(item.deliveryDate), item.deliveryAddress || sale.deliveryAddress || "—", priceOf(item), totalOf(item)]),
    footer: ["", "Jami kutishdagi tovarlar", items.reduce((sum, item) => sum + quantityOf(item), 0), "", "", "", waiting],
    summary: [
      { label: "Kutishdagi tovarlar summasi", value: waiting },
      { label: "Butun sotuv summasi", value: amount, tone: "grand" },
      { label: "To'langan", value: paid },
      { label: "Qarzga", value: debt, tone: debt > 0 ? "debt" : "" },
      debt > 0 && sale.debtDueDate && { label: "Qarz qaytarish muddati", value: sale.debtDueDate, type: "text", tone: "debt" },
    ],
    money: (value) => formatSaleMoney(value, sale),
    excelMoney: (value) => (usd ? Number(value || 0) / Number(sale.usdRate) : Number(value || 0)),
    excelDecimals: usd,
    currencyLabel: usd ? "USD" : "so'm",
    signatures: ["Topshirdi (imzo)", `Qabul qildi: ${sale.customer || sale.customerName || "mijoz"} (imzo)`],
    fileName: `Kutishdagi-tovar-${a4SafeFileName(sale.displayId || sale.id)}`,
    sheetName: "Kutishdagi tovarlar",
  };
}

export const printPendingPickupReceipt = (sale) => exportA4(pendingPickupA4Spec(sale));
export const downloadPendingPickupPdf = (sale) => exportA4(pendingPickupA4Spec(sale));
export const downloadPendingPickupExcel = (sale) => exportA4(pendingPickupA4Spec(sale), { excel: true });
