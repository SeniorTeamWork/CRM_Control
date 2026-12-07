// "Katalog" sahifasi (Mahsulotlar → Katalog): chapda kategoriyalar, bosilganda o'ngda shu kategoriyadagi
// mahsulotlar chiqadi. "Mahsulot qo'shish" tugmasi bilan boshqa mahsulotlarni belgilab shu kategoriyaga qo'shiladi.
import { useMemo, useState } from "react";
import { BookOpen, Check, FolderPlus, Plus, Search, X } from "lucide-react";
import Modal from "../components/Modal";
import { translateText as tx } from "../locales/translateText";
import { useToast } from "../context/ToastContext";
import { smartFilter } from "../data/smartSearch";
import { formatCurrency } from "../data/currency";
import { saveProducts, useProducts } from "../supabase/bolimlar/mahsulotlar";
import "../components/CategoryManagerModal.css";
import "./Catalog.css";

const OTHER = "Boshqa";
const norm = (value) => String(value || "").trim().toLocaleLowerCase("uz-UZ");
const capitalize = (value) => String(value || "").trim().replace(/^\p{L}/u, (letter) => letter.toLocaleUpperCase("uz-UZ"));
const categoryOf = (product) => String(product.category || "").trim() || OTHER;
const productSearch = (product) => [product.name, product.brand, product.sku, product.category];

function AddToCategoryModal({ open, category, products, onClose, onAdd }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => new Set());
  const candidates = useMemo(() => products.filter((product) => norm(categoryOf(product)) !== norm(category)), [products, category]);
  const visible = useMemo(() => (query.trim() ? smartFilter(candidates, query, productSearch) : candidates), [candidates, query]);
  const close = () => { setQuery(""); setSelected(new Set()); onClose(); };
  const toggle = (id) => setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const allOn = visible.length > 0 && visible.every((product) => selected.has(String(product.id)));
  const toggleAll = () => setSelected((current) => {
    const next = new Set(current);
    visible.forEach((product) => (allOn ? next.delete(String(product.id)) : next.add(String(product.id))));
    return next;
  });
  const submit = () => { if (!selected.size) return; onAdd(selected); setQuery(""); setSelected(new Set()); };

  return (
    <Modal contentOnly open={open} onClose={close} title={`${tx(category)} — ${tx("mahsulot qo'shish")}`} subtitle={tx("Mahsulotlarni belgilang va kategoriyaga qo'shing")} icon={Plus} width={720}>
      <div className="cat-products">
        <div className="cat-search"><Search size={15} /><input className="input-base" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tx("Mahsulot, brend yoki SKU qidirish...")} /></div>
        <div className="cat-table">
          <button type="button" className="cat-row cat-row-head" onClick={toggleAll} disabled={!visible.length}>
            <span className={`cat-box${allOn ? " is-on" : ""}`}>{allOn && <Check size={12} />}</span>
            <b>{tx("Hammasini belgilash")} ({visible.length})</b>
            <span className="cat-col">{tx("Hozirgi kategoriya")}</span>
          </button>
          {visible.map((product) => {
            const on = selected.has(String(product.id));
            return (
              <button type="button" key={product.id} className={`cat-row${on ? " is-on" : ""}`} onClick={() => toggle(String(product.id))}>
                <span className={`cat-box${on ? " is-on" : ""}`}>{on && <Check size={12} />}</span>
                <span className="cat-name">{product.name}{product.brand ? <small> · {product.brand}</small> : null}</span>
                <span className="cat-col">{tx(categoryOf(product))}</span>
              </button>
            );
          })}
          {!visible.length && <p className="cat-empty">{tx("Mahsulot topilmadi")}</p>}
        </div>
        <div className="cat-footer">
          <span>{selected.size} {tx("ta mahsulot belgilandi")}</span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn-ghost" onClick={close}>{tx("Bekor qilish")}</button>
            <button type="button" className="btn-primary" disabled={!selected.size} onClick={submit}><Plus size={15} />{tx("Kategoriyaga qo'shish")}</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

