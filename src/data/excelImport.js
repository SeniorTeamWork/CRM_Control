// Excel/CSV faylni CRM yozuvlariga aylantirish (bazaga hech narsa yozmaydi — yozish: supabase/db.js importRecords).
//
//  1. readWorkbook  — faylni o'qiydi, har bir varaq bo'limini va ustunlarini sarlavhadan taniydi.
//  2. buildPlan     — har bir qatorni tekshiradi: yangi / yangilanadi / bazada bor / xato.
//
// Asosiy qoida: noaniq qiymat TAXMIN QILINMAYDI. O'qib bo'lmagan son, formula xatosi yoki takror qator
// "xato" bo'ladi, bazaga yozilmaydi va foydalanuvchiga sababi bilan ko'rsatiladi.
import * as XLSX from "xlsx";
import { normText } from "./productIdentity";
import { uzbekRegions } from "./regions";

export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_ROWS = 30000;

/* ---------------- Matnni solishtirish ---------------- */

const CYRILLIC = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n",
  о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "",
  э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h",
};
// Sarlavha uchun kalit: katta-kichik harf, apostrof, tinish belgisi va kirill/lotin farqi yo'qoladi.
export const headerKey = (value) => String(value ?? "")
  .toLocaleLowerCase("ru-RU")
  .replace(/[а-яёўқғҳ]/g, (letter) => CYRILLIC[letter] ?? letter)
  .replace(/['‘’ʻʼ`´]/g, "")
  .replace(/[^a-z0-9$%№]+/g, " ")
  .trim();
// "Колдик" / "Қолдиқ", "maxsulot" / "mahsulot": q-k va x-h farqi sarlavhada hisobga olinmaydi.
const loose = (key) => key.replace(/q/g, "k").replace(/x/g, "h");
const clean = (value) => String(value ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();

function nearlyEqual(a, b) {
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  const restA = a.slice(i);
  const restB = b.slice(i);
  return restA.slice(1) === restB || restA === restB.slice(1) || restA.slice(1) === restB.slice(1);
}

/* ---------------- Bo'limlar va maydonlar ---------------- */

const field = (key, label, type, names, extra = {}) => ({ key, label, type, names: names.map((name) => loose(headerKey(name))), ...extra });
const NAME = ["ism", "ismi", "fio", "f i o", "f i sh", "fish", "ф и ш", "ism familiya", "ism sharif", "toliq ism", "имя", "фио", "name", "full name", "nomi", "nom"];
const PHONE = field("phone", "Telefon", "phone", ["telefon", "telefon raqami", "tel", "tel raqam", "tel raqami", "raqami", "mobil", "номер телефона", "контакт", "phone", "mijoz telefoni"]);
const ADDRESS = field("address", "Manzil", "text", ["manzil", "manzili", "адрес", "address", "yetkazish manzili"]);
const NOTE = field("notes", "Izoh", "text", ["izoh", "примечание", "комментарий", "note", "notes", "comment", "eslatma"]);
const LAST_NAME = field("lastName", "Familiya", "text", ["familiya", "familiyasi", "фамилия", "last name", "surname"]);

export const IMPORT_SECTIONS = [
  {
    key: "products", label: "Mahsulotlar", storeKey: "crm_products",
    sheet: ["mahsulot", "mahsulotlar", "tovar", "tovarlar", "ombor", "sklad", "товары", "номенклатура", "прайс", "остатки", "products", "catalog", "katalog"],
    fields: [
      field("name", "Mahsulot nomi", "text", ["nomi", "nom", "mahsulot", "mahsulot nomi", "tovar", "tovar nomi", "maxsulot", "maxsulot nomi", "наименование", "наименование товара", "название", "товар", "номенклатура", "name", "product", "product name"], { required: true }),
      field("sku", "Artikul (ID raqami)", "code", ["artikul", "id raqami", "sku", "артикул", "shtrix kod", "shtrixkod", "штрихкод", "штрих код", "barcode", "kod", "kodi", "mahsulot kodi", "tovar kodi", "код", "код товара", "id"]),
      field("category", "Kategoriya", "text", ["kategoriya", "kategoriyasi", "turi", "guruh", "guruhi", "bolim", "категория", "группа", "вид", "category", "group"]),
      field("brand", "Brend", "text", ["brend", "brendi", "marka", "firma", "ishlab chiqaruvchi", "бренд", "марка", "производитель", "фирма", "brand"]),
      field("cost", "Tan narxi", "money", ["tannarx", "tannarxi", "tan narx", "tan narxi", "kirim narxi", "kirim narx", "kelish narxi", "olingan narx", "olish narxi", "xarid narxi", "себестоимость", "закупочная цена", "закуп", "закупка", "цена закупки", "приходная цена", "цена прихода", "cost", "cost price", "purchase price"]),
      field("price", "Sotuv narxi", "money", ["narx", "narxi", "sotuv narxi", "sotish narxi", "sotuv narx", "chakana narx", "chakana narxi", "цена", "цена продажи", "розничная цена", "продажная цена", "розница", "price", "sale price", "sell price"]),
      field("stock", "Qoldiq", "number", ["qoldiq", "qoldigi", "miqdor", "miqdori", "soni", "son", "ombordagi soni", "остаток", "количество", "кол во", "колво", "stock", "qty", "quantity", "balance"]),
      field("minStock", "Minimal qoldiq", "number", ["minimal qoldiq", "min qoldiq", "minimum qoldiq", "минимальный остаток", "мин остаток", "min stock"]),
      field("unit", "O'lchov birligi", "text", ["birlik", "birligi", "olchov", "olchov birligi", "ulchov birligi", "ед", "ед изм", "единица", "единица измерения", "unit"]),
      field("supplier", "Ta'minotchi", "text", ["taminotchi", "taminotchi nomi", "yetkazib beruvchi", "postavshik", "поставщик", "supplier"]),
      field("description", "Tavsif", "text", ["tavsif", "izoh", "описание", "примечание", "description"]),
    ],
  },
  {
    key: "customers", label: "Mijozlar", storeKey: "crm_customers",
    sheet: ["mijoz", "mijozlar", "xaridor", "xaridorlar", "haridorlar", "klient", "клиенты", "покупатели", "контрагенты", "customers", "clients"],
    fields: [
      field("name", "Ism", "text", [...NAME, "mijoz", "mijoz ismi", "mijoz nomi", "xaridor", "klient", "клиент", "покупатель", "контрагент", "customer"], { required: true }),
      LAST_NAME, PHONE,
      field("region", "Hudud", "text", ["hudud", "hududi", "viloyat", "shahar", "tuman", "регион", "область", "город", "region", "city"]),
      ADDRESS,
      field("debt", "Qarzi", "money", ["qarz", "qarzi", "qarzdorlik", "qarz summasi", "qarz qoldigi", "qolgan qarz", "долг", "задолженность", "debt"]),
      field("debtDueDate", "Qarz muddati", "date", ["qarz muddati", "tolov muddati", "muddat", "срок", "срок оплаты", "due date"]),
      field("status", "Holat", "text", ["holat", "holati", "статус", "status"]),
      NOTE,
    ],
  },
  {
    key: "suppliers", label: "Ta'minotchilar", storeKey: "crm_suppliers",
    sheet: ["taminotchi", "taminotchilar", "yetkazib beruvchilar", "postavshik", "поставщики", "поставщик", "suppliers"],
    fields: [
      field("name", "Nomi", "text", [...NAME, "taminotchi", "taminotchi nomi", "yetkazib beruvchi", "firma", "tashkilot", "поставщик", "организация", "компания", "supplier", "company"], { required: true }),
      PHONE, ADDRESS,
      field("debt", "Bizning qarzimiz", "money", ["qarz", "qarzi", "qarzimiz", "bizning qarzimiz", "qarz summasi", "qolgan qarz", "долг", "задолженность", "debt"]),
      NOTE,
    ],
  },
  {
    key: "employees", label: "Xodimlar", storeKey: "crm_employees",
    sheet: ["xodim", "xodimlar", "hodimlar", "ishchilar", "сотрудники", "персонал", "employees", "staff"],
    fields: [
      field("name", "Ism", "text", [...NAME, "xodim", "xodim ismi", "ishchi", "сотрудник", "employee"], { required: true }),
      LAST_NAME,
      field("role", "Lavozim", "text", ["lavozim", "lavozimi", "kasbi", "должность", "position", "role"]),
      PHONE,
      field("email", "Email", "text", ["email", "e mail", "pochta", "elektron pochta", "почта"]),
      field("salary", "Oylik maosh", "money", ["oylik", "oyligi", "oylik maosh", "maosh", "maoshi", "зарплата", "оклад", "salary"]),
    ],
  },
  {
    key: "ustalar", label: "Ustalar", storeKey: "crm_ustalar",
    sheet: ["usta", "ustalar", "ustolar", "мастера", "мастер", "masters"],
    fields: [
      field("name", "Ism", "text", [...NAME, "usta", "usta ismi", "мастер"], { required: true }),
      PHONE,
      field("specialty", "Mutaxassislik", "text", ["mutaxassislik", "mutaxassisligi", "soha", "sohasi", "специальность", "specialty"]),
      field("percentage", "Foiz", "percent", ["foiz", "foizi", "ulushi", "процент", "percent", "%"]),
      field("balance", "Balans", "money", ["balans", "balansi", "баланс", "balance"], { negative: true }),
    ],
  },
  ...[["incomes", "Moliya kirimlari", ["moliya kirimlari", "kirim", "kirimlar", "daromad", "daromadlar", "доход", "доходы", "приход", "incomes"]],
    ["expenses", "Moliya chiqimlari", ["moliya chiqimlari", "chiqim", "chiqimlar", "xarajat", "xarajatlar", "расход", "расходы", "затраты", "expenses"]]].map(([key, label, sheet]) => ({
    key, label, sheet, storeKey: "crm_finance_operations_v1",
    fields: [
      field("amount", "Summa", "money", ["summa", "summasi", "pul", "miqdor", "сумма", "amount", "sum", ...sheet], { required: true }),
      field("category", "Kategoriya", "text", ["kategoriya", "maqsad", "nima uchun", "статья", "категория", "category"]),
      field("date", "Sana", "date", ["sana", "sanasi", "kun", "vaqt", "дата", "date"]),
      field("description", "Izoh", "text", ["izoh", "tavsif", "nomi", "примечание", "комментарий", "описание", "description", "note"]),
      field("employee", "Xodim", "text", ["xodim", "kim", "masul", "сотрудник", "employee"]),
      field("kind", "Kirim yoki chiqim", "text", ["turi", "tur", "operatsiya", "тип", "вид", "type"]),
    ],
  })),
];
export const sectionByKey = (key) => IMPORT_SECTIONS.find((section) => section.key === key) || null;

// Sotuv tarixi va unga bog'liq varaqlar kiritilmaydi: ular qoldiq, qarz va foydani qayta o'zgartirib yuboradi.
const UNSUPPORTED_SHEETS = ["umumiy", "sotuvlar", "sotilgan mahsulotlar", "qarz tolovlari", "qaytarishlar", "band qilinganlar", "qoralamalar", "taminot kirimlari", "taminotchiga qaytarish"];

/* ---------------- Faylni o'qish ---------------- */

const DOLLAR = /\$|usd|dollar|доллар|у\.\s?е/i;
const DOLLAR_FORMAT = /\[\$(\$|USD)|(^|[^[])\$/i;

function decodeCsv(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch { return new TextDecoder("windows-1251").decode(bytes); }
}

const isZip = (bytes) => bytes[0] === 0x50 && bytes[1] === 0x4b;
const isOldXls = (bytes) => bytes[0] === 0xd0 && bytes[1] === 0xcf;

// Varaqdagi to'ldirilgan kataklar. Bo'sh qatorlar tashlanadi, Excel'dagi qator raqami saqlanadi.
function gridOf(sheet) {
  const rows = new Map();
  Object.keys(sheet).forEach((address) => {
    if (address[0] === "!") return;
    const cell = sheet[address];
    const { r, c } = XLSX.utils.decode_cell(address);
    const broken = cell.t === "e" || (cell.f && (cell.v === undefined || cell.v === null));
    if (!broken && (cell.v === undefined || cell.v === null || cell.t === "z" || clean(cell.v) === "")) return;
    if (!rows.has(r)) rows.set(r, {});
    rows.get(r)[c] = { v: cell.v, w: cell.w, z: typeof cell.z === "string" ? cell.z : "", broken: broken ? String(cell.w || "formula") : "" };
  });
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([r, cells]) => ({ row: r + 1, cells }));
}

const cellText = (cell) => {
  if (!cell || cell.broken) return "";
  if (typeof cell.v === "number") {
    // 000123 kabi maxsus formatdagi kod oldidagi nollari bilan olinadi; uzun shtrix-kod 4.78E+12 bo'lib qolmaydi.
    if (/^0+$/.test(cell.z) && cell.w) return clean(cell.w);
    return Number.isInteger(cell.v) ? cell.v.toFixed(0) : String(cell.v);
  }
  if (typeof cell.v === "boolean") return cell.v ? "Ha" : "Yo'q";
  return clean(cell.v);
};

/* ---------------- Ustunlarni tanish ---------------- */

function headerScore(key, names) {
  if (!key) return 0;
  // Birlik va valyuta so'zlari sarlavha ma'nosini o'zgartirmaydi: "Narxi ($)", "Narxi, so'm".
  const bare = loose(key).replace(/\b(usd|dollarda|dollar|som|somda|uzs|sum)\b|[$№]/g, " ").replace(/\s+/g, " ").trim() || loose(key);
  let best = 0;
  names.forEach((name, index) => {
    let score = 0;
    if (bare === name) score = 100 - Math.min(20, index * 0.5);
    else if (name.length >= 4 && ` ${bare} `.includes(` ${name} `)) score = 50 + name.length;
    else if (nearlyEqual(bare, name)) score = 45;
    best = Math.max(best, score);
  });
  return best;
}

// Hisoblangan "Jami" ustunlari hech qaysi maydonga tushmasligi kerak.
const TOTAL_HEADER = /^(jami|umumiy|itogo|vsego|total)\b/;

function matchColumns(section, header) {
  const pairs = [];
  Object.entries(header.cells).forEach(([col, cell]) => {
    const key = headerKey(cellText(cell));
    if (TOTAL_HEADER.test(key)) return;
    section.fields.forEach((item) => {
      const score = headerScore(key, item.names);
      if (score) pairs.push({ col: Number(col), field: item.key, score });
    });
  });
  pairs.sort((a, b) => b.score - a.score || a.col - b.col);
  const mapping = {};
  const used = new Set();
  let total = 0;
  pairs.forEach(({ col, field: key, score }) => {
    if (mapping[col] || used.has(key)) return;
    mapping[col] = key;
    used.add(key);
    total += score;
  });
  return { mapping, total, count: used.size };
}

const sheetScore = (section, name) => {
  const key = loose(headerKey(name));
  const names = section.sheet.map((item) => loose(headerKey(item)));
  if (names.includes(key)) return 200;
  return names.some((item) => ` ${key} `.includes(` ${item} `)) ? 150 : 0;
};

// Ustun valyutasi: sarlavhada yoki katak formatida $ bo'lsa — dollar, aks holda so'm.
function columnCurrency(sheet, headerIndex, col) {
  if (DOLLAR.test(cellText(sheet.rows[headerIndex]?.cells[col]))) return "USD";
  const formats = sheet.rows.slice(headerIndex + 1, headerIndex + 30).map((row) => row.cells[col]).filter((cell) => typeof cell?.v === "number");
  return formats.length && formats.every((cell) => DOLLAR_FORMAT.test(cell.z)) ? "USD" : "UZS";
}

export function configureSheet(sheet, sectionKey, headerIndex) {
  const section = sectionByKey(sectionKey);
  const header = sheet.rows[headerIndex];
  if (!section || !header) return { ...sheet, section: section ? sectionKey : "", headerIndex: headerIndex || 0, mapping: {}, currency: {} };
  const { mapping } = matchColumns(section, header);
  const currency = Object.fromEntries(sheet.columns.map((col) => [col, columnCurrency(sheet, headerIndex, col)]));
  return { ...sheet, section: sectionKey, headerIndex, mapping, currency };
}

export function detectSheet(sheet) {
  if (!sheet.rows.length || UNSUPPORTED_SHEETS.includes(headerKey(sheet.name))) {
    return { ...configureSheet(sheet, "", 0), skipped: sheet.rows.length ? "unsupported" : "empty" };
  }
  let best = null;
  IMPORT_SECTIONS.forEach((section) => {
    const named = sheetScore(section, sheet.name);
    sheet.rows.slice(0, 20).forEach((header, index) => {
      if (index === sheet.rows.length - 1) return;
      const match = matchColumns(section, header);
      const hasRequired = section.fields.filter((item) => item.required).every((item) => Object.values(match.mapping).includes(item.key));
      if (!match.count || (!hasRequired && !named)) return;
      const score = match.total + named + (hasRequired ? 40 : 0);
      if (!best || score > best.score) best = { score, section: section.key, index, named };
    });
  });
  if (!best) return { ...configureSheet(sheet, "", 0), skipped: "unknown" };
  const result = configureSheet(sheet, best.section, best.index);
  // Faqat ism va telefon bor, varaq nomi ham aytmaydi: mijozmi yoki xodimmi — odam tasdiqlashi kerak.
  const generic = Object.values(result.mapping).every((key) => ["name", "phone", "address", "notes", "lastName", "debt"].includes(key));
  return { ...result, uncertain: generic && !best.named, ...(sheet.hidden ? { section: "", skipped: "hidden" } : {}) };
}

export function readWorkbook(buffer, fileName = "") {
  const bytes = new Uint8Array(buffer);
  if (!bytes.length) throw new Error("Fayl bo'sh.");
  if (bytes.length > MAX_FILE_BYTES) throw new Error("Fayl juda katta (20 MB dan oshmasin).");
  const excel = isZip(bytes) || isOldXls(bytes);
  if (!excel && !/\.(csv|txt|tsv)$/i.test(fileName)) throw new Error("Bu Excel fayl emas. .xlsx, .xls yoki .csv fayl tanlang.");
  let workbook;
  try {
    workbook = excel
      ? XLSX.read(bytes, { type: "array", cellNF: true, cellText: true })
      // raw: CSV'dagi "1,250", "01.02.2026" va telefonlar Amerika qoidasi bilan songa aylantirilmasin.
      : XLSX.read(decodeCsv(bytes), { type: "string", raw: true });
  } catch (error) {
    throw new Error(/password|encrypt/i.test(error?.message || "") ? "Fayl parol bilan himoyalangan. Parolni olib tashlab, qayta saqlang." : "Faylni o'qib bo'lmadi. Uni Excel'da ochib, .xlsx qilib qayta saqlang.");
  }
  const baseName = fileName.replace(/\.[^.]+$/, "");
  const date1904 = Boolean(workbook.Workbook?.WBProps?.date1904);
  const sheets = workbook.SheetNames.map((name, index) => {
    const rows = gridOf(workbook.Sheets[name] || {});
    if (rows.length > MAX_ROWS) throw new Error(`"${name}" varag'ida ${rows.length} qator bor. Bir varaqda ${MAX_ROWS} qatordan oshmasin.`);
    const columns = [...new Set(rows.flatMap((row) => Object.keys(row.cells).map(Number)))].sort((a, b) => a - b);
    const generic = /^(sheet|лист|list|varaq)\s*\d*$/i.test(name.trim());
    const detected = detectSheet({ name: generic && workbook.SheetNames.length === 1 && baseName ? baseName : name, rows, columns, date1904, hidden: Boolean(workbook.Workbook?.Sheets?.[index]?.Hidden) });
    return { ...detected, name, id: index };
  });
  if (!sheets.some((sheet) => sheet.rows.length)) throw new Error("Faylda ma'lumot topilmadi.");
  return { fileName, sheets };
}

export const columnTitle = (sheet, col) => cellText(sheet.rows[sheet.headerIndex]?.cells[col]) || `${XLSX.utils.encode_col(col)} ustun`;
export const columnSamples = (sheet, col) => sheet.rows.slice(sheet.headerIndex + 1).map((row) => row.cells[col])
  .filter(Boolean).slice(0, 3).map((cell) => cell.broken || (typeof cell.v === "number" && cell.w && !/E\+/.test(cell.w) ? clean(cell.w) : cellText(cell)));

/* ---------------- Qiymatlarni o'qish ---------------- */

const UNITS = {
  dona: ["dona", "ta", "sht", "shtuk", "shtuka", "pcs", "piece"], metr: ["metr", "m", "meter"], santimetr: ["santimetr", "sm", "cm"],
  millimetr: ["millimetr", "mm"], kilometr: ["kilometr", "km"], kilogramm: ["kilogramm", "kg", "kilo", "kilogram"], gramm: ["gramm", "g", "gr", "gram"],
  milligramm: ["milligramm", "mg"], litr: ["litr", "l", "liter"], millilitr: ["millilitr", "ml"], quti: ["quti"], karobka: ["karobka", "korobka", "kor"],
  paket: ["paket", "pachka", "pach", "upakovka", "up"], qop: ["qop", "meshok"], rulon: ["rulon", "rul"], juft: ["juft", "para"], "to'plam": ["toplam", "komplekt", "kompl", "nabor"],
};
const DECIMAL_UNITS = ["metr", "santimetr", "millimetr", "kilometr", "kilogramm", "gramm", "milligramm", "litr", "millilitr"];
const WEIGHT_UNITS = ["kilogramm", "gramm", "milligramm"];
const unitOf = (value) => {
  const key = headerKey(value);
  return Object.keys(UNITS).find((unit) => UNITS[unit].includes(key)) || "";
};

const bad = (error) => ({ error });
const EMPTY = { empty: true };

// Son: 12500 | "12 500" | "12,500.50" | "12.500,50" | "$12.5" | "12 500 so'm" | "5 kg".
export function parseNumber(cell, { money = false, currency = "UZS", negative = false } = {}) {
  if (!cell) return EMPTY;
  if (cell.broken) return bad(`Excel formulasi xato (${cell.broken})`);
  let detected = currency;
  let unit = "";
  let value = cell.v;
  if (typeof value === "number") {
    if (money && DOLLAR_FORMAT.test(cell.z)) detected = "USD";
  } else {
    const source = clean(value);
    let rest = source;
    if (/^[-–—]+$/.test(rest)) return EMPTY;
    if (money && DOLLAR.test(rest)) { detected = "USD"; rest = rest.replace(/\$|usd|dollar|доллар(ов|а)?|у\.\s?е\.?/gi, ""); }
    else if (money && /so['‘’ʻʼ`]?m|сум|сўм|uzs/i.test(rest)) { detected = "UZS"; rest = rest.replace(/so['‘’ʻʼ`]?m|сум|сўм|uzs/gi, ""); }
    if (!money) {
      const suffix = rest.match(/^(.*\d)\s*([\p{L}'‘’ʻʼ`]+)\.?$/u);
      if (suffix) {
        unit = unitOf(suffix[2]);
        if (!unit) return bad(`"${source}" — son emas`);
        rest = suffix[1];
      }
    }
    rest = rest.trim().replace(/^[−–—]/, "-").replace(/(\d)['’](?=\d{3})/g, "$1 ");
    const minus = rest.startsWith("-");
    if (minus) rest = rest.slice(1).trim();
    if (/ /.test(rest)) {
      if (!/^\d{1,3}( \d{3})+([.,]\d+)?$/.test(rest)) return bad(`"${source}" — son emas`);
      rest = rest.replace(/ /g, "");
      if (/[.,]/.test(rest)) rest = rest.replace(",", ".");
      value = Number(rest);
    } else if (/^\d+$/.test(rest)) value = Number(rest);
    else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(rest) || /^\d{1,3}(,\d{3}){2,}$/.test(rest)) value = Number(rest.replace(/,/g, ""));
    else if (/^\d{1,3}(\.\d{3})+,\d+$/.test(rest) || /^\d{1,3}(\.\d{3}){2,}$/.test(rest)) value = Number(rest.replace(/\./g, "").replace(",", "."));
    else if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(rest)) {
      // "1.250": so'mda bu ming ikki yuz ellik; dollar yoki miqdorda 1,25 ham bo'lishi mumkin — taxmin qilinmaydi.
      if (!money || detected === "USD") return bad(`"${source}" noaniq: ${rest.replace(/[.,]/, "")} yoki ${Number(rest.replace(",", "."))}? Excel'da sonni aniq yozing`);
      value = Number(rest.replace(/[.,]/, ""));
    } else if (/^\d+[.,]\d+$/.test(rest)) value = Number(rest.replace(",", "."));
    else return bad(`"${source}" — son emas`);
    if (minus) value = -value;
  }
  if (typeof value !== "number" || !Number.isFinite(value)) return bad("Son emas");
  if (value < 0 && !negative) return bad(`Manfiy son (${value})`);
  if (Math.abs(value) > 1e14) return bad(`Son juda katta (${value})`);
  // Excel'dagi 0.1+0.2 = 0.30000000000000004 kabi dumlar olib tashlanadi.
  return { value: Number(value.toPrecision(14)), currency: detected, unit };
}

const pad = (n) => String(n).padStart(2, "0");
const validDay = (y, m, d) => y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

export function parseDay(cell, date1904 = false) {
  if (!cell) return EMPTY;
  if (cell.broken) return bad(`Excel formulasi xato (${cell.broken})`);
  let parts = null;
  if (typeof cell.v === "number") {
    const code = XLSX.SSF.parse_date_code(cell.v + (date1904 ? 1462 : 0));
    if (code) parts = [code.y, code.m, code.d];
  } else {
    const source = clean(cell.v);
    const iso = source.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})(\D|$)/);
    const local = source.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4}|\d{2})(\D|$)/);
    if (iso) parts = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
    else if (local) parts = [Number(local[3]) + (local[3].length === 2 ? 2000 : 0), Number(local[2]), Number(local[1])];
  }
  if (!parts || !validDay(...parts)) return bad(`"${cell.w || cell.v}" — sana emas (kun.oy.yil ko'rinishida yozing)`);
  return { value: `${parts[0]}-${pad(parts[1])}-${pad(parts[2])}` };
}

