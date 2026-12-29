/** @jest-environment node */
import * as XLSX from "xlsx";
import { buildPlan, controlTotals, errorWorkbook, parseDay, parseNumber, parsePhone, readWorkbook, templateWorkbook } from "./excelImport";

const NOW = Date.parse("2026-12-27T10:00:00Z");
const book = (sheets, edit) => {
  const workbook = XLSX.utils.book_new();
  Object.entries(sheets).forEach(([name, rows]) => XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), name));
  edit?.(workbook);
  return XLSX.write(workbook, { type: "array", bookType: "xlsx" });
};
const plan = (sheets, existing = {}, options = {}, edit) => buildPlan(readWorkbook(book(sheets, edit), "fayl.xlsx").sheets, existing, { now: NOW, ...options });
const items = (result, key) => result.groups.find((group) => group.key === key)?.inserts.map((entry) => entry.item) || [];
const updates = (result, key) => result.groups.find((group) => group.key === key)?.updates.map((entry) => entry.item) || [];

describe("sonlar", () => {
  const text = (v, options) => parseNumber({ v, z: "" }, options);
  test.each([
    ["12 500", 12500], ["12\u00a0500", 12500], ["1,250,000", 1250000], ["1.250.000", 1250000], ["1,250.50", 1250.5], ["1.250,50", 1250.5],
    ["12 500 so'm", 12500], ["1.250", 1250], ["1,250", 1250], ["12500.00", 12500],
  ])("so'm: %s", (source, expected) => expect(text(source, { money: true }).value).toBe(expected));
  test("dollar belgisi va formati taniladi", () => {
    expect(text("$12.5", { money: true })).toMatchObject({ value: 12.5, currency: "USD" });
    expect(parseNumber({ v: 12.5, z: '"$"#,##0.00' }, { money: true }).currency).toBe("USD");
    expect(parseNumber({ v: 12.5, z: "[$$-409]#,##0.00" }, { money: true }).currency).toBe("USD");
    expect(parseNumber({ v: 12.5, z: "[$-419]#,##0" }, { money: true }).currency).toBe("UZS");
  });
  test("noaniq yoki buzuq son taxmin qilinmaydi", () => {
    ["1,250", "1.250"].forEach((v) => expect(text(v).error).toMatch(/noaniq/));
    ["abc", "12 50", "10-15", "1.2.3", "12a"].forEach((v) => expect(text(v).error).toBeTruthy());
    expect(text("-5").error).toMatch(/Manfiy/);
    expect(text("0.125").value).toBe(0.125);
    expect(text("5 кг")).toMatchObject({ value: 5, unit: "kilogramm" });
    expect(parseNumber({ v: 0.1 + 0.2, z: "" }).value).toBe(0.3);
  });
});

test("telefon va sana", () => {
  ["901234567", "998901234567", "+998 (90) 123-45-67", "90 123 45 67"].forEach((v) => expect(parsePhone({ v, z: "" }).value).toBe("+998 90 123 45 67"));
  expect(parsePhone({ v: 901234567, z: "" }).value).toBe("+998 90 123 45 67");
  expect(parsePhone({ v: "12345", z: "" })).toMatchObject({ value: "", unread: "12345" });
  expect(parseDay({ v: "03.02.2026", z: "" }).value).toBe("2026-02-03");
  expect(parseDay({ v: 46023, z: "" }).value).toBe("2026-01-01");
  expect(parseDay({ v: "31.02.2026", z: "" }).error).toBeTruthy();
});

