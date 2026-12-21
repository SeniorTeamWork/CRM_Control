import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, Crown, Eye, EyeOff, KeyRound, LayoutGrid, Monitor, MonitorSmartphone, Pencil, RefreshCw, User, Users, Wifi, X } from "lucide-react";
import { ACCESS_SECTIONS, createCredentials, expandEmployeePermissions } from "../data/accessStore";
import { dokonXodimlari, parolEslatmalari, parolEslatmasiniYoz, xodimHisobiniYangila, xodimMalumotiniYangila } from "../supabase/mijozLoyiha";
import { ONLINE_WINDOW_MS, formatExact, formatRelative, formatShort } from "./tenantPresence";
import "./superAdminTenant.css";

const initials = (name) => String(name || "").split(/\s+/).map((part) => part.match(/[\p{L}\p{N}]/u)?.[0] || "").join("").slice(0, 2).toLocaleUpperCase("uz-UZ") || "?";
const fullName = (row) => [row.ism, row.familiya].filter(Boolean).join(" ") || (row.rol === "direktor" ? "Direktor" : "Xodim");
const passwordKey = (row) => (row.rol === "direktor" ? "director" : String(row.ilova_id || row.id));
const meta = (row) => (row?.malumot && typeof row.malumot === "object" ? row.malumot : {});
const isOnline = (row, clock) =>Boolean(row.oxirgi_faollik) && clock - new Date(row.oxirgi_faollik).getTime() <= ONLINE_WINDOW_MS;

function StaffStatus({ row, clock }) {
  const online = isOnline(row, clock);
  return <span className={`sa-live is-${online ? "online" : row.oxirgi_faollik ? "offline" : "never"}`} title={row.oxirgi_faollik ? `Oxirgi faollik: ${formatExact(row.oxirgi_faollik)}` : "Hali kirmagan"}><i aria-hidden="true"/>{online ? "Online" : row.oxirgi_faollik ? formatRelative(row.oxirgi_faollik, clock) : "Kirmagan"}</span>;
}