export const phoneKey = (value) => String(value || "").replace(/\D/g, "").slice(-9);

export function parsePhone(cell) {
  const source = cellText(cell);
  if (!source) return EMPTY;
  const [first, ...others] = source.split(/[,;/\n]| {2,}/).map((part) => part.trim()).filter(Boolean);
  const digits = String(first || "").replace(/\D/g, "");
  const local = digits.length === 9 ? digits : digits.length === 12 && digits.startsWith("998") ? digits.slice(3) : "";
  let value = "";
  if (local) value = `+998 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5, 7)} ${local.slice(7)}`;
  else if (/^\+/.test(first || "") && !digits.startsWith("998") && digits.length >= 10 && digits.length <= 15) value = `+${digits}`;
  if (!value) return { value: "", unread: source };
  return { value, extra: others.join(", ") };
}

const regionOf = (value) => {
  const key = headerKey(value).replace(/\b(viloyati|viloyat|vil|oblast|obl|sh|shahri|shahar)\b/g, "").trim();
  if (!key) return value;
  const matches = uzbekRegions.filter((region) => headerKey(region).startsWith(key));
  return matches.length === 1 ? matches[0] : value;
};

/* ---------------- Qatorlarni yozuvga aylantirish ---------------- */

const TOTAL_ROW = /^(jami|umumiy|itogo|vsego|total)( (summa|soni|qoldiq|tovar|mahsulot|mijoz|qarz)\w*)?$/;
const stockStatus = (stock, min) => (stock <= 0 ? "out" : stock < min ? "low" : "active");
const personName = (value) => normText(value).replace(/\s+/g, " ");

