import { customerReservations } from "./customerReservations";
const cart = [{ id: 1, name: "Kabel", price: 100, qty: 3 }];
const drafts = [
  { id: "d1", cart, customerName: " akram ", savedAt: "2026-12-02" },
  { id: "d2", cart, customerName: "", customerPhone: "901234567", savedAt: "2026-12-04" },
  { id: "d3", cart, customerName: "Salim" },
  { id: "d4", cart, customerName: "" },
];
const orders = [
  { id: "o1", orderNumber: "B-1", status: "reserved", cart, customerName: "Akram", total: 300, advancePayment: 100, updatedAt: "2026-12-03" },
  { id: "o2", status: "completed", cart, customerName: "Akram" },
];
test("faqat shu mijozning qoralama va band qilinganlari, yangisi birinchi", () => {
  const rows = customerReservations({ name: "Akram", phone: "+998 90 123 45 67" }, drafts, orders);
  expect(rows.map((row) => row.id)).toEqual(["draft-d2", "order-o1", "draft-d1"]);
  expect(rows[1]).toMatchObject({ total: 300, advance: 100, quantity: 3, number: "B-1" });
});
test("telefoni yo'q mijozga egasiz qoralama chiqmaydi", () => {
  expect(customerReservations({ name: "Akram", phone: "" }, drafts, orders).map((row) => row.id)).toEqual(["order-o1", "draft-d1"]);
});
