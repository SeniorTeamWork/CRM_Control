// Jadval eksporti (Moliya, Mahsulotlar va boshqalar) — yagona A4 dizaynda:
// Excel (.xlsx) fayl yuklanadi va shu zahoti A4 varaq printerga yuboriladi.
import { exportA4 } from "./a4Document";

const titleFromFileName = (filename) => String(filename || "Hisobot")
  .replace(/\.(csv|xlsx)$/i, "")
  .replace(/_\d{4}-\d{2}-\d{2}$/, "")
  .replace(/[_-]+/g, " ")
  .replace(/^\p{L}/u, (letter) => letter.toLocaleUpperCase("uz-UZ"));

export const downloadCsv = (rows, filename, { title } = {}) => {
  const [headers = [], ...body] = rows;
  const columns = headers.map((label, index) => ({
    label: String(label ?? ""),
    type: "text",
    align: index === 0 && /^(№|#|n)$/i.test(String(label).trim()) ? "c" : undefined,
    excelWidth: Math.min(40, Math.max(10, String(label ?? "").length + 4, ...body.map((row) => String(row[index] ?? "").length + 2))),
  }));
  exportA4({
    title: title || titleFromFileName(filename),
    date: new Date(),
    info: [["Qatorlar soni", String(body.length)]],
    columns,
    rows: body.map((row) => row.map((cell) => (cell === null || cell === undefined ? "" : String(cell)))),
    signatures: [],
    fileName: String(filename || "hisobot").replace(/\.(csv|xlsx)$/i, ""),
  }, { excel: true });
};