// Qatordagi biriktirilgan ustunlarni o'qiydi: { values, errors, warnings, currencies }.
function readRow(sheet, section, row, usdRate) {
  const out = { values: {}, errors: [], warnings: [], currencies: {}, raw: {}, unit: "" };
  Object.entries(sheet.mapping).forEach(([col, key]) => {
    const spec = section.fields.find((item) => item.key === key);
    const cell = row.cells[col];
    if (!spec || !cell) return;
    if (cell.broken) { out.errors.push(`${spec.label}: Excel formulasi xato (${cell.broken})`); return; }
    let result;
    if (spec.type === "text" || spec.type === "code") result = { value: cellText(cell) };
    else if (spec.type === "phone") {
      result = parsePhone(cell);
      if (result.unread) { out.warnings.push(`Telefon to'liq emas: "${result.unread}" — izohga yozildi`); out.phoneNote = `Telefon: ${result.unread}`; result = EMPTY; }
      else if (result.extra) { out.phoneNote = `Qo'shimcha telefon: ${result.extra}`; }
    } else if (spec.type === "date") result = parseDay(cell, sheet.date1904);
    else if (spec.type === "percent") {
      result = parseNumber(typeof cell.v === "string" ? { ...cell, v: cell.v.replace("%", "") } : cell);
      if (result.value !== undefined && typeof cell.v === "number" && cell.z.includes("%")) result = { value: Number((result.value * 100).toPrecision(12)) };
      if (result.value > 100) result = bad(`${result.value}% — 100 dan katta`);
    } else {
      result = parseNumber(cell, { money: spec.type === "money", currency: sheet.currency[col] || "UZS", negative: spec.negative });
      if (spec.type === "money" && result.value !== undefined) {
        out.currencies[key] = result.currency;
        out.raw[key] = result.value;
        if (result.currency === "USD") {
          if (!(usdRate > 0)) result = bad("dollar kursi kiritilmagan");
          else result = { value: Math.round(result.value * usdRate) };
        } else result = { value: Math.round(result.value) };
      }
      if (result.unit) out.unit = result.unit;
    }
    if (result.error) out.errors.push(`${spec.label}: ${result.error}`);
    else if (!result.empty && result.value !== "") out.values[key] = result.value;
  });
  return out;
}

