// "Mahsulot qo'shish" oynasi (Mahsulotlar sahifasi).
// Ta'minotchidan tovar qabul qilish formasining o'zi ishlatiladi, faqat ta'minotchi va miqdor majburiy emas.
// Ta'minotchi tanlansa, mahsulot uning nomiga yoziladi (qarz yoki kirim yaratilmaydi).
import { useMemo, useState } from "react";
import { Package, Plus } from "lucide-react";
import Modal, { Field } from "./Modal";
import { translateText as tx } from "../locales/translateText";
import { useToast } from "../context/ToastContext";
import {
  emptyProduct, ReceiptProductFields, SupplierSearchInput, fillFromSavedProduct, receiptSkuError,
  costCurrencyFields, capitalizeStart, isMeterUnit, allowsDecimalUnit,
} from "../pages/supplierReceiptFields";
import { findSameNameProduct, productLabel } from "../data/productIdentity";

const statusOf = (stock) => (stock <= 0 ? "out" : stock < 10 ? "low" : "active");

export default function AddProductModal({ open, onClose, products = [], suppliers = [], onSave }) {
  const { error } = useToast();
  const [form, setForm] = useState({ ...emptyProduct });
  const [supplierId, setSupplierId] = useState("");
  const [err, setErr] = useState("");
  const supplier = useMemo(() => suppliers.find((item) => String(item.id) === String(supplierId)) || null, [suppliers, supplierId]);

  const reset = () => { setForm({ ...emptyProduct }); setSupplierId(""); setErr(""); };
  const close = () => { reset(); onClose?.(); };
  const hasData = Boolean(form.productName || form.cost || form.receivedQuantity || form.brand || form.category || supplierId);

  const submit = () => {
    const name = capitalizeStart(form.productName.trim());
    if (!name) return setErr("Tovar nomini kiriting");
    if (form.cost === "" || !Number.isFinite(Number(form.cost)) || Number(form.cost) < 0) return setErr("Tan narxini kiriting");
    const quantity = form.receivedQuantity === "" ? 0 : Number(form.receivedQuantity);
    if (!Number.isFinite(quantity) || quantity < 0 || (!allowsDecimalUnit(form.measurementUnit) && !Number.isInteger(quantity))) {
      return setErr("Miqdorni to'g'ri kiriting");
    }
    const skuError = receiptSkuError(form, products);
    if (skuError) return setErr(skuError);

    const existing = form.existingId ? products.find((item) => String(item.id) === String(form.existingId)) : null;
    if (!existing) {
      const same = findSameNameProduct(products, { name, brand: form.brand, excludeId: null });
      if (same) return setErr(`"${productLabel(same)}" bazada bor. Ro'yxatdan tanlab, miqdorini qo'shing.`);
    }

    const common = {
      ...costCurrencyFields(form),
      shortName: form.shortName?.trim() || existing?.shortName || "",
      description: form.description.trim() || existing?.description || "",
      brand: capitalizeStart(form.brand.trim()) || existing?.brand || "",
      category: capitalizeStart(form.category.trim()) || existing?.category || "Boshqa",
      measurementType: form.measurementType || existing?.measurementType || "count",
      measurementUnit: form.measurementUnit || existing?.measurementUnit || "dona",
      extraMeasurement: isMeterUnit(form.measurementUnit) ? tx("Uzunligi (metr)") : form.extraMeasurement,
      extraMeasurementValue: Number(form.extraMeasurementValue) || 0,
      cost: Number(form.cost) || 0,
      price: form.price === "" ? Number(existing?.price) || 0 : Number(form.price) || 0,
      ...(supplier ? { supplierId: supplier.id, supplierName: supplier.name } : {}),
    };
    let saved;
    let next;
    if (existing) {
      const stock = Number(existing.stock || 0) + quantity;
      saved = { ...existing, ...common, sku: form.sku.trim() || existing.sku, stock, status: statusOf(stock - Number(existing.defectiveStock || 0)) };
      next = products.map((item) => (String(item.id) === String(existing.id) ? saved : item));
    } else {
      saved = {
        id: `${Date.now()}-manual`, name, ...common,
        sku: form.sku.trim() || `SKU-${Date.now().toString().slice(-6)}`,
        packaging: capitalizeStart(form.packaging.trim()), stock: quantity, defectiveStock: 0, defects: [],
        status: statusOf(quantity), createdAt: new Date().toISOString(),
        ...(supplier ? {} : { supplierId: "", supplierName: "" }),
      };
      next = [saved, ...products];
    }
    try {
      onSave?.(next, saved, Boolean(existing));
    } catch {
      error("Mahsulot saqlanmadi", "Qayta urinib ko'ring.");
      return;
    }
    close();
  };

  return (
    <Modal
      contentOnly
      open={open}
      onClose={close}
      onClearClose={reset}
      hasData={hasData}
      title={tx("Mahsulot qo'shish")}
      subtitle={tx("Yangi tovar ma'lumotlari")}
      icon={Package}
      width={760}
    >
      <div style={{ display: "grid", gap: 14 }}>
        <Field label={tx("Ta'minotchi (ixtiyoriy)")} hint={supplier ? tx("Mahsulot shu ta'minotchi nomiga yoziladi") : tx("Tanlanmasa ham bo'ladi")}>
          <SupplierSearchInput
            suppliers={suppliers}
            selectedId={supplierId}
            onSelect={(item) => setSupplierId(item ? item.id : "")}
            placeholder={tx("Ta'minotchini qidiring")}
          />
        </Field>
        {supplier && <button type="button" className="btn-ghost text-sm" style={{ justifySelf: "start", marginTop: -8 }} onClick={() => setSupplierId("")}>{tx("Ta'minotchini olib tashlash")}</button>}
        <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 14 }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", marginBottom: 10 }}>{tx("Tovar ma'lumotlari")}</div>
          <ReceiptProductFields
            simple
            showSku
            quantityOptional
            value={form}
            onChange={(updater) => { setErr(""); setForm(updater); }}
            suggestions={products}
            catalog={products}
            onChooseProduct={(product) => { setErr(""); setForm((current) => ({ ...fillFromSavedProduct(current, product), receivedQuantity: "" })); }}
          />
          {form.existingId && <div className="supplier-form-help" style={{ marginTop: 10 }}>{tx("Bu mahsulot bazada bor — kiritilgan miqdor uning qoldig'iga qo'shiladi.")}</div>}
        </div>
        {err && <div style={{ fontSize: 12, padding: "10px 12px", borderRadius: 10, background: "var(--danger-light)", color: "var(--danger)", border: "1px solid var(--danger-border)" }}>{tx(err)}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="btn-ghost" onClick={close}>{tx("Bekor qilish")}</button>
          <button type="button" className="btn-primary" onClick={submit}><Plus size={15} />{tx("Mahsulotni saqlash")}</button>
        </div>
      </div>
    </Modal>
  );
}
