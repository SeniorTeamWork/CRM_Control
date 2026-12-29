// Sozlamalar → "Excel yuklash": mijozning Excel/CSV fayli tekshiriladi, ko'rsatiladi va tasdiqlangach bazaga yoziladi.
import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, Download, FileSpreadsheet, RefreshCw, RotateCcw, Trash2, UploadCloud, X } from "lucide-react";
import { translateText as tx } from "../locales/translateText";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { getStoredUsdRate } from "../data/currency";
import { getData, importRecords, prepareImport, useDataVersion } from "../supabase/db";
import {
  IMPORT_SECTIONS, buildPlan, columnSamples, columnTitle, configureSheet, controlTotals, errorWorkbook, readWorkbook, sectionByKey, templateWorkbook,
} from "../data/excelImport";
import ConfirmDialog from "./ConfirmDialog";
import "./BackupSettings.css";
import "./ExcelImport.css";

const PREVIEW_LIMIT = 100;
const STATUS = { new: "Yangi", update: "Yangilanadi", same: "O'zgarishsiz", skip: "Bazada bor", error: "Xato" };
const MODES = [
  { key: "skip", title: "Tegilmasin", text: "Faqat yangi yozuvlar qo'shiladi" },
  { key: "update", title: "Yangilansin", text: "Narx, qoldiq va boshqa ustunlar Excel'dagi bilan almashadi" },
  { key: "add", title: "Qoldiq qo'shilsin", text: "Excel'dagi miqdor mavjud qoldiqqa qo'shiladi, qolgani yangilanadi" },
  { key: "again", title: "Yana qo'shilsin", text: "Bazada bor bo'lsa ham yangi yozuv bo'lib yana qo'shiladi, qarz va summalar ham" },
];
const SKIPPED = {
  unsupported: "Bu varaq kiritilmaydi (sotuv tarixi yoki umumiy hisobot)",
  empty: "Varaq bo'sh",
  hidden: "Yashirin varaq — kerak bo'lsa bo'limini tanlang",
  unknown: "Bo'lim aniqlanmadi — o'zingiz tanlang",
};
const number = (value) => Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 3 });