export default function Catalog({ onNavigate }) {
  const { success, error } = useToast();
  const products = useProducts();
  const list = useMemo(() => (Array.isArray(products) ? products : []), [products]);
  const [active, setActive] = useState("");
  const [extra, setExtra] = useState([]);
  const [newName, setNewName] = useState("");
  const [categoryQuery, setCategoryQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [adding, setAdding] = useState(false);

  const categories = useMemo(() => {
    const counts = new Map();
    list.forEach((product) => {
      const name = categoryOf(product);
      const entry = counts.get(norm(name)) || { name, count: 0 };
      entry.count += 1;
      counts.set(norm(name), entry);
    });
    extra.forEach((name) => { if (!counts.has(norm(name))) counts.set(norm(name), { name, count: 0 }); });
    return [...counts.values()].sort((a, b) => (a.name === OTHER) - (b.name === OTHER) || a.name.localeCompare(b.name, "uz"));
  }, [list, extra]);

  const current = categories.find((item) => norm(item.name) === norm(active)) || categories[0] || null;
  const shownCategories = categoryQuery.trim() ? categories.filter((item) => norm(item.name).includes(norm(categoryQuery))) : categories;
  const inCategory = useMemo(() => (current ? list.filter((product) => norm(categoryOf(product)) === norm(current.name)) : []), [list, current]);
  const shownProducts = productQuery.trim() ? smartFilter(inCategory, productQuery, productSearch) : inCategory;

  const persist = (next, message) => {
    try { saveProducts(next); success(message); return true; } catch { error("Saqlanmadi", "Qayta urinib ko'ring."); return false; }
  };

  const addCategory = () => {
    const name = capitalize(newName);
    if (!name) return;
    const existing = categories.find((item) => norm(item.name) === norm(name));
    if (!existing) setExtra((items) => [...items, name]);
    setActive(existing ? existing.name : name);
    setNewName("");
    setProductQuery("");
  };

  const addProducts = (ids) => {
    if (!current) return;
    const next = list.map((product) => (ids.has(String(product.id)) ? { ...product, category: current.name } : product));
    if (persist(next, `${ids.size} ${tx("ta mahsulot")} "${tx(current.name)}" ${tx("kategoriyasiga qo'shildi")}`)) setAdding(false);
  };

  const removeProduct = (product) => {
    const next = list.map((item) => (String(item.id) === String(product.id) ? { ...item, category: OTHER } : item));
    persist(next, `"${product.name}" ${tx("kategoriyadan olindi")}`);
  };

  return (
    <div className="space-y-6 fade-in">
      <div className="flex items-center justify-between catalog-header">
        <div>
          <h1 className="font-display font-bold text-2xl text-primary-color">{tx("Katalog")}</h1>
          <p className="text-sm mt-0.5 text-muted-color">{tx("Kategoriyalar bo'yicha mahsulotlar")}</p>
        </div>
        <button type="button" className="btn-primary text-sm cursor-pointer" disabled={!current} onClick={() => setAdding(true)}>
          <Plus size={14} />{tx("Mahsulot qo'shish")}
        </button>
      </div>

      <div className="catalog-layout">
        <aside className="card catalog-categories">
          <div className="cat-new">
            <input className="input-base" value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addCategory(); } }} placeholder={tx("Yangi kategoriya nomi")} />
            <button type="button" className="btn-primary" onClick={addCategory} disabled={!newName.trim()} aria-label={tx("Kategoriya qo'shish")}><FolderPlus size={16} /></button>
          </div>
          {categories.length > 6 && (
            <div className="cat-search"><Search size={15} /><input className="input-base" value={categoryQuery} onChange={(event) => setCategoryQuery(event.target.value)} placeholder={tx("Kategoriya qidirish...")} /></div>
          )}
          <div className="cat-items catalog-cat-items">
            {shownCategories.map((item) => (
              <button type="button" key={item.name} className={`cat-item${current && norm(item.name) === norm(current.name) ? " is-active" : ""}`} onClick={() => { setActive(item.name); setProductQuery(""); }}>
                <span>{tx(item.name)}</span><small>{item.count}</small>
              </button>
            ))}
            {!shownCategories.length && <p className="cat-empty">{tx("Hali kategoriya yo'q")}</p>}
          </div>
        </aside>

        <section className="card catalog-products">
          {current ? (
            <>
              <div className="catalog-products-head">
                <div>
                  <h2 className="font-display font-bold text-lg text-primary-color">{tx(current.name)}</h2>
                  <p className="text-sm text-muted-color">{inCategory.length} {tx("ta mahsulot")}</p>
                </div>
                <div className="cat-search catalog-search"><Search size={15} /><input className="input-base" value={productQuery} onChange={(event) => setProductQuery(event.target.value)} placeholder={tx("Shu kategoriyada qidirish...")} /></div>
              </div>
              {shownProducts.length ? (
                <div className="catalog-table-wrap">
                  <table className="catalog-table">
                    <thead><tr><th>{tx("Mahsulot")}</th><th>{tx("Sotuv narxi")}</th><th>{tx("Qoldiq")}</th><th /></tr></thead>
                    <tbody>
                      {shownProducts.map((product) => (
                        <tr key={product.id}>
                          <td>
                            <button type="button" className="catalog-product-name" onClick={() => onNavigate?.(`product-${product.id}`)}>
                              <b>{product.name}</b>{product.brand ? <small>{product.brand}</small> : null}
                            </button>
                          </td>
                          <td>{formatCurrency(product.price)}</td>
                          <td>{Number(product.stock || 0)} {tx(product.measurementUnit || "dona")}</td>
                          <td className="catalog-actions">
                            {norm(current.name) !== norm(OTHER) && (
                              <button type="button" className="catalog-remove" title={tx("Kategoriyadan olish")} aria-label={tx("Kategoriyadan olish")} onClick={() => removeProduct(product)}><X size={15} /></button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="catalog-empty">
                  <BookOpen size={28} />
                  <p>{productQuery.trim() ? tx("Mahsulot topilmadi") : tx("Bu kategoriyada hali mahsulot yo'q")}</p>
                  {!productQuery.trim() && <button type="button" className="btn-primary text-sm" onClick={() => setAdding(true)}><Plus size={14} />{tx("Mahsulot qo'shish")}</button>}
                </div>
              )}
            </>
          ) : (
            <div className="catalog-empty"><BookOpen size={28} /><p>{tx("Chapdan kategoriya tanlang yoki yangisini yozing")}</p></div>
          )}
        </section>
      </div>

      {current && <AddToCategoryModal open={adding} category={current.name} products={list} onClose={() => setAdding(false)} onAdd={addProducts} />}
    </div>
  );
}
