// Mijoz profilidagi "Qoralama / Band qilingan" bo'limi: shu mijozning saqlangan qoralamalari va band qilingan buyurtmalari.
import { cartTotals } from "./cartTotals";
import { requestSaleDraftResume } from "./savedSaleDrafts";

const phoneKey = (value) => { const digits = String(value || "").replace(/\D/g, ""); return digits.length >= 9 ? digits.slice(-9) : ""; };
const nameKey = (value) => String(value || "").trim().toLowerCase();

export function customerReservations(customer, drafts, orders) {
  const name = nameKey(customer?.name), phone = phoneKey(customer?.phone);
  const own = (record) => (name && nameKey(record.customerName) === name) || (phone && phoneKey(record.customerPhone) === phone);
  const row = (kind, record, extra) => ({
    kind, record, id: `${kind}-${record.id}`,
    lines: record.cart || [],
    quantity: (record.cart || []).reduce((sum, item) => sum + Number(item.qty || 0), 0),
    advance: 0, number: "", ...extra,
  });
  return [
    ...orders.filter((order) => order.status === "reserved" && own(order)).map((order) => row("order", order, {
      number: order.orderNumber || String(order.id), date: order.updatedAt || order.createdAt,
      total: Number(order.total || 0), advance: Math.min(Number(order.total || 0), Number(order.advancePayment || 0)),
    })),
    ...drafts.filter((draft) => draft.cart.length && own(draft)).map((draft) => row("draft", draft, {
      date: draft.savedAt || draft.openedAt, total: cartTotals(draft.cart, draft.globalDiscount, draft.customTotal).total,
    })),
  ].sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0));
}

// Band qilingan buyurtma "Yangi sotuv" oynasida ochiladi.
export const resumeOrderAsSale = (order) => requestSaleDraftResume({
  ...order,
  workspaceKey: "crm_pos_windows",
  draftKeyPrefix: "crm_pos_draft_",
  posDraft: {
    cart: order.cart,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    globalDiscount: order.globalDiscount,
    customTotal: order.customTotal,
    deliveryAddress: order.deliveryAddress,
    addresses: order.addresses,
    selectedAddressId: order.selectedAddressId,
    addressConfirmed: order.addressConfirmed,
    sourceOrderId: order.id,
  },
});
export const resumeDraftAsSale = (draft) => requestSaleDraftResume({ ...draft, sourceSaleDraftId: draft.id, workspaceKey: "crm_pos_windows", draftKeyPrefix: "crm_pos_draft_" });
