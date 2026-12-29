// Qaytarish cheki — yagona A4 dizaynda (src/utils/a4Document.js).
// Chek tugmasi hujjatni printerga yuboradi, PDF tugmasi .pdf faylni yuklaydi, Excel tugmasi faylni yuklab, varaqni ham chiqaradi.
import { uniqueProductCount } from "./productCounts";
import { a4DateText, a4SafeFileName, exportA4 } from "../utils/a4Document";
import { downloadA4Pdf } from "../utils/a4Pdf";

const unitPriceOf = (line) => Number(line.unitPrice ?? (line.quantity ? Number(line.amount || 0) / Number(line.quantity) : 0));

export function returnA4Spec(record, statusLabel) {
  const lines = record.lines || [];
  return {
    title: "Qaytarish cheki",
    number: record.id,
    date: record.date,
    status: statusLabel,
    info: [
      ["Mijoz", record.customer || "—"],
      ["Sotuv raqami", record.saleId || "—"],
      ["Xarid sanasi", a4DateText(record.purchaseDate)],
      ["Manzil", record.deliveryAddress],
    ],
    columns: [
      { label: "№", type: "text", align: "c", width: "6%", excelWidth: 6 },
      { label: "Mahsulot", type: "text", excelWidth: 34 },
      { label: "Qaytarish sababi", type: "text", excelWidth: 30 },
      { label: "Miqdor", type: "num", width: "9%", excelWidth: 10 },
      { label: "Narxi", type: "money", width: "15%", excelWidth: 16 },
      { label: "Summa", type: "money", width: "16%", excelWidth: 18 },
    ],
    rows: lines.map((line, index) => [index + 1, line.product || "Mahsulot", line.reason || "—", Number(line.quantity || 0), unitPriceOf(line), Number(line.amount || 0)]),
    footer: ["", `Jami: ${uniqueProductCount(lines)} xil mahsulot`, "", lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0), "", Number(record.amount || 0)],
    summary: [{ label: "Jami qaytarish summasi", value: Number(record.amount || 0), tone: "grand" }],
    signatures: ["Qabul qildi (imzo)", `Topshirdi: ${record.customer || "mijoz"} (imzo)`],
    fileName: `Qaytarish-${a4SafeFileName(record.id)}`,
    sheetName: "Qaytarish cheki",
  };
}

export const printReturnReceipt = (record, statusLabel) => exportA4(returnA4Spec(record, statusLabel));
export const downloadReturnPdf = (record, statusLabel) => downloadA4Pdf(returnA4Spec(record, statusLabel));
export const downloadReturnExcel = (record, statusLabel) => exportA4(returnA4Spec(record, statusLabel), { excel: true });