// Login/parolni almashtirish oynasi (direktor yoki xodim uchun).
function CredentialsDialog({ tenant, row, onClose, onSaved }) {
  const [login, setLogin] = useState(row.login || "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Yangi parol saqlangach: bir marta ko'rsatiladi (nusxalab mijozga berish uchun), keyin faqat xesh qoladi.
  const [done, setDone] = useState(null);
  const [showDone, setShowDone] = useState(false);
  const [copiedDone, setCopiedDone] = useState(false);
  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const normalized = login.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,}$/.test(normalized)) { setError("Login kamida 3 belgi: lotin harflari, raqam, nuqta, chiziqcha."); return; }
    if (password && password.length < 8) { setError("Yangi parol kamida 8 belgidan iborat bo‘lsin."); return; }
    if (password !== confirm) { setError("Parollar bir xil emas."); return; }
    if (!password && normalized === String(row.login || "").toLowerCase()) { setError("Login yoki parolni o‘zgartiring."); return; }
    setBusy(true); setError("");
    try {
      const hisob = password ? await createCredentials(normalized, password) : { login: normalized };
      const updated = await xodimHisobiniYangila(tenant, row, hisob);
      if (password) {
        // Super Admin keyin ko'ra olishi uchun parol yopiq jadvalga ham yoziladi.
        const remembered = await parolEslatmasiniYoz({ dokonId: tenant.id, xodim: passwordKey(row), login: normalized, parol: password });
        setDone({ updated, login: normalized, password, remembered });
        setBusy(false);
      }
      else onSaved(updated, false);
    } catch (err) {
      setError(err.message || "Saqlab bo‘lmadi.");
      setBusy(false);
    }
  };
  if (done) {
    const finish = () => onSaved(done.updated, true, done.remembered ? { login: done.login, parol: done.password } : null);
    const copyDone = async () => { await navigator.clipboard?.writeText(`Login: ${done.login}
Parol: ${done.password}`); setCopiedDone(true); window.setTimeout(() => setCopiedDone(false), 1600); };
    return <div className="sa-modal" onClick={finish}><div className="sa-dialog" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="sa-close" onClick={finish} aria-label="Yopish"><X size={18}/></button>
      <div className="sa-dialog-head"><span className="sa-dialog-icon"><KeyRound size={18}/></span><div><h2>Saqlandi</h2><p>{done.remembered ? "Yangi kirish ma’lumotlari. Parol Super Admin panelida saqlandi — keyin ham ko‘z belgisi bilan ko‘rish mumkin." : "Yangi kirish ma’lumotlari. Parol eslatmasi saqlanmadi (Edge Function yoki SQL hali yangilanmagan) — hozir nusxalab oling."}</p></div></div>
      <div className="sa-current-login"><span>Login</span><code>{done.login}</code></div>
      <div className="sa-current-login"><span>Parol</span><code>{showDone ? done.password : "•".repeat(Math.min(done.password.length, 12))}</code><button type="button" onClick={() => setShowDone((value) => !value)} aria-label={showDone ? "Parolni yashirish" : "Parolni ko‘rsatish"}>{showDone ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div>
      <div className="sa-done-actions"><button type="button" className="sa-ghost-btn" onClick={copyDone}><Copy size={15}/> {copiedDone ? "Nusxalandi" : "Nusxalash"}</button><button type="button" className="sa-primary" onClick={finish}>Tayyor</button></div>
    </div></div>;
  }
  return <div className="sa-modal" onClick={busy ? undefined : onClose}><form className="sa-dialog" onSubmit={submit} onClick={(event) => event.stopPropagation()}>
    <button type="button" className="sa-close" onClick={onClose} disabled={busy} aria-label="Yopish"><X size={18}/></button>
    <div className="sa-dialog-head"><span className="sa-dialog-icon"><KeyRound size={18}/></span><div><h2>{row.rol === "direktor" ? "Direktor hisobi" : fullName(row)}</h2><p>Login va parolni almashtirish. Yangi parol saqlangach, eski parol bilan kirilgan sessiyalar yopiladi.</p></div></div>
    <div className="sa-current-login"><span>Hozirgi login</span><code>{row.login || "—"}</code>{row.login && login.trim().toLowerCase() !== String(row.login).toLowerCase() && <button type="button" onClick={() => setLogin(row.login)}>Qaytarish</button>}</div>
    <label>Yangi login<input autoFocus autoComplete="off" value={login} onChange={(event) => { setError(""); setLogin(event.target.value.replace(/\s/g, "")); }}/><small className="sa-field-hint">O‘zgartirmasangiz eski login saqlanib qoladi.</small></label>
    <label>Yangi parol (ixtiyoriy)<div className="sa-password"><input type={show ? "text" : "password"} autoComplete="new-password" placeholder="Kamida 8 belgi" value={password} onChange={(event) => { setError(""); setPassword(event.target.value); }}/><button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? "Parolni yashirish" : "Parolni ko‘rsatish"}>{show ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div><small className="sa-field-hint">Bo‘sh qoldirsangiz eski parol saqlanib qoladi.</small></label>
    <label>Yangi parolni tasdiqlang<div className="sa-password"><input type={show ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(event) => { setError(""); setConfirm(event.target.value); }}/><button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? "Parolni yashirish" : "Parolni ko‘rsatish"}>{show ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label>
    {error && <p role="alert" className="sa-field-error">{error}</p>}
    <button className="sa-primary" disabled={busy}><KeyRound size={16}/> {busy ? "Saqlanmoqda..." : "Saqlash"}</button>
  </form></div>;
}

// Saqlangan parol: yashirin, ko'z belgisi bilan ochiladi.
function PasswordCell({ entry }) {
  const [show, setShow] = useState(false);
  if (!entry?.parol) return <span className="sa-pass-none" title="Parol Super Admin orqali o‘rnatilmagan">—</span>;
  return <span className="sa-pass-cell"><code>{show ? entry.parol : "•".repeat(Math.min(entry.parol.length, 10))}</code><button type="button" onClick={() => setShow((value) => !value)} aria-label={show ? "Parolni yashirish" : "Parolni ko‘rsatish"}>{show ? <EyeOff size={15}/> : <Eye size={15}/>}</button></span>;
}

const SECTION_GROUPS = ACCESS_SECTIONS.reduce((groups, section) => {
  const name = section.group || "Asosiy";
  const found = groups.find((group) => group.name === name);
  if (found) found.items.push(section); else groups.push({ name, items: [section] });
  return groups;
}, []);