const readExisting = () => ({
  products: getData("crm_products", []), customers: getData("crm_customers", []), suppliers: getData("crm_suppliers", []),
  employees: getData("crm_employees", []), ustalar: getData("crm_ustalar", []), finance: getData("crm_finance_operations_v1", {}),
});

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function SheetCard({ sheet, result, onChange }) {
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(false); // tafsilotlar yopiq turadi, «Ochish» bosilganda ko'rinadi
  const section = sectionByKey(sheet.section);
  const rows = result?.rows || [];
  const count = (status) => rows.filter((row) => row.status === status).length;
  const shown = rows.filter((row) => filter === "all" || (filter === "warning" ? row.warnings.length && row.status !== "error" : row.status === filter));
  const mappedFields = section ? section.fields.filter((item) => Object.values(sheet.mapping).includes(item.key)) : [];
  const setField = (col, key) => {
    const mapping = Object.fromEntries(Object.entries(sheet.mapping).filter(([other, value]) => Number(other) !== col && value !== key));
    if (key) mapping[col] = key;
    onChange({ ...sheet, mapping });
  };
  const filters = [["all", "Hammasi", rows.length], ...Object.keys(STATUS).map((key) => [key, STATUS[key], count(key)]), ["warning", "Ogohlantirish", rows.filter((row) => row.warnings.length && row.status !== "error").length]].filter(([key, , total]) => key === "all" || total);

  return (
    <section className={`xi-card${sheet.off ? " is-off" : ""}`}>
      <div className="xi-sheet-head">
        <input type="checkbox" className="xi-pick" checked={!sheet.off} aria-label={`${sheet.name}: ${tx("bazaga kiritilsin")}`} title={tx("bazaga kiritilsin")} onChange={(event) => onChange({ ...sheet, off: !event.target.checked })} />
        <FileSpreadsheet size={18} />
        <div className="xi-sheet-name">
          <b title={sheet.name}>{sheet.name}</b>
          <small>{section && !sheet.off ? tx(section.label) : tx("Kiritilmasin")}{Object.keys(STATUS).filter(count).map((key) => <span key={key} className={`is-${key}`}> · {tx(STATUS[key])}: {count(key)}</span>)}</small>
        </div>
        <button type="button" className="backup-btn xi-toggle" aria-expanded={open} aria-label={`${sheet.name}: ${tx(open ? "Yopish" : "Ochish")}`} onClick={() => setOpen(!open)}>{tx(open ? "Yopish" : "Ochish")}<ChevronDown size={16} /></button>
      </div>

      {open && !sheet.off && <div className="xi-sheet-options">
        <label>{tx("Bo'lim")}
          <select className="input-base" value={sheet.section} disabled={!sheet.rows.length} onChange={(event) => onChange({ ...configureSheet(sheet, event.target.value, sheet.headerIndex), uncertain: false, skipped: event.target.value ? "" : "off" })}>
            <option value="">{tx("Kiritilmasin")}</option>
            {IMPORT_SECTIONS.map((item) => <option key={item.key} value={item.key}>{tx(item.label)}</option>)}
          </select>
        </label>
        {section && <label>{tx("Sarlavha qatori")}
          <select className="input-base" value={sheet.headerIndex} onChange={(event) => onChange(configureSheet(sheet, sheet.section, Number(event.target.value)))}>
            {sheet.rows.slice(0, 20).map((row, index) => <option key={row.row} value={index}>{row.row}</option>)}
          </select>
        </label>}
      </div>}

      {!section && SKIPPED[sheet.skipped] && <p className="xi-muted">{tx(SKIPPED[sheet.skipped])}</p>}
      {section && !sheet.off && sheet.uncertain && <p className="xi-note"><AlertTriangle size={15} />{tx("Bo'lim aniq bilinmadi. To'g'ri bo'lim tanlanganini tekshiring.")}</p>}
      {result?.missing.length > 0 && <p className="xi-note is-error"><AlertTriangle size={15} />{tx("Majburiy ustun belgilanmagan")}: {result.missing.map((item) => tx(item)).join(", ")}</p>}
      {result?.notices.map((notice) => <p key={notice} className="xi-note"><AlertTriangle size={15} />{tx(notice)}</p>)}

      {open && section && !sheet.off && <>
        <div className="xi-columns" role="table" aria-label={tx("Ustunlar")}>
          {sheet.columns.map((col) => {
            const key = sheet.mapping[col] || "";
            const money = section.fields.find((item) => item.key === key)?.type === "money";
            const title = columnTitle(sheet, col);
            return <div key={col} role="row" className={`xi-column${key ? "" : " is-off"}`}>
              <div role="cell"><b>{title}</b><small>{columnSamples(sheet, col).join(" · ") || "—"}</small></div>
              <select role="cell" aria-label={`${title}: ${tx("maydon")}`} className="input-base" value={key} onChange={(event) => setField(col, event.target.value)}>
                <option value="">{tx("Kiritilmasin")}</option>
                {section.fields.map((item) => <option key={item.key} value={item.key}>{tx(item.label)}{item.required ? " *" : ""}</option>)}
              </select>
              {money ? <select role="cell" aria-label={`${title}: ${tx("valyuta")}`} className="input-base xi-currency" value={sheet.currency[col] || "UZS"} onChange={(event) => onChange({ ...sheet, currency: { ...sheet.currency, [col]: event.target.value } })}>
                <option value="UZS">UZS</option><option value="USD">$</option>
              </select> : <span className="xi-currency" />}
            </div>;
          })}
        </div>

        {rows.length > 0 && <>
          <div className="xi-totals">
            {controlTotals(result).map(([label, value, type]) => <span key={label}>{tx(label)}: <b>{number(value)}{type === "money" ? " UZS" : ""}</b></span>)}
            {result.ignoredTotals > 0 && <span>{tx("«Jami» qatorlari tashlab ketildi")}: <b>{result.ignoredTotals}</b></span>}
          </div>
          <div className="xi-filters">
            {filters.map(([key, label, total]) => <button key={key} type="button" aria-pressed={filter === key} className={`is-${key}`} onClick={() => setFilter(key)}>{tx(label)} <b>{total}</b></button>)}
          </div>
          <div className="xi-table" tabIndex={0} role="region" aria-label={`${sheet.name}: ${tx("qatorlar")}`}>
            <table>
              <thead><tr><th>№</th><th>{tx("Natija")}</th><th>{tx("Sabab")}</th>{mappedFields.map((item) => <th key={item.key}>{tx(item.label)}</th>)}</tr></thead>
              <tbody>{shown.slice(0, PREVIEW_LIMIT).map((row) => <tr key={row.row} className={`is-${row.status}`}>
                <td>{row.row}</td>
                <td><span className={`xi-status is-${row.status}`}>{tx(STATUS[row.status])}</span></td>
                <td className="xi-reason">{[...row.errors, ...row.warnings].map((message) => tx(message)).join("; ") || "—"}</td>
                {mappedFields.map((item) => {
                  const value = row.values[item.key];
                  const change = row.changes?.[item.key === "salary" ? "monthlySalary" : item.key];
                  const show = (raw) => (typeof raw === "number" ? number(raw) : raw || "—");
                  return <td key={item.key} className={typeof value === "number" ? "is-number" : ""}>{change ? <><s>{show(change[0])}</s> {show(change[1])}</> : value === undefined ? "—" : show(value)}</td>;
                })}
              </tr>)}</tbody>
            </table>
          </div>
          {shown.length > PREVIEW_LIMIT && <p className="xi-muted">{tx("Dastlabki 100 qator ko'rsatildi, hammasi tekshirilgan")}: {shown.length}</p>}
        </>}
      </>}
    </section>
  );
}