function peopleIndex(list) {
  const byName = new Map();
  const byPhone = new Map();
  const add = (item, tag) => {
    const entry = { item, tag, name: personName([item.name, item.lastName].filter(Boolean).join(" ")), phone: phoneKey(item.phone).length === 9 ? phoneKey(item.phone) : "" };
    if (!byName.has(entry.name)) byName.set(entry.name, []);
    byName.get(entry.name).push(entry);
    if (entry.phone && !byPhone.has(entry.phone)) byPhone.set(entry.phone, entry);
  };
  list.forEach((item) => add(item, null));
  return {
    add,
    // Bir odam: ismi bir xil va telefoni bir xil (yoki birida telefon yo'q).
    find: (name, phone) => {
      const key = phoneKey(phone).length === 9 ? phoneKey(phone) : "";
      const same = byName.get(personName(name)) || [];
      return same.find((entry) => entry.phone === key) || same.find((entry) => !entry.phone || !key) || null;
    },
    phoneOwner: (phone) => (phoneKey(phone).length === 9 ? byPhone.get(phoneKey(phone)) : null),
  };
}

function productIndex(list) {
  const bySku = new Map();
  const byName = new Map();
  const key = (name, brand) => `${personName(name)}|${normText(brand)}`;
  const add = (item, tag) => {
    const entry = { item, tag };
    if (normText(item.sku) && !bySku.has(normText(item.sku))) bySku.set(normText(item.sku), entry);
    if (!byName.has(personName(item.name))) byName.set(personName(item.name), []);
    byName.get(personName(item.name)).push(entry);
  };
  list.forEach((item) => add(item, null));
  return {
    add,
    sku: (sku) => (normText(sku) ? bySku.get(normText(sku)) : null) || null,
    // Excel'da brend yozilmagan bo'lsa, faqat nomi bitta mahsulotga mos kelganda shu mahsulot deb olinadi.
    named: (name, brand) => {
      const same = byName.get(personName(name)) || [];
      const exact = same.find((entry) => key(entry.item.name, entry.item.brand) === key(name, brand));
      if (exact) return { entry: exact };
      if (!normText(brand) && same.length === 1) return { entry: same[0] };
      return { entry: null, ambiguous: !normText(brand) && same.length > 1 };
    },
  };
}

