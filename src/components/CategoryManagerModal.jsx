// "Kategoriyalar" oynasi: kategoriya tanlanadi yoki yangisi yoziladi, mahsulotlar belgilanadi
// va bitta tugma bilan hammasiga shu kategoriya beriladi.
import { useMemo, useState } from "react";
import { Tags, Plus, Check, Search } from "lucide-react";
import Modal from "./Modal";
import { translateText as tx } from "../locales/translateText";
import { smartFilter } from "../data/smartSearch";
import "./CategoryManagerModal.css";

const norm = (value) => String(value || "").trim().toLocaleLowerCase("uz-UZ");
const capitalize = (value) => String(value || "").trim().replace(/^\p{L}/u, (letter) => letter.toLocaleUpperCase("uz-UZ"));

export default function CategoryManagerModal({ open, onClose, products = [], onApply }) {
  const [active, setActive] = useState("");
  const [newName, setNewName] = useState("");
  const [extra, setExtra] = useState([]);
  const [query, setQuery] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);
  const [selected, setSelected] = useState(() => new Set());

  const categories = useMemo(() => {
    const counts = new Map();
    products.forEach((product) => {
      const name = String(product.category || "").trim() || "Boshqa";
      const key = norm(name);
      const entry = counts.get(key) || { name, count: 0 };
      entry.count += 1;
      counts.set(key, entry);
    });
    extra.forEach((name) => { if (!counts.has(norm(name))) counts.set(norm(name), { name, count: 0 }); });
    return [...counts.values()].sort((a, b) => a.name.localeCompare(b.name, "uz"));
  }, [products, extra]);

  const visible = useMemo(() => {
    let list = products;
    if (onlyActive && active) list = list.filter((product) => norm(product.category || "Boshqa") === norm(active));
    return query.trim() ? smartFilter(list, query, (product) => [product.name, product.brand, product.sku, product.category]) : list;
  }, [products, query, onlyActive, active]);

  const reset = () => { setActive(""); setNewName(""); setExtra([]); setQuery(""); setOnlyActive(false); setSelected(new Set()); };
  const close = () => { reset(); onClose?.(); };

  const addCategory = () => {
    const name = capitalize(newName);
    if (!name) return;
    const existing = categories.find((item) => norm(item.name) === norm(name));
    if (!existing) setExtra((list) => [...list, name]);
    setActive(existing ? existing.name : name);
    setNewName("");
  };

  const toggle = (id) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(String(id))) next.delete(String(id)); else next.add(String(id));
    return next;
  });
  const allVisibleSelected = visible.length > 0 && visible.every((product) => selected.has(String(product.id)));
  const toggleAll = () => setSelected((current) => {
    const next = new Set(current);
    visible.forEach((product) => (allVisibleSelected ? next.delete(String(product.id)) : next.add(String(product.id))));
    return next;
  });

  const apply = () => {
    if (!active || !selected.size) return;
    const updated = products.map((product) => (selected.has(String(product.id)) ? { ...product, category: active } : product));
    onApply?.(updated, active, selected.size);
    setSelected(new Set());
  };

  return (
    <Modal contentOnly open={open} onClose={close} title={tx("Kategoriyalar")} subtitle={tx("Mahsulotlarni belgilab, kategoriyaga qo'shing")} icon={Tags} width={900}>
      <div className="cat-manager">
        <aside className="cat-list">
          <div className="cat-new">
            <input className="input-base" value={newName} onChange={(event) => setNewName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); addCategory(); } }} placeholder={tx("Yangi kategoriya nomi")} />
            <button type="button" className="btn-primary" onClick={addCategory} disabled={!newName.trim()} aria-label={tx("Kategoriya qo'shish")}><Plus size={16} /></button>
          </div>
          <div className="cat-items">
            {categories.map((item) => (
              <button type="button" key={item.name} className={`cat-item${norm(item.name) === norm(active) ? " is-active" : ""}`} onClick={() => setActive(item.name)}>
                <span>{tx(item.name)}</span><small>{item.count}</small>
              </button>
            ))}
            {!categories.length && <p className="cat-empty">{tx("Hali kategoriya yo'q")}</p>}
          </div>
        </aside>
        <section className="cat-products">
          <div className="cat-toolbar">
            <div className="cat-search"><Search size={15} /><input className="input-base" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tx("Mahsulot, brend yoki SKU qidirish...")} /></div>
            <label className="cat-check-label"><input type="checkbox" checked={onlyActive} disabled={!active} onChange={(event) => setOnlyActive(event.target.checked)} />{tx("Faqat shu kategoriya")}</label>
          </div>
          <div className="cat-table">
            <button type="button" className="cat-row cat-row-head" onClick={toggleAll} disabled={!visible.length}>
              <span className={`cat-box${allVisibleSelected ? " is-on" : ""}`}>{allVisibleSelected && <Check size={12} />}</span>
              <b>{tx("Hammasini belgilash")} ({visible.length})</b>
              <span className="cat-col">{tx("Hozirgi kategoriya")}</span>
            </button>
            {visible.map((product) => {
              const on = selected.has(String(product.id));
              return (
                <button type="button" key={product.id} className={`cat-row${on ? " is-on" : ""}`} onClick={() => toggle(product.id)}>
                  <span className={`cat-box${on ? " is-on" : ""}`}>{on && <Check size={12} />}</span>
                  <span className="cat-name">{product.name}{product.brand ? <small> · {product.brand}</small> : null}</span>
                  <span className="cat-col">{tx(product.category || "Boshqa")}</span>
                </button>
              );
            })}
            {!visible.length && <p className="cat-empty">{tx("Mahsulot topilmadi")}</p>}
          </div>
          <div className="cat-footer">
            <span>{selected.size} {tx("ta mahsulot belgilandi")}{active ? <> → <b>{tx(active)}</b></> : <> · {tx("chapdan kategoriya tanlang")}</>}</span>
            <button type="button" className="btn-primary" disabled={!active || !selected.size} onClick={apply}><Tags size={15} />{tx("Kategoriyaga qo'shish")}</button>
          </div>
        </section>
      </div>
    </Modal>
  );
}