export default function ExcelImport() {
  useLanguage();
  const { success, error } = useToast();
  const version = useDataVersion();
  const input = useRef(null);
  const [book, setBook] = useState(null);
  const [mode, setMode] = useState("skip");
  const [removed, setRemoved] = useState({}); // olib tashlangan xato qatorlar: { [varaq id]: [qator raqami] }
  const [listOpen, setListOpen] = useState(null); // null — o'zi hal qiladi: diqqat kerak bo'lsa ochiq, bo'lmasa yopiq
  const [rate, setRate] = useState(() => String(getStoredUsdRate() || ""));
  const [openingDebts, setOpeningDebts] = useState(true);
  const [debtDate, setDebtDate] = useState(() => new Date(Date.now() + 5 * 3600000).toISOString().slice(0, 10));
  const [problem, setProblem] = useState("");
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState(null);
  const [report, setReport] = useState(null);

  const options = useMemo(() => ({ mode, usdRate: Number(String(rate).replace(/\s/g, "").replace(",", ".")) || 0, openingDebts, debtDate }), [mode, rate, openingDebts, debtDate]);
  // Bazaga boradigan varaqlar: belgisi olinganlari va olib tashlangan qatorlarsiz. Asl fayl (book) o'zgarmaydi.
  const sheets = useMemo(() => (book ? book.sheets.filter((sheet) => !sheet.off).map((sheet) => (removed[sheet.id] ? { ...sheet, rows: sheet.rows.filter((row) => !removed[sheet.id].includes(row.row)) } : sheet)) : []), [book, removed]);
  // version: boshqa kassir bazani o'zgartirsa, reja ham yangi holat bilan qayta hisoblanadi.
  const plan = useMemo(() => (book && !report ? buildPlan(sheets, readExisting(), options) : null), [book, sheets, options, report, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => { setBook(null); setReport(null); setProblem(""); setProgress(null); setMode("skip"); setRemoved({}); setListOpen(null); };
  const open = async (file) => {
    if (!file || reading || progress) return;
    reset();
    setReading(true);
    try { setBook(readWorkbook(await file.arrayBuffer(), file.name)); }
    catch (failure) { setProblem(failure?.message || "Faylni o'qib bo'lmadi."); }
    finally { setReading(false); if (input.current) input.current.value = ""; }
  };
  const changeSheet = (next) => setBook((current) => ({ ...current, sheets: current.sheets.map((sheet) => (sheet.id === next.id ? next : sheet)) }));

  const run = async () => {
    setConfirming(false);
    setProblem("");
    setProgress({ done: 0, total: 0 });
    try {
      await prepareImport();
      // Reja bazaning eng oxirgi holati bilan qayta tuziladi: orada qo'shilgan yozuv ikkilanmaydi.
      const fresh = buildPlan(sheets, readExisting(), options);
      const result = await importRecords(fresh.groups, setProgress);
      window.dispatchEvent(new Event("crm-products-updated"));
      setReport({ ...result, plan: fresh });
      if (result.failures.length) error(tx("Ayrim qatorlar yozilmadi"), tx("Sababi ro'yxatda ko'rsatilgan."));
      else success(tx("Ma'lumotlar bazaga yozildi"));
    } catch (failure) {
      setProblem(failure?.message || "Import bajarilmadi.");
    } finally { setProgress(null); }
  };

  const saveErrors = () => {
    const bytes = errorWorkbook(sheets, report?.plan || plan, report?.failures);
    if (bytes) download(bytes, `Xato-qatorlar_${book.fileName.replace(/\.[^.]+$/, "")}.xlsx`);
  };

  const removeErrors = () => setRemoved((current) => {
    const next = { ...current };
    plan.results.forEach((result) => {
      const bad = result.rows.filter((row) => row.status === "error").map((row) => row.row);
      if (bad.length) next[result.id] = [...(next[result.id] || []), ...bad];
    });
    return next;
  });
  const removedCount = Object.values(removed).reduce((sum, rows) => sum + rows.length, 0);

  const ready = plan ? plan.counts.new + plan.counts.update : 0;
  const blocked = plan?.results.find((result) => result.missing.length);
  const percent = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;
  const hasExisting = plan && plan.counts.update + plan.counts.same + plan.counts.skip + plan.counts.again > 0;
  const attention = Boolean(plan) && (plan.results.some((result) => result.missing.length || result.notices.length) || sheets.some((sheet) => sheet.uncertain || sheet.skipped === "unknown"));
  const listShown = listOpen ?? attention;

  return (
    <div className="backup-settings xi">
      {!book && <>
        <div
          className={`xi-drop${dragging ? " is-over" : ""}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => { event.preventDefault(); setDragging(false); open(event.dataTransfer.files?.[0]); }}
        >
          <UploadCloud size={30} />
          <h3>{tx("Excel faylni shu yerga tashlang")}</h3>
          <p>{tx("Mahsulotlar, mijozlar, ta'minotchilar, xodimlar, ustalar va moliya ustunlari avtomatik taniladi. Tasdiqlamaguningizcha bazaga hech narsa yozilmaydi.")}</p>
          <div className="backup-actions">
            <button type="button" className="backup-btn primary" disabled={reading} onClick={() => input.current?.click()}><FileSpreadsheet size={16} />{tx(reading ? "O'qilmoqda..." : "Fayl tanlash")}</button>
            <button type="button" className="backup-btn" onClick={() => download(templateWorkbook(), "CRM-namuna.xlsx")}><Download size={16} />{tx("Namuna fayl")}</button>
          </div>
          <small>.xlsx, .xls, .csv · 20 MB</small>
        </div>
      </>}
      <input ref={input} type="file" hidden aria-label={tx("Excel fayl")} accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt" onChange={(event) => open(event.target.files?.[0])} />
      {problem && <p className="xi-note is-error" role="alert"><AlertTriangle size={15} />{tx(problem)}</p>}

      {book && <div className="xi-file"><FileSpreadsheet size={18} /><b>{book.fileName}</b>
        <button type="button" className="backup-btn ghost" disabled={Boolean(progress)} onClick={reset}><X size={15} />{tx("Boshqa fayl")}</button>
      </div>}

      {report && <section className="xi-card" role="status">
        <h3 className="xi-result">{(report.plan.counts.error + report.failures.length) ? <AlertTriangle size={20} /> : <CheckCircle2 size={20} />}{tx(report.plan.counts.error + report.failures.length ? "Import tugadi, ayrim qatorlarda xato bor" : "Hammasi bazaga yozildi")}</h3>
        <div className="xi-stats">
          <div><span>{tx("Qo'shildi")}</span><b>{report.inserted}</b></div>
          <div><span>{tx("Yangilandi")}</span><b>{report.updated}</b></div>
          <div><span>{tx("Bazadan qayta tekshirildi")}</span><b>{report.verified}</b></div>
          <div><span>{tx("Kiritilmadi")}</span><b>{report.plan.counts.error + report.failures.length}</b></div>
        </div>
        {report.plan.groups.some((group) => group.key === "crm_sales") && <p>{tx("Qo'shilganlar soniga eski qarz yozuvlari ham kiradi.")}</p>}
        {!report.refreshed && <p className="xi-note"><RefreshCw size={15} />{tx("Yangi ma'lumotni ko'rish uchun sahifani yangilang.")}</p>}
        {report.failures.slice(0, 20).map((item, index) => <p key={index} className="xi-note is-error">{item.sheet}, {item.row}-{tx("qator")}: {tx(item.message)}</p>)}
        {report.plan.counts.error + report.failures.length > 0 && <button type="button" className="backup-btn" onClick={saveErrors}><Download size={16} />{tx("Xato qatorlarni yuklab olish")}</button>}
      </section>}

      {plan && <fieldset className="xi-body" disabled={Boolean(progress)}>
        <section className="xi-card xi-list-head">
          <div className="xi-sheet-head">
            <FileSpreadsheet size={18} />
            <div className="xi-sheet-name">
              <b>{tx("Excel varaqlari")}: {book.sheets.length}</b>
              <small>{sheets.filter((sheet) => sheet.section).map((sheet) => sheet.name).join(", ") || tx("Kiritilmasin")}</small>
            </div>
            <button type="button" className="backup-btn xi-toggle" aria-expanded={listShown} aria-label={`${tx("Excel varaqlari")}: ${tx(listShown ? "Yopish" : "Ochish")}`} onClick={() => setListOpen(!listShown)}>{tx(listShown ? "Yopish" : "Ochish")}<ChevronDown size={16} /></button>
          </div>
          {!listShown && attention && <p className="xi-note"><AlertTriangle size={15} />{tx("Tekshirish kerak bo'lgan varaq bor — «Ochish»ni bosing")}</p>}
        </section>
        {listShown && book.sheets.map((sheet) => <SheetCard key={sheet.id} sheet={sheet} result={plan.results.find((item) => item.id === sheet.id)} onChange={changeSheet} />)}

        {(hasExisting || plan.usesUsd || plan.hasDebts) && <section className="xi-card">
          {hasExisting && <><h3>{tx("Bazada bor yozuvlar")}</h3>
            <div className="xi-modes" role="radiogroup" aria-label={tx("Bazada bor yozuvlar")}>
              {MODES.map((item) => <button key={item.key} type="button" role="radio" aria-checked={mode === item.key} onClick={() => setMode(item.key)}><b>{tx(item.title)}</b><small>{tx(item.text)}</small></button>)}
            </div></>}
          {plan.usesUsd && <label className="xi-inline">{tx("Dollar kursi (1 $ = so'm)")}<input className="input-base" inputMode="decimal" value={rate} onChange={(event) => setRate(event.target.value.replace(/[^\d.,\s]/g, ""))} /></label>}
          {plan.hasDebts && <div className="xi-debt">
            <label className="xi-check"><input type="checkbox" checked={openingDebts} onChange={(event) => setOpeningDebts(event.target.checked)} /><span><b>{tx("Mijoz qarzlari Qarzdorlik bo'limiga ham yozilsin")}</b><small>{tx("Har bir qarz «eski qarz» savdosi bo'lib yoziladi, shunda to'lov qabul qilish mumkin. Bu summa tanlangan kunning savdo hisobotida ko'rinadi.")}</small></span></label>
            {openingDebts && <label className="xi-inline">{tx("Eski qarz sanasi")}<input className="input-base" type="date" value={debtDate} onChange={(event) => event.target.value && setDebtDate(event.target.value)} /></label>}
          </div>}
        </section>}

        <div className="xi-footer">
          {blocked && <p className="xi-note is-error"><AlertTriangle size={15} />«{blocked.sheet}»: {tx("majburiy ustunni belgilang yoki varaqni «Kiritilmasin» qiling")}</p>}
          <div className="xi-counts"><b>{tx("Yangi")}: {plan.counts.new}</b><b>{tx("Yangilanadi")}: {plan.counts.update}</b><span>{tx("Tegilmaydi")}: {plan.counts.skip + plan.counts.same}</span><span className={plan.counts.error ? "is-error" : ""}>{tx("Xato")}: {plan.counts.error}</span>{removedCount > 0 && <span>{tx("Olib tashlandi")}: {removedCount}</span>}</div>
          {!ready && !blocked && hasExisting && <p className="xi-note"><AlertTriangle size={15} />{tx("Bu yozuvlar bazada bor. Baribir qo'shish uchun yuqorida «Yana qo'shilsin»ni tanlang.")}</p>}
          <div className="backup-actions">
            {plan.counts.error > 0 && <button type="button" className="backup-btn" onClick={saveErrors}><Download size={16} />{tx("Xato qatorlar")}</button>}
            {plan.counts.error > 0 && !blocked && <button type="button" className="backup-btn xi-remove" onClick={removeErrors}><Trash2 size={16} />{tx("Xatolarni olib tashlash")}</button>}
            {removedCount > 0 && <button type="button" className="backup-btn" onClick={() => setRemoved({})}><RotateCcw size={16} />{tx("Xatolarni qaytarish")}</button>}
            <button type="button" className="backup-btn primary" disabled={!ready || Boolean(blocked)} onClick={() => setConfirming(true)}><UploadCloud size={16} />{tx("Bazaga yozish")}</button>
          </div>
        </div>
      </fieldset>}

      {progress && <div className="xi-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div><RefreshCw size={16} className="spin" />{progress.total ? `${tx("Bazaga yozilmoqda")}: ${progress.done} / ${progress.total}` : tx("Baza tekshirilmoqda...")} <span>{tx("Sahifani yopmang.")}</span></div>
        <i><em style={{ width: `${percent}%` }} /></i>
      </div>}

      <ConfirmDialog
        open={confirming}
        title={tx("Bazaga yozilsinmi?")}
        message={`${tx("Yangi")}: ${plan?.counts.new || 0}. ${tx("Yangilanadi")}: ${plan?.counts.update || 0}. ${tx("Xato, kiritilmaydi")}: ${plan?.counts.error || 0}.${plan?.counts.again ? ` ${tx("Bazada bor, takror qo'shiladi")}: ${plan.counts.again}.` : ""}`}
        confirmLabel={tx("Ha, yozish")}
        onCancel={() => setConfirming(false)}
        onConfirm={run}
      />
    </div>
  );
}
