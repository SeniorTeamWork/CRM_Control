// Mijoz qaytargan tovarlar hisobi: bir vaqtda bir nechta mahsulot (turli xaridlardan ham) qaytariladi.
// Omborga qaytgan tovar mahsulot qoldig'iga qo'shiladi, xaridda esa qaytarilgan soni yoziladi. Hech narsa saqlamaydi — yangi ro'yxatlarni qaytaradi.
const num = (value) => Number(value) || 0;
const text = (value) => String(value ?? "").trim().toLocaleLowerCase("uz-UZ");
export const saleIdOf = (sale) => String(sale?.id ?? sale?.receiptNumber ?? "");
const saleTotal = (sale) => Number(sale?.total ?? sale?.amount ?? (sale?.items || []).reduce((sum, item) => sum + num(item.price) * num(item.qty ?? item.quantity), 0));

export function returnableLines(sale, returns, products, defaultSalesKey) {
  const items = Array.isArray(sale?.items) ? sale.items : [];
  const saleId = saleIdOf(sale), salesKey = sale?.sourceSalesKey || defaultSalesKey;
  const gross = items.reduce((sum, item) => sum + num(item.price) * num(item.qty ?? item.quantity), 0);
  const factor = gross > 0 ? Number(sale.amount ?? sale.total ?? gross) / gross : 1;
  return items.map((item, index) => {
    const itemId = String(item.id ?? "");
    const bought = num(item.qty ?? item.quantity);
    const returnedQuantity = returns.filter((entry) => entry.status !== "rejected" && String(entry.saleId) === saleId && (!entry.sourceSalesKey || entry.sourceSalesKey === salesKey)
      && (entry.returnKey ? String(entry.returnKey).endsWith(`:${item.id ?? "item"}:${index}`) : itemId ? String(entry.productId ?? "") === itemId : text(entry.product) === text(item.name))).reduce((sum, entry) => sum + num(entry.quantity), 0);
    const product = products.find((entry) => String(entry.id) === itemId);
    const basePrice = Number(item.price ?? (bought > 0 && item.total != null ? Number(item.total) / bought : product?.price) ?? 0);
    return { key: `${salesKey}|${saleId}|${index}`, sale, salesKey, saleId, item, index, bought, returnedQuantity, available: Math.max(0, bought - returnedQuantity), unitPrice: Math.round(basePrice * factor) };
  });
}

