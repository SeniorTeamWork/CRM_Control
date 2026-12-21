// Mijoz sahifasidagi to'lov cheki — yagona A4 dizaynda (src/utils/a4Document.js), darhol printerga chiqadi.
import { getTenantCompanyName } from "./tenantBrand";
import { saleA4Spec } from "./saleA4";
import { a4DateText, printA4Document } from "../utils/a4Document";

export function printSaleReceipt({ sale, payment = {}, customer = {}, seller, refundRecords = [], currency, companyName = getTenantCompanyName() }) {
  if (!sale) return false;
  const refundAmount = refundRecords.reduce((sum, record) => sum + Number(record.amount || 0), 0);
  const spec = saleA4Spec({
    ...sale,
    customerName: customer.name || sale.customerName || sale.customer,
    customerPhone: customer.phone || sale.customerPhone,
    employeeName: seller?.name || sale.employeeName,
  }, { companyName, payment, title: "Sotuv cheki", refundAmount });
  // Qaytarilgan tovarlar ham jadvalda ko'rinadi.
  if ((sale.items || []).some((item) => Number(item.returnedQuantity) > 0)) {
    spec.columns = [...spec.columns, { label: "Qaytarilgan", type: "text", align: "c", width: "13%", excelWidth: 16 }];
    spec.rows = spec.rows.map((row, index) => {
      const item = sale.items[index];
      const returned = Number(item?.returnedQuantity || 0);
      return [...row, returned ? `${returned} dona` : "—"];
    });
    spec.footer = [...spec.footer, ""];
  }
  if (currency) spec.money = currency;
  const method = payment.method || sale.payment || sale.paymentMethod;
  spec.info = [...spec.info, ["To'lov usuli", method], ["To'lov sanasi", payment.createdAt || payment.date ? a4DateText(payment.createdAt || payment.date) : ""], ["Tranzaksiya", payment.id]];
  return printA4Document(spec);
}