const sameValue = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
const patchOf = (old, changes) => Object.fromEntries(Object.entries(changes).filter(([key, value]) => value !== undefined && !sameValue(old[key], value)));

// sheets — readWorkbook natijasi (foydalanuvchi tuzatgan bo'lishi mumkin).
// existing — bazadagi ro'yxatlar: { products, customers, suppliers, employees, ustalar, finance: { incomes, expenses } }
// options.mode — bazada bor yozuv: "skip" (tegilmaydi) | "update" (Excel'dagi bilan yangilanadi) | "add" (update + qoldiq qo'shiladi)
//   | "again" (bazada bo'lsa ham yana yangi yozuv bo'lib qo'shiladi)
export function buildPlan(sheets, existing, options = {}) {
  const { mode = "skip", usdRate = 0, openingDebts = true, now = Date.now(), today = new Date(now).toISOString().slice(0, 10) } = options;
  const debtDate = options.debtDate || today;
  const createdAt = new Date(now).toISOString();
  const arr = (value) => (Array.isArray(value) ? value : []);
  const index = {
    products: productIndex(arr(existing.products)),
    customers: peopleIndex(arr(existing.customers)),
    suppliers: peopleIndex(arr(existing.suppliers)),
    employees: peopleIndex(arr(existing.employees)),
    ustalar: peopleIndex(arr(existing.ustalar)),
  };
  const financeSeen = new Map();
  const financeKey = (kind, item) => [kind, item.date, item.amount, normText(item.category), normText(item.description)].join("|");
  ["incomes", "expenses"].forEach((kind) => arr(existing.finance?.[kind]).forEach((item) => financeSeen.set(financeKey(kind, { ...item, date: String(item.date || "").slice(0, 10) }), "db")));

  // Raqamli id'lar o'tmishdagi millisekundlardan olinadi: keyin qo'shiladigan yozuv (Date.now()) bilan to'qnashmaydi.
  const usedIds = new Set(["customers", "suppliers", "ustalar"].flatMap((key) => arr(existing[key]).map((item) => String(item.id))));
  let cursor = now;
  const numericId = () => { do { cursor -= 1; } while (usedIds.has(String(cursor))); usedIds.add(String(cursor)); return cursor; };
  let employeeId = Math.max(0, ...arr(existing.employees).map((item) => Number(item.id) || 0));
  let serial = 0;
  const usedSkus = new Set(arr(existing.products).map((item) => normText(item.sku)));
  const nextSku = () => { let sku; do { serial += 1; sku = `XLS-${String(now).slice(-6)}-${serial}`; } while (usedSkus.has(normText(sku))); return sku; };
  // Takror qo'shilgan mahsulot asl artikulni olmaydi (kassada ikkisi adashmasin): A1 → A1-2.
  const freeSku = (sku) => {
    let free = sku;
    for (let n = 2; usedSkus.has(normText(free)); n += 1) free = `${sku}-${n}`;
    usedSkus.add(normText(free));
    return free;
  };

  const seenExisting = new Map();
  const groups = {};
  const push = (storeKey, type, entry) => { (groups[storeKey] ||= { key: storeKey, inserts: [], updates: [] })[type].push(entry); };
  const order = ["suppliers", "customers", "employees", "ustalar", "products", "incomes", "expenses"];
  const results = [];

  const build = {
    products: (r, out) => {
      const v = r.values;
      const has = (key) => v[key] !== undefined;
      const mapped = Object.values(out.sheet.mapping);
      const numeric = ["price", "cost", "stock"];
      if (numeric.some((key) => mapped.includes(key)) && !numeric.some(has) && !r.errors.length) return r.errors.push("Narx, tan narx va qoldiq bo'sh (guruh sarlavhasi bo'lishi mumkin)");
      const bySku = index.products.sku(v.sku);
      const byName = index.products.named(v.name, v.brand);
      let match = null;
      if (bySku) {
        const same = personName(bySku.item.name) === personName(v.name) && (!normText(v.brand) || !normText(bySku.item.brand) || normText(bySku.item.brand) === normText(v.brand));
        if (!same) return r.errors.push(`"${v.sku}" artikuli "${bySku.item.name}" mahsulotiga berilgan${bySku.tag ? ` (${bySku.tag}-qator)` : ""}`);
        match = bySku;
      } else if (byName.ambiguous) return r.errors.push("Bu nomli bir nechta mahsulot bor — brend yoki artikulini yozing");
      else match = byName.entry;
      if (match?.tag) return r.errors.push(`Takror: shu mahsulot ${match.tag}-qatorda bor`);

      const copying = Boolean(match) && out.copy(match.item);
      if (r.errors.length) return undefined;
      const old = copying ? null : match?.item;
      const unitText = v.unit || r.unit;
      const unit = unitText ? unitOf(unitText) || normText(unitText) : old?.measurementUnit || "dona";
      if (has("stock") && !DECIMAL_UNITS.includes(unit) && !Number.isInteger(v.stock)) return r.errors.push(`Qoldiq ${v.stock} ${unit} — butun son bo'lishi kerak`);
      const supplier = v.supplier ? index.suppliers.find(v.supplier, "")?.item : null;
      if (v.supplier && !supplier) r.warnings.push(`"${v.supplier}" ta'minotchilar ro'yxatida yo'q — faqat nomi yoziladi`);
      const price = has("price") ? v.price : undefined;
      const cost = has("cost") ? v.cost : undefined;
      if (!old && price === undefined) r.warnings.push("Sotuv narxi yo'q — 0 yoziladi");
      if (price !== undefined && cost !== undefined && price > 0 && price < cost) r.warnings.push("Sotuv narxi tan narxidan past");
      const shared = {
        category: v.category, brand: v.brand, price, cost, minStock: v.minStock, description: v.description,
        ...(unitText ? { measurementUnit: unit, measurementType: WEIGHT_UNITS.includes(unit) ? "weight" : "count" } : {}),
        ...(v.supplier ? { supplierId: supplier?.id ?? "", supplierName: supplier?.name || v.supplier } : {}),
        ...(cost !== undefined ? (r.currencies.cost === "USD"
          ? { costCurrency: "USD", costUsd: Math.round(r.raw.cost * 100) / 100, usdRate }
          : { costCurrency: "UZS", costUsd: 0, usdRate: 0 }) : {}),
      };
      if (old) {
        const stock = has("stock") ? (mode === "add" ? Number(((Number(old.stock) || 0) + v.stock).toPrecision(14)) : v.stock) : undefined;
        if (stock !== undefined && stock < (Number(old.defectiveStock) || 0)) return r.errors.push(`Qoldiq (${stock}) brak sonidan (${old.defectiveStock}) kam`);
        const changes = { ...shared, stock };
        const finalStock = stock ?? (Number(old.stock) || 0);
        if (stock !== undefined || v.minStock !== undefined) changes.status = stockStatus(finalStock - (Number(old.defectiveStock) || 0), v.minStock || Number(old.minStock) || 10);
        // Narx kiritilmagan eski yozuvda costCurrency bo'lmasa, uni qo'shishning o'zi o'zgarish hisoblanmaydi.
        if (sameValue(old.cost, cost) && !old.costCurrency && changes.costCurrency === "UZS") { delete changes.costCurrency; delete changes.costUsd; delete changes.usdRate; }
        return out.existing(old, changes);
      }
      const stock = v.stock ?? 0;
      return out.created({
        id: `${now}-xls-${(serial += 1)}`, name: v.name, shortName: "", packaging: "", extraMeasurement: "", extraMeasurementValue: 0,
        measurementType: "count", measurementUnit: "dona", supplierId: "", supplierName: "", costCurrency: "UZS", costUsd: 0, usdRate: 0,
        ...Object.fromEntries(Object.entries(shared).filter(([, value]) => value !== undefined)),
        brand: v.brand || "", category: v.category || "Boshqa", description: v.description || "", price: price ?? 0, cost: cost ?? 0,
        sku: v.sku || match?.item.sku ? freeSku(v.sku || match.item.sku) : nextSku(), stock, defectiveStock: 0, defects: [], status: stockStatus(stock, v.minStock || 10), createdAt,
      });
    },
    customers: (r, out) => {
      const v = r.values;
      const name = [v.name, v.lastName].filter(Boolean).join(" ");
      const match = index.customers.find(name, v.phone);
      if (match?.tag) return r.errors.push(`Takror: shu mijoz ${match.tag}-qatorda bor`);
      const region = v.region ? regionOf(v.region) : undefined;
      const notes = [v.notes, r.phoneNote].filter(Boolean).join(" · ") || undefined;
      const copying = Boolean(match) && out.copy(match.item);
      if (r.errors.length) return undefined;
      if (match && !copying) {
        if (v.debt !== undefined && v.debt !== Number(match.item.debt || 0)) r.warnings.push("Mavjud mijozning qarzi o'zgartirilmaydi");
        return out.existing(match.item, { phone: v.phone, region, address: v.address, notes });
      }
      const owner = index.customers.phoneOwner(v.phone);
      if (owner && !copying) r.warnings.push(`Telefon "${owner.item.name}" bilan bir xil`);
      const debt = v.debt || 0;
      const statusKey = headerKey(v.status);
      const customer = {
        id: numericId(), createdAt, name, phone: v.phone || "", region: region || "", ...(v.address ? { address: v.address } : {}), ...(notes ? { notes } : {}),
        status: statusKey === "vip" ? "vip" : debt > 0 ? "debtor" : ["active", "faol", "aktivniy"].includes(statusKey) ? "active" : "regular",
        purchases: 0, spent: 0, debt, lastPurchase: "Hali xarid qilmadi",
      };
      if (debt > 0 && openingDebts) {
        // Qarzdorlik bo'limi, mijoz profili va to'lov qabul qilish qarzni savdolardan oladi: eski qarz ochilish yozuvi bo'ladi.
        serial += 1;
        out.after = () => push("crm_sales", "inserts", { row: r.row, sheet: out.sheet.name, item: {
          id: `S-ESKI-${now}-${serial}`, receiptNumber: `ESKI-QARZ-${String(now).slice(-6)}-${customer.id % 1000000}`, customerId: customer.id, customer: name, customerName: name, customerPhone: customer.phone,
          employeeId: null, amount: debt, subtotal: debt, discountPercent: 0, discountAmount: 0, paidAmount: 0, initialPaidAmount: 0, debtBalance: debt,
          debtDueDate: v.debtDueDate || "", status: "debt", payment: "Qarz", deliveryAddress: "", deliveryAddresses: [], date: `${debtDate}T07:00:00.000Z`,
          items: [], products: 0, productIds: [], openingDebt: true, note: "Excel'dan ko'chirilgan eski qarz",
        } });
      }
      return out.created(customer);
    },
    suppliers: (r, out) => {
      const v = r.values;
      const match = index.suppliers.find(v.name, v.phone);
      if (match?.tag) return r.errors.push(`Takror: shu ta'minotchi ${match.tag}-qatorda bor`);
      const notes = [v.notes, r.phoneNote].filter(Boolean).join(" · ") || undefined;
      const copying = Boolean(match) && out.copy(match.item);
      if (r.errors.length) return undefined;
      if (match && !copying) {
        if (v.debt !== undefined && v.debt !== Number(match.item.debt || 0)) r.warnings.push("Mavjud ta'minotchi qarzi o'zgartirilmaydi");
        return out.existing(match.item, { phone: v.phone, address: v.address, notes });
      }
      return out.created({ id: numericId(), name: v.name, phone: v.phone || "", address: v.address || "", ...(notes ? { notes } : {}), status: "active", products: 0, purchases: 0, debt: v.debt || 0, lastOrder: "", createdAt });
    },
    employees: (r, out) => {
      const v = r.values;
      const match = index.employees.find([v.name, v.lastName].filter(Boolean).join(" "), v.phone);
      if (match?.tag) return r.errors.push(`Takror: shu xodim ${match.tag}-qatorda bor`);
      const shared = { role: v.role, phone: v.phone, email: v.email, monthlySalary: v.salary };
      if (match && !out.copy(match.item)) return out.existing(match.item, shared);
      if (r.errors.length) return undefined;
      employeeId += 1;
      return out.created({
        id: employeeId, name: v.name, ...(v.lastName ? { lastName: v.lastName } : {}), role: v.role || "Xodim", phone: v.phone || "", ...(v.email ? { email: v.email } : {}),
        ...(v.salary !== undefined ? { monthlySalary: v.salary } : {}), avatar: v.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase(),
        sales: 0, revenue: 0, status: "active", lastActive: "—", createdAt, permissions: [],
      });
    },
    ustalar: (r, out) => {
      const v = r.values;
      const match = index.ustalar.find(v.name, v.phone);
      if (match?.tag) return r.errors.push(`Takror: shu usta ${match.tag}-qatorda bor`);
      if (match && !out.copy(match.item)) return out.existing(match.item, { phone: v.phone, specialty: v.specialty, percentage: v.percentage, balance: v.balance });
      if (r.errors.length) return undefined;
      return out.created({ id: numericId(), name: v.name, phone: v.phone || "", specialty: v.specialty || "—", percentage: v.percentage ?? 30, balance: v.balance ?? 0, status: "active", rating: 5, completedWorks: 0 });
    },
    finance: (r, out) => {
      const v = r.values;
      if (!v.amount) return r.errors.push("Summa: 0 dan katta bo'lishi kerak");
      let kind = out.section.key;
      if (v.kind) {
        const text = headerKey(v.kind);
        if (/^(kirim|daromad|prixod|doxod|income)/.test(text)) kind = "incomes";
        else if (/^(chiqim|xarajat|rasxod|expense)/.test(text)) kind = "expenses";
        else return r.errors.push(`Turi "${v.kind}" — kirim yoki chiqim bo'lishi kerak`);
      }
      if (!v.date) r.warnings.push("Sana yo'q — bugungi sana yoziladi");
      const item = { category: v.category || "Boshqa", amount: v.amount, date: v.date || today, employee: v.employee || "Admin", description: v.description || "Izohsiz" };
      const key = financeKey(kind, item);
      if (financeSeen.get(key) === "db") {
        if (mode !== "again") return out.present();
        out.again();
      }
      // Bir kunda bir xil summali ikki to'lov haqiqatda bo'lishi mumkin: kiritiladi, lekin ogohlantiriladi.
      else if (financeSeen.has(key)) r.warnings.push(`${financeSeen.get(key)}-qator bilan bir xil — ikkalasi ham kiritiladi`);
      else financeSeen.set(key, r.row);
      out.label = kind === "incomes" ? "Kirim" : "Chiqim";
      return out.created(item, { kind: kind === "incomes" ? "kirim" : "chiqim", item });
    },
  };

  sheets.filter((sheet) => sheet.section).slice().sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section)).forEach((sheet) => {
    const section = sectionByKey(sheet.section);
    const isFinance = section.storeKey === "crm_finance_operations_v1";
    const mapped = Object.values(sheet.mapping);
    const missing = section.fields.filter((item) => item.required && !mapped.includes(item.key)).map((item) => item.label);
    const result = { id: sheet.id, sheet: sheet.name, section: section.key, label: section.label, missing, rows: [], ignoredTotals: 0, notices: [] };
    results.push(result);
    if (missing.length) return;
    const required = section.fields.find((item) => item.required);

    sheet.rows.slice(sheet.headerIndex + 1).forEach((source) => {
      const r = { row: source.row, ...readRow(sheet, section, source, usdRate) };
      // "Jami" qatori odatda birinchi ustunda, nom ustunidan tashqarida ham turishi mumkin.
      const texts = Object.values(source.cells).filter((cell) => typeof cell.v === "string").map((cell) => headerKey(cell.v));
      if (texts.length && texts.every((text) => TOTAL_ROW.test(text) || !text)) { result.ignoredTotals += 1; return; }
      if (!Object.keys(r.values).length && !r.errors.length && !r.phoneNote) return;
      const entry = { row: source.row, status: "error", errors: r.errors, warnings: r.warnings, values: r.values, source, changes: null };
      result.rows.push(entry);
      if (r.values[required.key] === undefined && !r.errors.some((message) => message.startsWith(`${required.label}:`))) r.errors.push(`${required.label} yo'q`);
      if (r.errors.length) return;
      const out = {
        sheet, section, after: null,
        created: (item, record) => {
          entry.status = "new";
          entry.item = item;
          if (!isFinance) index[section.key].add(item, source.row);
          push(section.storeKey, "inserts", { row: source.row, sheet: sheet.name, item: record || item });
        },
        present: () => { entry.status = "same"; },
        again: () => { entry.again = true; },
        // "again" rejimi: bazadagi yozuvga tegilmaydi, yoniga yangisi qo'shiladi. Fayl ichidagi takror baribir xato.
        copy: (old) => {
          if (mode !== "again") return false;
          if (seenExisting.has(old)) r.errors.push(`Takror: shu yozuv ${seenExisting.get(old)}-qatorda bor`);
          else { seenExisting.set(old, source.row); entry.again = true; }
          return true;
        },
        existing: (old, changes) => {
          entry.item = old;
          // Shu yozuvga ikkinchi qator ham tushsa, u takror bo'ladi.
          if (seenExisting.has(old)) { r.errors.push(`Takror: shu yozuv ${seenExisting.get(old)}-qatorda bor`); return; }
          seenExisting.set(old, source.row);
          const patch = patchOf(old, changes);
          if (mode === "skip") { entry.status = "skip"; return; }
          if (!Object.keys(patch).length) { entry.status = "same"; return; }
          entry.status = "update";
          entry.changes = Object.fromEntries(Object.keys(patch).map((key) => [key, [old[key], patch[key]]]));
          push(section.storeKey, "updates", { row: source.row, sheet: sheet.name, item: { ...old, ...patch } });
        },
      };
      (isFinance ? build.finance : build[section.key])(r, out);
      if (r.errors.length) entry.status = "error";
      else if (entry.status === "new") out.after?.();
      if (out.label) entry.kind = out.label;
    });

    // Butun ustun shubhali bo'lsa (narxlar so'mda juda kichik), bu odatda dollar narxlari.
    if (section.key === "products") {
      ["price", "cost"].forEach((key) => {
        const col = Object.keys(sheet.mapping).find((item) => sheet.mapping[item] === key);
        const values = result.rows.map((row) => row.values[key]).filter((value) => value > 0);
        if (col !== undefined && sheet.currency[col] !== "USD" && values.length && values.filter((value) => value < 500).length > values.length / 2) {
          result.notices.push(`${key === "price" ? "Sotuv narxi" : "Tan narxi"} so'mda juda kichik ko'rinmoqda. Dollarda bo'lsa, ustun valyutasini $ qiling.`);
        }
      });
    }
  });

  const count = (status) => results.reduce((sum, result) => sum + result.rows.filter((row) => row.status === status).length, 0);
  const storeOrder = ["crm_suppliers", "crm_customers", "crm_employees", "crm_ustalar", "crm_products", "crm_sales", "crm_finance_operations_v1"];
  return {
    results: results.sort((a, b) => a.id - b.id),
    groups: storeOrder.map((key) => groups[key]).filter(Boolean),
    counts: { new: count("new"), update: count("update"), same: count("same"), skip: count("skip"), error: count("error"), again: results.reduce((sum, result) => sum + result.rows.filter((row) => row.again && row.status === "new").length, 0) },
    usesUsd: sheets.some((sheet) => sheet.section && Object.entries(sheet.mapping).some(([col, key]) => sheet.currency[col] === "USD" && sectionByKey(sheet.section).fields.find((item) => item.key === key)?.type === "money"))
      || results.some((result) => result.rows.some((row) => row.errors.some((message) => message.includes("dollar kursi")))),
    hasDebts: results.some((result) => result.section === "customers" && result.rows.some((row) => row.status === "new" && row.item?.debt > 0)),
  };
}