// lines: returnableLines qatorlari + { goodQuantity, defectiveQuantity }.
export function applyCustomerReturn({ lines, reason, customerName, createdAt, products, returns, customers, salesByKey, nextId }) {
  const chosen = lines.map((line) => ({ ...line, quantity: num(line.goodQuantity) + num(line.defectiveQuantity) })).filter((line) => line.quantity > 0);
  const nextProducts = new Map(products.map((product) => [String(product.id), product]));
  const nextSales = { ...salesByKey };
  let nextReturns = returns, nextCustomers = customers;
  const bySale = new Map();
  chosen.forEach((line) => { const key = `${line.salesKey}|${line.saleId}`; bySale.set(key, [...(bySale.get(key) || []), line]); });

  // Har bir xarid uchun alohida qaytarish hujjati ochiladi (chekda sotuv raqami bitta bo'ladi).
  bySale.forEach((saleLines) => {
    const { sale, salesKey, saleId } = saleLines[0];
    const groupId = nextId(nextReturns);
    const list = nextSales[salesKey];
    if (!Array.isArray(list) || !list.some((entry) => saleIdOf(entry) === saleId)) throw new Error("Qaytarilayotgan savdo topilmadi.");
    const additions = saleLines.map((line) => {
      const { item, index, quantity, unitPrice } = line;
      if (quantity > line.available) throw new Error(`${item.name || "Mahsulot"}: qaytarish soni xariddagi qoldiqdan ko'p.`);
      const sameName = products.filter((entry) => text(entry.name) === text(item.name));
      const productId = nextProducts.has(String(item.id ?? "")) ? String(item.id) : sameName.length === 1 ? String(sameName[0].id) : null;
      const product = productId === null ? null : nextProducts.get(productId);
      if (!product) throw new Error(`Mahsulot omborda topilmadi: ${item.name || "Mahsulot"}`);
      const good = num(line.goodQuantity), bad = num(line.defectiveQuantity);
      const stock = Math.max(0, num(product.stock)), defects = Array.isArray(product.defects) ? product.defects : [];
      const defectiveStock = Math.min(stock, Math.max(num(product.defectiveStock), defects.reduce((sum, defect) => sum + num(defect.quantity), 0)));
      const nextStock = stock + quantity, nextDefective = defectiveStock + bad, sellable = nextStock - nextDefective;
      nextProducts.set(productId, {
        ...product, stock: nextStock, stockIn: num(product.stockIn) + quantity, defectiveStock: nextDefective,
        defects: bad > 0 ? [...defects, { id: `customer-return-${groupId}-${index}`, product: item.name, category: item.category || "", quantity: bad, reason: reason ? `Mijoz qaytargan: ${reason}` : "Mijoz qaytargan", status: "Brak", unitPrice, total: bad * unitPrice, date: createdAt, sourceReturnId: `${groupId}-${index + 1}` }] : product.defects,
        status: sellable <= 0 ? "out" : sellable < Number(product.minStock || product.minimumStock || 10) ? "low" : "active",
      });
      return {
        id: `${groupId}-${index + 1}`, groupId, saleId, sourceSalesKey: salesKey, productId: product.id, customer: customerName, product: item.name || product.name || "Mahsulot",
        quantity, goodQuantity: good, defectiveQuantity: bad, unitPrice, amount: quantity * unitPrice, reason, status: "approved", date: createdAt,
        category: item.category || item.categoryName || product.category || "", unitCost: Number(product.cost ?? item.cost ?? 0),
        customerPhone: sale.customerPhone || sale.phone || "", returnKey: `${sale.id ?? sale.receiptNumber}:${item.id ?? "item"}:${index}`,
        purchaseDate: sale.date || "", deliveryAddress: item.deliveryAddress || sale.deliveryAddress || "",
      };
    });
    nextSales[salesKey] = list.map((entry) => saleIdOf(entry) !== saleId ? entry : {
      ...entry,
      items: (entry.items || []).map((item, index) => {
        const line = saleLines.find((row) => row.index === index && String(row.item.id ?? "") === String(item.id ?? ""));
        if (!line) return item;
        const returnedQuantity = line.returnedQuantity + line.quantity;
        return { ...item, returnedQuantity, returned: returnedQuantity >= num(item.qty ?? item.quantity), returnedAt: createdAt };
      }),
    });
    const amount = additions.reduce((sum, entry) => sum + entry.amount, 0);
    if (Array.isArray(nextCustomers)) {
      const previousAmount = nextReturns.filter((entry) => entry.status === "approved" && String(entry.saleId) === saleId && (!entry.sourceSalesKey || entry.sourceSalesKey === salesKey)).reduce((sum, entry) => sum + num(entry.amount), 0);
      const saleDebt = Number(sale.debtBalance ?? Math.max(0, saleTotal(sale) - num(sale.paidAmount)));
      const debtReduction = Math.min(Math.max(0, saleDebt - previousAmount), amount);
      const digits = (value) => String(value ?? "").replace(/\D/g, "");
      nextCustomers = nextCustomers.map((customer) => {
        const matches = sale.customerId != null ? String(customer.id) === String(sale.customerId)
          : text(customer.name) === text(customerName) && (!sale.customerPhone || digits(customer.phone) === digits(sale.customerPhone));
        if (!matches) return customer;
        const debt = Math.max(0, num(customer.debt) - debtReduction);
        return { ...customer, spent: Math.max(0, num(customer.spent) - amount), debt, status: debt > 0 ? customer.status : customer.status === "debtor" ? "active" : customer.status };
      });
    }
    nextReturns = [...additions, ...nextReturns];
  });
  return { products: products.map((product) => nextProducts.get(String(product.id))), returns: nextReturns, customers: nextCustomers, salesByKey: nextSales };
}
