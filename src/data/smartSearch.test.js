import { smartMatch, smartFilter, normalizeSearchText } from "./smartSearch";

test("harf tashlab yozish", () => {
  expect(smartMatch("tbe", "Trube")).toBe(true);
  expect(smartMatch("tru", "Trube")).toBe(true);
  expect(smartMatch("smnt", "Sement M400")).toBe(true);
  expect(smartMatch("xyz", "Trube")).toBe(false);
});

test("kirill, apostrof, harf xatosi", () => {
  expect(smartMatch("труба", "Truba")).toBe(true);
  expect(smartMatch("o'tkazgich", "Oʻtkazgich")).toBe(true);
  expect(smartMatch("trbua", "Truba 20mm")).toBe(true);
  expect(normalizeSearchText("  ЎЗБЕК  ")).toBe("o'zbek");
});

test("bir nechta so'z va telefon", () => {
  expect(smartMatch("45 tru", "Truba", "45mm")).toBe(true);
  expect(smartMatch("901234", "+998 90 123 45 67")).toBe(true);
  expect(smartMatch("9099", "+998 90 123 45 67")).toBe(false);
});

test("eng mos natija birinchi", () => {
  const list = ["Kabel tube", "Trube", "Truba belgi"];
  expect(smartFilter(list, "trube", (x) => [x])[0]).toBe("Trube");
  expect(smartFilter(list, "", (x) => [x])).toBe(list);
});

test("taxminiy qidiruv: birinchi harf tovar nomining bosh harfi bo'lishi shart", () => {
  expect(smartMatch("tua", "Turba")).toBe(true);
  expect(smartMatch("tur", "Turba 20mm")).toBe(true);
  expect(smartMatch("asd", "Avtomat signal datchigi")).toBe(true);
  // Harflar bor, lekin nom boshqa harf bilan boshlanadi — chiqmasligi kerak.
  expect(smartMatch("tua", "Avtomat truba ulagich")).toBe(false);
  expect(smartMatch("asd", "Kabel asosiy diod")).toBe(false);
  const list = ["Avtomat truba ulagich", "Turba", "Tutqich ulagich mahkam", "Shtuka"];
  expect(smartFilter(list, "tua", (x) => [x])).toEqual(["Turba", "Tutqich ulagich mahkam"]);
});