test("sarlavha yuqorida bo'lmasa ham, ruscha bo'lsa ham taniladi; Jami qatori kirmaydi", () => {
  const result = plan({ "Лист1": [["Склад №1"], [], ["№", "Наименование", "Артикул", "Ед. изм.", "Кол-во", "Цена закупки", "Цена продажи", "Сумма"],
    [1, "Шампунь", "A-1", "шт", 10, 20000, 30000, 300000], [2, "Сахар", "A-2", "кг", 2.5, 9000, 12000, 30000], ["Итого", "", "", "", 12.5]] });
  expect(result.counts).toMatchObject({ new: 2, error: 0 });
  expect(result.results[0].ignoredTotals).toBe(1);
  expect(items(result, "crm_products")).toMatchObject([
    { name: "Шампунь", sku: "A-1", stock: 10, cost: 20000, price: 30000, measurementUnit: "dona", status: "active" },
    { name: "Сахар", sku: "A-2", stock: 2.5, measurementUnit: "kilogramm", measurementType: "weight" },
  ]);
  expect(controlTotals(result.results[0])).toEqual([["Qoldiq jami", 12.5, "number"], ["Tan narxda qiymati", 222500, "money"]]);
});

test("o'zbek kirill sarlavhalari", () => {
  const result = plan({ "Товарлар": [["Номи", "Тан нархи", "Сотув нархи", "Қолдиғи", "Ўлчов бирлиги"], ["Чой", 5000, 7000, 3, "дона"]] });
  expect(items(result, "crm_products")[0]).toMatchObject({ name: "Чой", cost: 5000, price: 7000, stock: 3, measurementUnit: "dona" });
});

test("oldi nolli artikul va uzun shtrix-kod buzilmaydi, formula xatosi xato bo'ladi", () => {
  const result = plan({ Mahsulotlar: [["Nomi", "Artikul", "Narxi", "Qoldiq"], ["A", 123, 1000, 1], ["B", 4780012345678, 1000, 1], ["C", "x", 1000, 1]] }, {}, {}, (workbook) => {
    workbook.Sheets.Mahsulotlar.B2.z = "000000";
    workbook.Sheets.Mahsulotlar.C4 = { t: "e", v: 0x17, w: "#REF!" };
  });
  expect(items(result, "crm_products").map((item) => item.sku)).toEqual(["000123", "4780012345678"]);
  expect(result.results[0].rows[2]).toMatchObject({ status: "error", row: 4 });
});

test("takror, manfiy qoldiq, kasr dona va guruh sarlavhasi bazaga tushmaydi", () => {
  const result = plan({ Mahsulotlar: [["Nomi", "Artikul", "Narxi", "Qoldiq"], ["ICHIMLIKLAR"], ["Cola", "C1", 10000, 5], ["cola", "C1", 11000, 5], ["Fanta", "C1", 9000, 1], ["Sprite", "C2", 9000, -1], ["Pepsi", "C3", 9000, 1.5]] });
  expect(result.counts).toMatchObject({ new: 1, error: 5 });
  expect(result.results[0].rows.map((row) => row.errors[0] || "")).toEqual([
    expect.stringContaining("guruh"), "", expect.stringContaining("3-qatorda"), expect.stringContaining("Cola"), expect.stringContaining("Manfiy"), expect.stringContaining("butun"),
  ]);
});

describe("bazada bor mahsulot", () => {
  const products = [{ id: "p1", name: "Cola", brand: "", sku: "C1", price: 9000, cost: 7000, stock: 4, minStock: 10, defects: [], image: "x" }];
  const sheets = { Mahsulotlar: [["Nomi", "Artikul", "Narxi", "Qoldiq"], ["Cola", "C1", 10000, 6]] };
  test("standart holatda tegilmaydi", () => expect(plan(sheets, { products })).toMatchObject({ counts: { skip: 1, new: 0 }, groups: [] }));
  test("yangilash faqat Excel'dagi ustunlarni o'zgartiradi", () => expect(updates(plan(sheets, { products }, { mode: "update" }), "crm_products")[0]).toMatchObject({ id: "p1", price: 10000, cost: 7000, stock: 6, image: "x" }));
  test("qoldiq qo'shish", () => expect(updates(plan(sheets, { products }, { mode: "add" }), "crm_products")[0].stock).toBe(10));
  test("bir faylni qayta yuklash hech narsani o'zgartirmaydi", () => {
    const first = items(plan(sheets), "crm_products");
    expect(plan(sheets, { products: first }, { mode: "update" }).counts).toMatchObject({ new: 0, update: 0, same: 1 });
  });
});

