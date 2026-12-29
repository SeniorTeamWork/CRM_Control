import { applyCustomerReturn, returnableLines } from "./customerReturn";
import { pdfPageSlices } from "../utils/a4Pdf";

const products = [{ id: 1, name: "Kran", stock: 50, cost: 5, defects: [] }, { id: 2, name: "Quvur", stock: 10, cost: 3 }, { id: 3, name: "Lampa", stock: 7 }];
const sales = [
  { id: "S1", customer: "Ali", amount: 5000, paidAmount: 1000, debtBalance: 4000, items: [{ id: 1, name: "Kran", qty: 50, price: 100 }] },
  { id: "S2", customer: "Ali", amount: 90, paidAmount: 90, items: [{ id: 2, name: "Quvur", qty: 4, price: 10 }, { id: 3, name: "Lampa", qty: 5, price: 10 }] },
];
const run = (picks, over = {}) => {
  const returns = over.returns || [];
  const lines = sales.flatMap((sale) => returnableLines(sale, returns, products, "crm_sales")).filter((line) => picks[line.item.name]).map((line) => ({ ...line, ...picks[line.item.name] }));
  let id = 0;
  return applyCustomerReturn({ lines, reason: "Boshqa", customerName: "Ali", createdAt: "2026-12-27T10:00:00Z", products, returns, customers: [{ id: 9, name: "Ali", debt: 4000, spent: 5090, status: "debtor" }], salesByKey: { crm_sales: sales }, nextId: () => `Q-${over.id || ""}${++id}` });
};

test("bir vaqtda turli xaridlardan 3 xil mahsulot qaytariladi", () => {
  const result = run({ Kran: { goodQuantity: 5, defectiveQuantity: 0 }, Quvur: { goodQuantity: 1, defectiveQuantity: 1 }, Lampa: { goodQuantity: 2, defectiveQuantity: 0 } });
  expect(result.products.map((product) => product.stock)).toEqual([55, 12, 9]);
  expect(result.products[1].defectiveStock).toBe(1);
  expect(result.returns).toHaveLength(3);
  expect(new Set(result.returns.map((entry) => entry.groupId)).size).toBe(2);
  expect(result.salesByKey.crm_sales[0].items[0].returnedQuantity).toBe(5);
  expect(result.customers[0]).toMatchObject({ debt: 3500, spent: 4550 });
  // 50 tadan 5 tasi qaytgach mijozda 45 ta qoladi, 45 tadan ortig'ini qaytarib bo'lmaydi.
  expect(returnableLines(sales[0], result.returns, products, "crm_sales")[0].available).toBe(45);
  expect(products[0].stock).toBe(50);
});

test("qolganidan ko'p qaytarish rad etiladi", () => {
  expect(() => run({ Quvur: { goodQuantity: 5, defectiveQuantity: 0 } })).toThrow(/qoldiqdan ko'p/);
});

test("PDF sahifalari qator chegarasidan kesiladi va hech narsa tushib qolmaydi", () => {
  const breaks = Array.from({ length: 60 }, (_, index) => 100 + index * 40);
  const slices = pdfPageSlices(2500, breaks, 1000);
  expect(slices.reduce((sum, [, height]) => sum + height, 0)).toBe(2500);
  expect(slices.slice(1).every(([start]) => breaks.includes(start))).toBe(true);
  expect(slices.every(([, height]) => height <= 1000)).toBe(true);
});