// Foydalanuvchiga qaysi bo'limlar ochiqligini belgilash (direktor yoki xodim).
function SectionsDialog({ tenant, row, onClose, onSaved }) {
  const isDirector = row.rol === "direktor";
  const allIds = ACCESS_SECTIONS.map((section) => section.id);
  const [selected, setSelected] = useState(() => {
    const info = meta(row);
    if (isDirector) return new Set(Array.isArray(info.allowedSections) ? [...info.allowedSections, "settings"] : allIds);
    const raw = Array.isArray(info.permissions) ? info.permissions : Array.isArray(row.ruxsatlar) ? row.ruxsatlar : [];
    return new Set(expandEmployeePermissions(raw));
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const locked = (id) => isDirector && id === "settings";
  const toggle = (id) => { if (locked(id)) return; setSelected((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; }); };
  const allOn = allIds.every((id) => selected.has(id));
  const toggleAll = () => setSelected(allOn ? new Set(isDirector ? ["settings"] : []) : new Set(allIds));
  const save = async () => {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const list = allIds.filter((id) => selected.has(id));
      const updated = isDirector
        ? await xodimMalumotiniYangila(tenant, row, { director: { allowedSections: allOn ? null : list.filter((id) => id !== "settings") } })
        : await xodimMalumotiniYangila(tenant, row, { permissions: list });
      onSaved(updated);
    } catch (err) { setError(err.message || "Saqlab bo‘lmadi."); setBusy(false); }
  };
  return <div className="sa-modal" onClick={busy ? undefined : onClose}><div className="sa-dialog sa-sections-dialog" onClick={(event) => event.stopPropagation()}>
    <button type="button" className="sa-close" onClick={onClose} disabled={busy} aria-label="Yopish"><X size={18}/></button>
    <div className="sa-dialog-head"><span className="sa-dialog-icon"><LayoutGrid size={18}/></span><div><h2>{isDirector ? "Direktor" : fullName(row)} — bo‘limlar</h2><p>Belgilangan bo‘limlargina ochiladi. O‘zgarish bir necha soniyada ilovaga yetib boradi.</p></div></div>
    <button type="button" className={`sa-sec-all${allOn ? " is-on" : ""}`} onClick={toggleAll}><span className="sa-sec-box">{allOn && <Check size={12}/>}</span>Hammasi ({selected.size}/{allIds.length})</button>
    <div className="sa-sec-groups">
      {SECTION_GROUPS.map((group) => <div key={group.name} className="sa-sec-group"><small>{group.name}</small>
        {group.items.map((section) => { const on = selected.has(section.id); return <button type="button" key={section.id} className={`sa-sec-item${on ? " is-on" : ""}`} onClick={() => toggle(section.id)} disabled={locked(section.id)} title={locked(section.id) ? "Direktor uchun Sozlamalar doim ochiq" : ""}><span className="sa-sec-box">{on && <Check size={12}/>}</span>{section.label}</button>; })}
      </div>)}
    </div>
    {error && <p role="alert" className="sa-field-error">{error}</p>}
    <button type="button" className="sa-primary" onClick={save} disabled={busy || (!isDirector && !selected.size)}><Check size={16}/> {busy ? "Saqlanmoqda..." : "Saqlash"}</button>
  </div></div>;
}

// Super Admin: bitta mijozning ichi — holat, faollik, xodimlar va ularning hisoblari.
export default function TenantDetail({ tenant, status, clock, onBack, onEditTenant, LiveBadge, statusFor, isBranch = false }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [notice, setNotice] = useState("");
  const [sectionsFor, setSectionsFor] = useState(null);
  const [passwords, setPasswords] = useState({});
  const [deviceBusy, setDeviceBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    parolEslatmalari(tenant.id).then(({ list }) => {
      if (!alive) return;
      setPasswords(Object.fromEntries(list.map((item) => [String(item.xodim), item])));
    });
    return () => { alive = false; };
  }, [tenant.id]);

  const flash = (text) => { setNotice(text); window.setTimeout(() => setNotice(""), 4000); };

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try { setRows(await dokonXodimlari(tenant)); } catch (err) { setError(err.message || "Xodimlarni yuklab bo‘lmadi."); } finally { setLoading(false); }
  }, [tenant]);
  useEffect(() => { load(); }, [load]);
  // Onlayn holat yangilanib tursin
  useEffect(() => { const timer = window.setInterval(load, 30000); return () => window.clearInterval(timer); }, [load]);

  const director = rows.find((row) => row.rol === "direktor");
  const staff = rows.filter((row) => row.rol !== "direktor");
  const who = status.activeUser || status.lastLoginBy;

  const replaceRow = (updated) => setRows((items) => items.map((item) => (item.id === updated.id ? updated : item)));
  const saved = (updated, passwordChanged, remembered) => {
    replaceRow(updated);
    if (remembered) setPasswords((map) => ({ ...map, [passwordKey(updated)]: { xodim: passwordKey(updated), ...remembered } }));
    flash(`${updated.rol === "direktor" ? "Direktor" : fullName(updated)}: ${passwordChanged ? "login va parol" : "login"} saqlandi.`);
    setEditing(null);
  };
  const sectionsSaved = (updated) => {
    replaceRow(updated);
    setSectionsFor(null);
    flash(`${updated.rol === "direktor" ? "Direktor" : fullName(updated)}: bo‘limlar saqlandi.`);
  };
  const singleDevice = meta(director).deviceMode === "single";
  const setDeviceMode = async (mode) => {
    if (!director || deviceBusy || (mode === "single") === singleDevice) return;
    setDeviceBusy(true);
    try {
      replaceRow(await xodimMalumotiniYangila(tenant, director, { director: { deviceMode: mode } }));
      flash(mode === "single" ? "1 qurilma rejimi yoqildi: har bir hisob bilan bir vaqtda faqat bitta qurilmada ishlanadi." : "Bir nechta qurilma rejimi yoqildi.");
    } catch (err) { setError(err.message || "Saqlab bo‘lmadi."); } finally { setDeviceBusy(false); }
  };
  const sectionCount = (row) => {
    const info = meta(row);
    if (row.rol === "direktor") return Array.isArray(info.allowedSections) ? `${info.allowedSections.length + 1}/${ACCESS_SECTIONS.length}` : "Hammasi";
    const raw = Array.isArray(info.permissions) ? info.permissions : Array.isArray(row.ruxsatlar) ? row.ruxsatlar : [];
    return `${expandEmployeePermissions(raw).length}/${ACCESS_SECTIONS.length}`;
  };

  return <section className="sa-tenant-detail">
    <div className="sa-tenant-top">
      <button className="app-back-button sa-back" type="button" onClick={onBack}><ArrowLeft size={17}/> Orqaga</button>
      <div className="sa-tenant-hero">
        <span className="sa-avatar sa-tenant-avatar">{initials(tenant.name)}</span>
        <div className="sa-tenant-hero-text"><h2>{tenant.name}{isBranch && <em className="sa-branch-tag">Filial</em>}</h2><p>{[tenant.domain, tenant.phone].filter(Boolean).join(" · ") || "—"}{tenant.createdAt ? ` · Qo‘shilgan: ${formatShort(tenant.createdAt)}` : ""}</p></div>
        <LiveBadge status={status}/>
        <div className="sa-tenant-actions">
          {!isBranch && <button type="button" className="sa-ghost-btn" onClick={() => onEditTenant(tenant)}><Pencil size={15}/> Tahrirlash</button>}
        </div>
      </div>
    </div>

    <div className="sa-stats">
      <article className="sa-stat"><span className="green"><Wifi size={21}/></span><div><small>Oxirgi faollik</small><strong className="sa-stat-text">{status.state === "online" ? "Hozir online" : status.lastSeen ? formatRelative(status.lastSeen, clock) : "Kirmagan"}</strong></div></article>
      <article className="sa-stat"><span className="blue"><User size={21}/></span><div><small>Oxirgi kirish</small><strong className="sa-stat-text" title={status.lastLoginAt ? formatExact(status.lastLoginAt) : ""}>{status.lastLoginAt ? `${formatRelative(status.lastLoginAt, clock)}${who ? ` · ${who.name}` : ""}` : "—"}</strong></div></article>
    </div>


    <article className="sa-card sa-device-card">
      <div className="sa-device-text"><b><MonitorSmartphone size={17}/> Qurilmalar</b><small>{singleDevice ? "Har bir login bilan bir vaqtda faqat bitta qurilmada ishlanadi — boshqa joyda kirilsa, oldingisi chiqariladi." : "Bitta login bilan bir nechta qurilmada bir vaqtda ishlash mumkin."}</small></div>
      <div className="sa-device-switch" role="group" aria-label="Qurilma rejimi">
        <button type="button" className={singleDevice ? "is-on" : ""} disabled={!director || deviceBusy} onClick={() => setDeviceMode("single")}><Monitor size={15}/> 1 qurilma</button>
        <button type="button" className={!singleDevice ? "is-on" : ""} disabled={!director || deviceBusy} onClick={() => setDeviceMode("multi")}><MonitorSmartphone size={15}/> Bir nechta qurilma</button>
      </div>
    </article>

    {notice && <div className="sa-tenant-notice" role="status">{notice}</div>}
    {error && <div className="sa-tenant-error" role="alert">{error} <button type="button" onClick={load}>Qayta urinish</button></div>}

    <article className="sa-card">
      <div className="sa-card-title"><div><Crown/> Direktor</div></div>
      {director ? <div className="sa-staff-row is-director">
        <span className="sa-avatar">{initials(fullName(director))}</span>
        <div className="sa-staff-name"><b>{fullName(director)}</b><small>Login: <code>{director.login || "—"}</code> · Parol: <PasswordCell entry={passwords.director}/></small></div>
        <StaffStatus row={director} clock={clock}/>
        <button type="button" className="sa-copy" onClick={() => setSectionsFor(director)}><LayoutGrid size={15}/> Bo‘limlar ({sectionCount(director)})</button>
        <button type="button" className="sa-copy" onClick={() => setEditing(director)}><KeyRound size={15}/> Login / parol</button>
      </div> : <div className="sa-empty">{loading ? "Yuklanmoqda..." : "Direktor hisobi topilmadi."}</div>}
    </article>

    <article className="sa-card">
      <div className="sa-card-title"><div><Users/> Xodimlar</div><button type="button" onClick={load} disabled={loading}><RefreshCw size={14}/> Yangilash</button></div>
      {staff.length ? <div className="sa-table-wrap"><table><thead><tr><th>Xodim</th><th>Lavozim</th><th>Login</th><th>Parol</th><th>Hisob</th><th>Holat</th><th>Oxirgi kirish</th><th/></tr></thead><tbody>
        {staff.map((row) => <tr key={row.id}>
          <td><span className="sa-avatar">{initials(fullName(row))}</span><b>{fullName(row)}</b></td>
          <td>{row.lavozim || "—"}</td>
          <td><code>{row.login || "—"}</code></td>
          <td><PasswordCell entry={passwords[passwordKey(row)]}/></td>
          <td><span className={`sa-account ${row.holat === "active" && row.hisob_faol !== false ? "is-active" : "is-off"}`}>{row.holat === "active" && row.hisob_faol !== false ? "Faol" : "Faol emas"}</span></td>
          <td><StaffStatus row={row} clock={clock}/></td>
          <td title={row.oxirgi_kirish ? formatExact(row.oxirgi_kirish) : ""}>{row.oxirgi_kirish ? formatRelative(row.oxirgi_kirish, clock) : "—"}</td>
          <td><div className="sa-row-actions"><button type="button" className="sa-copy" onClick={() => setSectionsFor(row)}><LayoutGrid size={15}/> Bo‘limlar ({sectionCount(row)})</button><button type="button" className="sa-copy" onClick={() => setEditing(row)}><KeyRound size={15}/> Login / parol</button></div></td>
        </tr>)}
      </tbody></table></div> : <div className="sa-empty">{loading ? "Yuklanmoqda..." : "Bu mijozda hali xodim yo‘q."}</div>}
    </article>

    {editing && <CredentialsDialog tenant={tenant} row={editing} onClose={() => setEditing(null)} onSaved={saved}/>}
    {sectionsFor && <SectionsDialog tenant={tenant} row={sectionsFor} onClose={() => setSectionsFor(null)} onSaved={sectionsSaved}/>}
  </section>;
}