test("dollar narxlari kurs bilan so'mga o'tadi, kurs bo'lmasa kiritilmaydi", () => {
  const sheets = { Mahsulotlar: [["Nomi", "Tan narxi ($)", "Sotuv narxi (so'm)", "Qoldiq"], ["Drel", 12.5, 200000, 2]] };
  expect(items(plan(sheets, {}, { usdRate: 12000 }), "crm_products")[0]).toMatchObject({ cost: 150000, costCurrency: "USD", costUsd: 12.5, usdRate: 12000, price: 200000 });
  const without = plan(sheets);
  expect(without.counts.error).toBe(1);
  expect(without.usesUsd).toBe(true);
});

test("mijoz qarzi: mijoz va eski qarz savdosi bir xil summa bilan", () => {
  const result = plan({ Mijozlar: [["F.I.O", "Telefon raqami", "Viloyat", "Qarzi"], ["Aziz Karimov", 901234567, "Самарканд", "250 000"], ["Nodir", "123", "", ""]] });
  const [aziz, nodir] = items(result, "crm_customers");
  expect(aziz).toMatchObject({ name: "Aziz Karimov", phone: "+998 90 123 45 67", debt: 250000, status: "debtor" });
  expect(nodir).toMatchObject({ phone: "", notes: "Telefon: 123", status: "regular" });
  expect(items(result, "crm_sales")).toMatchObject([{ customerId: aziz.id, amount: 250000, debtBalance: 250000, paidAmount: 0, status: "debt" }]);
  expect(items(plan({ Mijozlar: [["Ism", "Qarzi"], ["A", 5]] }, {}, { openingDebts: false }), "crm_sales")).toEqual([]);
});

test("ta'minotchi bir faylda bo'lsa mahsulotga bog'lanadi (varaqlar tartibidan qat'i nazar)", () => {
  const result = plan({ Mahsulotlar: [["Nomi", "Narxi", "Ta'minotchi"], ["Cola", 1000, "Akmal"], ["Fanta", 1000, "Yo'q firma"]], "Ta'minotchilar": [["Nomi", "Telefon"], ["Akmal", "901112233"]] });
  const [akmal] = items(result, "crm_suppliers");
  expect(items(result, "crm_products")).toMatchObject([{ supplierId: akmal.id, supplierName: "Akmal" }, { supplierId: "", supplierName: "Yo'q firma" }]);
});

test("moliya: turi ustuni, takror va qayta yuklash", () => {
  const sheets = { Xarajatlar: [["Sana", "Summa", "Maqsad", "Turi"], ["01.12.2026", 1000, "Ijara", "chiqim"], ["02.12.2026", 500, "Bonus", "kirim"], ["03.12.2026", 0, "Nol", ""]] };
  const result = plan(sheets);
  const entries = items(result, "crm_finance_operations_v1");
  expect(entries.map((entry) => [entry.kind, entry.item.date, entry.item.amount])).toEqual([["chiqim", "2026-12-01", 1000], ["kirim", "2026-12-02", 500]]);
  const finance = { expenses: [entries[0].item], incomes: [entries[1].item] };
  expect(plan(sheets, { finance }).counts).toMatchObject({ new: 0, same: 2, error: 1 });
});

test("CSV: windows-1251, nuqtali vergul, sonlar Amerika qoidasi bilan buzilmaydi", () => {
  const source = "Номи;Нархи;Қолдиқ\nЧой;1.250;2,5\n".replace("Қ", "К").replace("қ", "к");
  const bytes = Uint8Array.from([...source].map((ch) => { const code = ch.charCodeAt(0); return code < 128 ? code : code >= 0x410 && code <= 0x44f ? code - 0x350 : 63; }));
  const { sheets } = readWorkbook(bytes.buffer, "tovarlar.csv");
  const result = buildPlan(sheets, {}, { now: NOW });
  expect(result.results[0].rows[0].values).toMatchObject({ name: "Чой", price: 1250, stock: 2.5 });
});

