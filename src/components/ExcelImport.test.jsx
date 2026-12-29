import { act } from "react";
import { createRoot } from "react-dom/client";
import * as XLSX from "xlsx";
import ExcelImport from "./ExcelImport";

jest.mock("../context/LanguageContext", () => ({ useLanguage: () => ({}) }));
jest.mock("../context/ToastContext", () => ({ useToast: () => ({ success: () => {}, error: () => {} }) }));
jest.mock("../supabase/db", () => ({ getData: (key, fallback) => fallback, useDataVersion: () => 0, importRecords: jest.fn(), prepareImport: jest.fn() }));

test("varaq yopiq turadi, «Ochish» bosilganda ochiladi va qayta yopiladi", async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => root.render(<ExcelImport />));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["Mahsulot nomi", "Artikul", "Qoldiq", "Sotuv narxi"], ["Sement", "A1", 5, 60000], ["Gips", "A2", -3, 45000]]), "Mahsulotlar");
  const bytes = XLSX.write(workbook, { type: "array", bookType: "xlsx" });
  const input = host.querySelector("input[type=file]");
  Object.defineProperty(input, "files", { value: [{ name: "a.xlsx", arrayBuffer: async () => bytes }] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); });

  const press = async (label) => act(async () => [...host.querySelectorAll("button")].find((button) => button.textContent === label).click());
  const counts = () => host.querySelector(".xi-counts").textContent;
  // Varaqlar ro'yxati ham yopiq turadi.
  expect(host.querySelector(".xi-pick")).toBeNull();
  await act(async () => host.querySelector(".xi-list-head .xi-toggle").click());

  const toggle = () => host.querySelector(".xi-card:not(.xi-list-head) .xi-toggle");
  expect(host.querySelector(".xi-columns")).toBeNull();
  expect(host.querySelector(".xi-card:not(.xi-list-head) .xi-sheet-name").textContent).toMatch(/Yangi: 1.*Xato: 1/);
  expect(toggle().textContent).toBe("Ochish");
  await act(async () => toggle().click());
  expect(host.querySelectorAll(".xi-column")).toHaveLength(4);
  expect(toggle().textContent).toBe("Yopish");
  await act(async () => toggle().click());
  expect(host.querySelector(".xi-columns")).toBeNull();

  // Xato qatorlar olib tashlanadi va qaytariladi.
  expect(counts()).toMatch(/Xato: 1/);
  await press("Xatolarni olib tashlash");
  expect(counts()).toMatch(/Yangi: 1.*Xato: 0.*Olib tashlandi: 1/);
  await press("Xatolarni qaytarish");
  expect(counts()).toMatch(/Xato: 1/);

  // Varaq belgisi olinsa, bazaga kiritilmaydi.
  await act(async () => host.querySelector(".xi-pick").click());
  expect(counts()).toMatch(/Yangi: 0.*Xato: 0/);

  await act(async () => root.unmount());
  host.remove();
});