// Nazorat yig'indisi: foydalanuvchi buni Excel'dagi "Jami" bilan solishtiradi.
export function controlTotals(result) {
  const rows = result.rows.filter((row) => row.status !== "error");
  const sum = (pick) => Number(rows.reduce((total, row) => total + (Number(pick(row.values)) || 0), 0).toPrecision(14));
  if (result.section === "products") return [["Qoldiq jami", sum((v) => v.stock), "number"], ["Tan narxda qiymati", sum((v) => (v.stock || 0) * (v.cost || 0)), "money"]];
  if (result.section === "customers" || result.section === "suppliers") return [["Qarz jami", sum((v) => v.debt), "money"]];
  if (result.section === "incomes" || result.section === "expenses") return [["Summa jami", sum((v) => v.amount), "money"]];
  return [];
}

/* ---------------- Yuklab olinadigan fayllar ---------------- */

const toBytes = (workbook) => XLSX.write(workbook, { bookType: "xlsx", type: "array" });

// Xato qatorlar: asl ustunlari bilan, sababi oxirgi ustunda. Tuzatib, shu faylning o'zini qayta yuklash mumkin.
export function errorWorkbook(sheets, plan, failures = []) {
  const workbook = XLSX.utils.book_new();
  plan.results.forEach((result) => {
    const sheet = sheets.find((item) => item.id === result.id);
    const failed = new Map(failures.filter((item) => item.sheet === result.sheet).map((item) => [item.row, item.message]));
    const rows = result.rows.filter((row) => row.status === "error" || failed.has(row.row));
    if (!rows.length) return;
    const value = (cell) => (!cell ? "" : cell.broken || (typeof cell.v === "number" && /[dmyhs]/i.test(cell.z.replace(/\[[^\]]*\]|"[^"]*"/g, "")) && cell.z !== "General" ? cell.w : cell.v));
    const table = [
      [...sheet.columns.map((col) => columnTitle(sheet, col)), "Excel qatori", "Xato sababi"],
      ...rows.map((row) => [...sheet.columns.map((col) => value(row.source.cells[col])), row.row, failed.get(row.row) || row.errors.join("; ")]),
    ];
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(table), result.sheet.slice(0, 31));
  });
  return workbook.SheetNames.length ? toBytes(workbook) : null;
}

export function templateWorkbook() {
  const samples = {
    products: ["Shampun 400 ml", "SH-400", "Maishiy kimyo", "Dove", 32000, 45000, 24, 5, "dona", "Akmal Savdo", ""],
    customers: ["Aziz", "Karimov", "+998 90 123 45 67", "Samarqand", "Registon ko'chasi 1", 250000, "31.01.2027", "", ""],
    suppliers: ["Akmal Savdo", "+998 91 234 56 78", "Toshkent, Sergeli", 0, ""],
    employees: ["Nodira", "Aliyeva", "Kassir", "+998 93 345 67 89", "", 4000000],
    ustalar: ["Sardor", "+998 94 456 78 90", "Santexnik", 30, 0],
    incomes: [500000, "Boshqa daromad", "15.12.2026", "Ijara", "Admin", "kirim"],
    expenses: [1200000, "Ijara", "01.12.2026", "Dekabr ijarasi", "Admin", "chiqim"],
  };
  const workbook = XLSX.utils.book_new();
  IMPORT_SECTIONS.forEach((section) => {
    const sheet = XLSX.utils.aoa_to_sheet([section.fields.map((item) => item.label), samples[section.key]]);
    sheet["!cols"] = section.fields.map((item) => ({ wch: Math.max(14, item.label.length + 3) }));
    XLSX.utils.book_append_sheet(workbook, sheet, section.label);
  });
  return toBytes(workbook);
}