test("CRM namunasi hamma bo'limni xatosiz o'qiydi; xato qatorlar fayli qayta yuklanadi", () => {
  const { sheets } = readWorkbook(templateWorkbook(), "namuna.xlsx");
  expect(sheets.map((sheet) => sheet.section)).toEqual(["products", "customers", "suppliers", "employees", "ustalar", "incomes", "expenses"]);
  expect(buildPlan(sheets, {}, { now: NOW }).counts).toMatchObject({ new: 7, error: 0 });
  const broken = readWorkbook(book({ Mahsulotlar: [["Nomi", "Narxi", "Qoldiq"], ["A", "abc", 1]] }), "a.xlsx");
  const again = readWorkbook(errorWorkbook(broken.sheets, buildPlan(broken.sheets, {}, { now: NOW })), "xato.xlsx");
  expect(again.sheets[0]).toMatchObject({ section: "products", mapping: { 0: "name", 1: "price", 2: "stock" } });
});

test("sotuv tarixi varaqlari kiritilmaydi, boshqa fayl rad etiladi", () => {
  const { sheets } = readWorkbook(book({ Sotuvlar: [["Mijoz", "Jami"], ["A", 1]], Mijozlar: [["Ism"], ["A"]] }), "a.xlsx");
  expect(sheets.map((sheet) => sheet.section)).toEqual(["", "customers"]);
  expect(() => readWorkbook(new Uint8Array([1, 2, 3]).buffer, "a.pdf")).toThrow(/Excel fayl emas/);
});

test("xodimlar: «F.I.Sh» sarlavhasi ism deb taniladi", () => {
  const result = plan({ Xodimlar: [["F.I.Sh", "Lavozimi", "Telefon", "Oylik"], ["Nodira Aliyeva", "Kassir", "933456789", "4 000 000"]] });
  expect(items(result, "crm_employees")[0]).toMatchObject({ name: "Nodira Aliyeva", role: "Kassir", monthlySalary: 4000000 });
});

test("«Yana qo'shilsin»: bazada bor yozuvlar ikkinchi marta yangi bo'lib qo'shiladi", () => {
  const sheets = {
    Mahsulotlar: [["Mahsulot nomi", "Artikul", "Qoldiq", "Sotuv narxi"], ["Sement", "A1", 5, 60000], ["Sement", "A1", 7, 60000]],
    Mijozlar: [["Ismi", "Telefon", "Qarzi"], ["Anvar", "901234567", 1000]],
    "Ta'minotchilar": [["Nomi", "Telefon"], ["Savdo", "911234567"]],
    Xodimlar: [["Ismi", "Lavozimi"], ["Nodira", "Kassir"]],
    Ustalar: [["Usta ismi", "Soha"], ["Sardor", "Santexnik"]],
    Xarajatlar: [["Sana", "Summa", "Kategoriya", "Izoh"], ["20.12.2026", 500, "Ijara", "x"]],
  };
  const first = plan(sheets);
  const existing = {
    products: items(first, "crm_products"), customers: items(first, "crm_customers"), suppliers: items(first, "crm_suppliers"), employees: items(first, "crm_employees"), ustalar: items(first, "crm_ustalar"),
    finance: { incomes: [], expenses: items(first, "crm_finance_operations_v1").map((entry) => entry.item) },
  };
  expect(plan(sheets, existing).counts).toMatchObject({ new: 0, again: 0 });
  const later = { mode: "again", now: NOW + 60000 };
  const again = plan(sheets, existing, later);
  expect(again.counts).toMatchObject({ new: 6, again: 6, error: 1, update: 0 });
  expect(items(again, "crm_products")).toMatchObject([{ sku: "A1-2", stock: 5 }]);
  expect(items(again, "crm_sales")).toHaveLength(1);
  ["crm_products", "crm_customers", "crm_suppliers", "crm_employees", "crm_ustalar"].forEach((key) => expect(items(again, key)[0].id).not.toBe(items(first, key)[0].id));
  const third = plan(sheets, { ...existing, products: [...existing.products, ...items(again, "crm_products")] }, { mode: "again", now: NOW + 120000 });
  expect(items(third, "crm_products")[0].sku).toBe("A1-3");
});
