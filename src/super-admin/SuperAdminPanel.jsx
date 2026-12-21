import { smartMatch } from "../data/smartSearch";
import { useEffect, useMemo, useRef, useState } from "react";
import osonsavdoLogo from "../assets/brand/osonsavdo-logo.svg";
import { Activity, ArrowLeft, BellRing, Building2, CheckCircle2, CircleAlert, Crown, Eye, EyeOff, Headphones, HelpCircle, Link, LogOut, Menu, Pencil, Plus, Search, Send, Settings, ShieldCheck, TicketCheck, Trash2, User, Users, X } from "lucide-react";
import { readAdminData, saveAdminData, tenantLink } from "./tenantStorage";
import { direktorHisobiniYoz, mijozniOchir, superAdminTokeni, tayyorBolishiniKut, yangiMijozYarat } from "../supabase/mijozLoyiha";
import { createCredentials } from "../data/accessStore";
import PhoneInput from "../components/PhoneInput";
import SuperAdminSettings, { adminInitials } from "./SuperAdminSettings";
import TenantDetail from "./TenantDetail";
import { formatExact, formatRelative, formatShort, resolveTenantErrors, systemHealth, tenantLiveStatus, useLivePresence } from "./tenantPresence";
import "./superAdmin.css";
import "./superAdminEnhancements.css";
import "./superAdminExact.css";
import "./superAdminScroll.css";
import "./superAdminCompact.css";
import "./superAdminMobile.css";
import "./superAdminLive.css";
import "./superAdminBrand.css";
import "./superAdminDialogs.css";

const now = () => new Date().toISOString();
// Faqat harf/raqamlardan bosh harf olinadi: "Sam (filial)" -> "SF", qavs yoki belgi emas.
const initials = (name) => String(name || "").split(/\s+/).map((part) => part.match(/[\p{L}\p{N}]/u)?.[0] || "").join("").slice(0, 2).toLocaleUpperCase("uz-UZ") || "?";

export default function SuperAdminPanel({ onLogout }) {
  const [data, setData] = useState(readAdminData); const [tab, setTab] = useState("panel"); const [tabHistory, setTabHistory] = useState([]); const [sidebarOpen, setSidebarOpen] = useState(false); const [form, setForm] = useState(false); const [supportTicketId, setSupportTicketId] = useState(""); const [newMessageModal, setNewMessageModal] = useState(() => { const saved = readAdminData(); return saved.preferences.messagePopup && saved.tickets.some((ticket) => ticket.unread); });
  const [openTenantId, setOpenTenantId] = useState(""); const [editingTenant, setEditingTenant] = useState(null); const [companyNameDraft, setCompanyNameDraft] = useState(""); const [deleting, setDeleting] = useState(null);
  const [draft, setDraft] = useState(() => ({ name: "", domain: "", phone: "", directorLogin: "", directorPassword: "" })); const [creating, setCreating] = useState(null); const unmounted = useRef(false);
  // Yangi do'kon direktorining hisobi (faqat xesh) — loyiha tayyor bo'lgach o'sha loyihaga yoziladi.
  const pendingDirectors = useRef({}); const [showDirectorPassword, setShowDirectorPassword] = useState(false);
  const [formError, setFormError] = useState(""); const [copied, setCopied] = useState(""); const [query, setQuery] = useState("");
  const tenants = data.tenants;
  // Jonli holat: har 5 soniyada va mijoz tabidagi o'zgarishda yangilanadi.
  const { presence, now: clock, refresh: refreshPresence } = useLivePresence();
  const live = useMemo(() => Object.fromEntries(tenants.map((tenant) => [tenant.id, tenantLiveStatus(presence[tenant.id], clock)])), [tenants, presence, clock]);
  const online = tenants.filter((tenant) => live[tenant.id]?.state === "online").length;
  const save = (next) => { setData(next); saveAdminData(next); };
  useEffect(() => {
    const refreshMessages = () => setData(readAdminData());
    const interval = window.setInterval(refreshMessages, 1500);
    window.addEventListener("storage", refreshMessages);
    return () => { window.clearInterval(interval); window.removeEventListener("storage", refreshMessages); };
  }, []);
  // StrictMode (dev) effektni ikki marta ishga tushiradi: qayta o'rnatilganda belgini tiklaymiz.
  useEffect(() => { unmounted.current = false; return () => { unmounted.current = true; }; }, []);
  // Yangi mijoz: Edge Function Supabase'da do'kon uchun alohida loyiha ochadi, keyin u tayyor bo'lguncha kutamiz.
  const waitForProject = async (tenant) => {
    setCreating({ state: "creating", tenant, message: "Loyiha tayyorlanmoqda va CRM jadvallari o‘rnatilmoqda (1–2 daqiqa)..." });
    try {
      // Supabase yangi serverni 2–5 daqiqada ishga tushiradi: o'tgan vaqt va bosqich ko'rinib tursin.
      const startedAt = Date.now();
      const onHolat = (javob) => {
        const seconds = Math.round((Date.now() - startedAt) / 1000);
        const stage = javob.loyiha_holati ? `Supabase server ishga tushirilmoqda (${javob.loyiha_holati})` : "CRM jadvallari o‘rnatilmoqda";
        setCreating((current) => current && { ...current, message: `${stage}... ${seconds} soniya o‘tdi. Odatda 2–5 daqiqa davom etadi, sahifani yopmang.` });
      };
      const tayyor = await tayyorBolishiniKut(tenant.id, { bekor: () => unmounted.current, onHolat });
      if (!tayyor || unmounted.current) return;
      const director = pendingDirectors.current[tenant.id];
      if (director) {
        setCreating((current) => current && { ...current, message: "Direktor hisobi yaratilmoqda..." });
        await direktorHisobiniYoz({ dokonId: tenant.id, taklif: tenant.invite, hisob: director });
        delete pendingDirectors.current[tenant.id];
      }
      if (!unmounted.current) setCreating({ state: "ready", tenant, message: director ? `Tayyor! Mijoz direktori “${director.login}” logini va siz kiritgan parol bilan kiradi. Taklif havolasini mijozga yuboring.` : "Tayyor! Taklif havolasini mijozga yuboring." });
    } catch (error) {
      if (!unmounted.current) setCreating({ state: "error", tenant, message: error.message });
    }
  };
  const addTenant = async (event) => {
    event.preventDefault();
    const name = draft.name.trim();
    if (!name || creating) return;
    // Telefon ixtiyoriy, lekin yozilgan bo'lsa to'liq bo'lsin: +998 va 9 ta raqam.
    const phoneDigits = draft.phone.replace(/\D/g, "");
    if (phoneDigits.length > 3 && phoneDigits.length < 12) { setFormError("Telefon raqami to‘liq emas: +998 dan keyin 9 ta raqam kerak."); return; }
    // Mijoz direktori kiradigan login va parol
    const directorLogin = draft.directorLogin.trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,}$/.test(directorLogin)) { setFormError("Direktor logini kamida 3 belgi: lotin harflari, raqam, nuqta, chiziqcha."); return; }
    if (draft.directorPassword.length < 8) { setFormError("Direktor paroli kamida 8 belgidan iborat bo‘lsin."); return; }
    if (directorLogin === String(data.account?.login || "").toLowerCase()) { setFormError("Direktor logini Super Admin loginidan farq qilsin."); return; }
    setFormError("");
    const phone = phoneDigits.length === 12 ? draft.phone : "";
    // Yangi mijoz Super Admin kirganda olingan kalit bilan yaratiladi. Kalit yo'q bo'lsa (masalan, avvalgi
    // versiyada kirilgan) — qayta kirish kerak.
    if (!superAdminTokeni()) { setCreating({ state: "relogin", message: "Xavfsizlik uchun Super Admin hisobiga qayta kiring. Shundan keyin yangi mijoz parol so‘ramasdan yaratiladi." }); return; }
    setCreating({ state: "creating", message: "Supabase'da yangi loyiha ochilmoqda..." });
    try {
      const result = await yangiMijozYarat({ login: data.account?.login, nomi: name, domen: draft.domain.trim(), telefon: phone });
      const tenant = { name, domain: draft.domain.trim(), phone, id: result.dokon_id, invite: result.taklif_kodi, status: "online", createdAt: now(), lastSeen: now(), errors: [] };
      // Parol brauzerdan ochiq holda chiqmaydi: faqat xesh va salt saqlanadi.
      pendingDirectors.current[tenant.id] = { ...await createCredentials(directorLogin, draft.directorPassword), resetVersion: 1 };
      const current = readAdminData();
      save({ ...current, tenants: [tenant, ...current.tenants.filter((item) => item.id !== tenant.id)] });
      setDraft({ name: "", domain: "", phone: "", directorLogin: "", directorPassword: "" }); setShowDirectorPassword(false);
      setTab("clients");
      await waitForProject(tenant);
    } catch (error) {
      setCreating(/Sessiya eskirgan/.test(error.message)
        ? { state: "relogin", message: "Sessiya eskirgan. Super Admin hisobiga qayta kiring." }
        : { state: "error", message: error.message });
    }
  };
  const closeTenantForm = () => { setForm(false); if (creating?.state !== "creating") setCreating(null); };
  const retryTenant = () => (creating?.tenant ? waitForProject(creating.tenant) : setCreating(null));
  const openTenantEditor = (tenant) => { setEditingTenant(tenant); setCompanyNameDraft(tenant.name || ""); setDeleting(null); };
  const closeTenantEditor = () => { if (deleting?.busy) return; setEditingTenant(null); setDeleting(null); };
  // Mijozni o'chirish: Edge Function uning Supabase loyihasini ham o'chiradi.
  const deleteTenant = async () => {
    if (!editingTenant || !deleting?.password || deleting.busy) return;
    setDeleting({ ...deleting, busy: true, error: "" });
    try {
      await mijozniOchir({ login: data.account?.login, parol: deleting.password, dokonId: editingTenant.id });
      const current = readAdminData();
      save({ ...current, tenants: current.tenants.filter((tenant) => tenant.id !== editingTenant.id) });
      setEditingTenant(null);
      setDeleting(null);
    } catch (error) {
      setDeleting((current) => current && { ...current, busy: false, error: error.message });
    }
  };
  const updateTenantCompanyName = (event) => { event.preventDefault(); const name = companyNameDraft.trim(); if (!editingTenant || !name) return; save({ ...data, tenants: data.tenants.map((tenant) => tenant.id === editingTenant.id ? { ...tenant, name } : tenant) }); setEditingTenant(null); };
  const copy = async (tenant) => { await navigator.clipboard?.writeText(tenantLink(tenant)); setCopied(tenant.id); setTimeout(() => setCopied(""), 1600); };
  const alerts = useMemo(() => tenants.flatMap((tenant) => [
    ...(live[tenant.id]?.openErrors || []).map((error) => ({ ...error, tenant })),
    ...(tenant.errors || []).map((error, index) => ({ id: `legacy-${index}`, legacy: true, ...error, tenant })),
  ]).sort((a, b) => new Date(b.lastAt || b.at || 0) - new Date(a.lastAt || a.at || 0)), [tenants, live]);
  // Javob kutayotgan murojaatlar: oxirgi xabar mijozdan kelgan bo'lsa.
  const openTickets = data.tickets.filter((ticket) => { const last = (ticket.messages || []).at(-1); return last ? last.sender === "customer" : Boolean(ticket.unread); }).length;
  const health = systemHealth({ openErrorCount: alerts.length, onlineCount: online, tenantCount: tenants.length, now: clock });
  const resolveAlert = (alert) => { if (alert.legacy) save({ ...data, tenants: tenants.map((tenant) => tenant.id === alert.tenant.id ? { ...tenant, errors: [] } : tenant) }); else { resolveTenantErrors(alert.tenant.id, alert.id); refreshPresence(); } };
  const unreadTickets = data.tickets.filter((ticket) => ticket.unread); const unreadMessages = unreadTickets.length; const latestUnread = [...unreadTickets].sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt))[0]; const latestCustomerName = latestUnread ? (tenants.find((tenant) => tenant.id === latestUnread.tenantId)?.name || latestUnread.customerName || "Mijoz") : "Mijoz";
  const visibleTenants = tenants.filter((tenant) => smartMatch(query, tenant.name, tenant.domain, tenant.phone));
  const navigateTab = (nextTab) => { if (nextTab !== tab) { setTabHistory((items) => [...items, tab]); setTab(nextTab); } };
  const goBack = () => { const previous = tabHistory.at(-1); if (previous) { setTab(previous); setTabHistory((items) => items.slice(0, -1)); } else { onLogout(); } };
  const openTenant = (tenant) => { setOpenTenantId(tenant.id); navigateTab("tenant"); };
  const openedTenant = tenants.find((tenant) => tenant.id === openTenantId);
  const closeSidebar = () => setSidebarOpen(false);
  const selectTab = (nextTab) => { navigateTab(nextTab); window.setTimeout(closeSidebar, 170); }; const openNewMessage = () => { if (!latestUnread) return; save({ ...data, tickets: data.tickets.map((ticket) => ticket.id === latestUnread.id ? { ...ticket, unread: false } : ticket) }); setSupportTicketId(latestUnread.id); setNewMessageModal(false); navigateTab("support"); };
  const nav = [["panel", "Boshqaruv paneli", Crown], ["monitor", "Live Monitoring", Activity], ["clients", "Barcha mijozlar", Users], ["support", "Yordam markazi", Headphones], ["settings", "Sozlamalar", Settings]];
  const idleMinutes = data.preferences.idleMinutes; const titleBadge = data.preferences.titleBadge;
  // Sozlamalarda tanlangan vaqt davomida harakat bo'lmasa, avtomatik chiqish.
  useEffect(() => {
    const limit = idleMinutes * 60 * 1000; let timer = window.setTimeout(onLogout, limit);
    const reset = () => { window.clearTimeout(timer); timer = window.setTimeout(onLogout, limit); };
    const events = ["pointerdown", "keydown", "wheel", "touchstart"];
    events.forEach((name) => window.addEventListener(name, reset, { passive: true }));
    return () => { window.clearTimeout(timer); events.forEach((name) => window.removeEventListener(name, reset)); };
  }, [idleMinutes, onLogout]);
  // Brauzer tab nomida o'qilmagan xabarlar soni.
  useEffect(() => {
    const original = document.title;
    document.title = titleBadge && unreadMessages > 0 ? `(${unreadMessages > 99 ? "99+" : unreadMessages}) osonsavdo` : "osonsavdo";
    return () => { document.title = original; };
  }, [titleBadge, unreadMessages]);
  return <div className={`sa-layout ${sidebarOpen ? "sidebar-open" : ""}`}><aside className={sidebarOpen ? "is-open" : ""}><button type="button" className="sa-sidebar-close" aria-label="Menyuni yopish" onClick={closeSidebar}><X size={20}/></button><div className="sa-brand"><img className="sa-brand-logo" src={osonsavdoLogo} alt="osonsavdo" draggable={false}/></div><nav>{nav.map(([id, label, Icon]) => <button key={id} onClick={() => selectTab(id)} className={tab === id ? "active" : ""}><Icon size={18}/>{label}</button>)}</nav><div className="sa-side-bottom"><button type="button" className="sa-side-help" onClick={() => navigateTab("support")}><HelpCircle size={16}/>Yordam</button><div className="sa-side-status"><i/>Tizim ishlayapti</div><div className="sa-admin-profile"><span className="sa-admin-avatar" aria-hidden="true">{adminInitials(data.profile.name)}</span><div><b>{data.profile.name || "Super Administrator"}</b><small>Super Admin</small></div><button type="button" aria-label="Hisobdan chiqish" title="Hisobdan chiqish" onClick={onLogout}><LogOut size={15}/></button></div></div></aside>{sidebarOpen && <button type="button" className="sa-sidebar-backdrop is-open" aria-label="Menyuni yopish" onClick={closeSidebar}/>}<div className="sa-content"><header><div><h1><Crown size={24}/> Super Admin</h1><p>Barcha mijoz CRM tizimlari sizning nazoratingizda</p></div><div className="sa-header-tools"><button type="button" className="sa-menu-toggle" aria-label="Menyuni ochish" onClick={() => setSidebarOpen(true)}><Menu size={21}/></button><label className="sa-search"><Search size={18}/><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Mijoz, domen yoki telefon bo'yicha qidiring..."/><kbd>⌘ K</kbd></label><button type="button" className="sa-primary sa-add-client" onClick={() => setForm(true)} aria-label="Yangi mijoz qo‘shish" title="Yangi mijoz qo‘shish"><span className="sa-add-icons" aria-hidden="true"><Plus size={13} strokeWidth={3}/><User size={17} strokeWidth={2.2}/></span><span className="sa-add-text">Yangi mijoz</span></button><button type="button" className="sa-bell" aria-label={`${unreadMessages} ta yangi xabar`} onClick={() => navigateTab("support")}><BellRing size={21}/>{unreadMessages > 0 && <i>{unreadMessages > 99 ? "99+" : unreadMessages}</i>}</button></div></header><main>{tab === "panel" && <Dashboard tenants={visibleTenants} total={tenants.length} online={online} alerts={alerts} openTickets={openTickets} health={health} live={live} clock={clock} onTab={navigateTab} onBack={goBack} onCopy={copy} copied={copied} onEditTenant={openTenantEditor} onOpenTenant={openTenant}/>} {tab === "clients" && <Clients tenants={visibleTenants} live={live} clock={clock} onCopy={copy} copied={copied} onEditTenant={openTenantEditor} onOpenTenant={openTenant}/>} {tab === "monitor" && <Monitoring tenants={visibleTenants} alerts={alerts} live={live} clock={clock} health={health} onResolve={resolveAlert} onOpenTenant={openTenant}/>} {tab === "tenant" && (openedTenant ? <TenantDetail key={openedTenant.id} tenant={openedTenant} status={live[openedTenant.id] || NEVER} clock={clock} onBack={goBack} onEditTenant={openTenantEditor} LiveBadge={LiveBadge} statusFor={(id) => live[id] || tenantLiveStatus(presence[id], clock)}/> : <div className="sa-empty">Mijoz topilmadi.</div>)} {tab === "support" && <Support data={data} save={save} ticketId={supportTicketId}/>} {tab === "settings" && <SuperAdminSettings data={data} save={save} onBack={goBack}/>}</main></div>{form && <div className="sa-modal"><form className="sa-dialog" onSubmit={addTenant}><button type="button" className="sa-close" onClick={closeTenantForm} aria-label="Yopish"><X size={18}/></button><div className="sa-dialog-head"><span className="sa-dialog-icon"><Building2 size={20}/></span><div><h2>Yangi mijoz qo‘shish</h2><p>Mijoz uchun alohida Supabase loyihasi va toza CRM bazasi yaratiladi.</p></div></div>{creating ? <div className={`sa-create-status is-${creating.state === "relogin" ? "error" : creating.state}`} role="status"><div className="sa-create-status-head">{creating.state === "ready" ? <CheckCircle2 size={22}/> : creating.state === "error" || creating.state === "relogin" ? <CircleAlert size={22}/> : <span className="sa-spinner" aria-hidden="true"/>}<b>{creating.state === "ready" ? "Tayyor" : creating.state === "error" ? "Xato" : creating.state === "relogin" ? "Qayta kirish kerak" : "Yaratilmoqda..."}</b></div><p>{creating.message}</p>{creating.state === "ready" && <button type="button" className="sa-primary" onClick={() => copy(creating.tenant)}><Link size={16}/> {copied === creating.tenant.id ? "Nusxalandi" : "Taklif havolasini nusxalash"}</button>}{creating.state === "error" && <button type="button" className="sa-primary" onClick={retryTenant}>Qayta urinish</button>}{creating.state === "relogin" && <button type="button" className="sa-primary" onClick={onLogout}>Qayta kirish</button>}{(creating.state === "ready" || creating.state === "error") && <button type="button" className="sa-ghost-btn" onClick={() => setCreating(null)}>Yana mijoz qo‘shish</button>}</div> : <><label>Kompaniya nomi<input required autoFocus autoComplete="off" placeholder="Masalan: Abbosbek Market" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })}/></label><div className="sa-dialog-row"><label>Domen yoki izoh<input autoComplete="off" placeholder="Ixtiyoriy" value={draft.domain} onChange={(e) => setDraft({ ...draft, domain: e.target.value })}/></label><label>Telefon<PhoneInput className="sa-phone-input" autoComplete="off" value={draft.phone} onChange={(value) => { setFormError(""); setDraft((current) => ({ ...current, phone: value })); }}/></label></div><div className="sa-dialog-section"><b>Mijoz direktorining kirishi</b><small>Mijoz CRM'ga shu login va parol bilan kiradi.</small></div><div className="sa-dialog-row"><label>Login<input required autoComplete="off" name="director-login" placeholder="masalan: abbosbek" value={draft.directorLogin} onChange={(e) => { setFormError(""); setDraft({ ...draft, directorLogin: e.target.value }); }}/></label><label>Parol<div className="sa-password"><input required type={showDirectorPassword ? "text" : "password"} autoComplete="new-password" name="director-password" placeholder="Kamida 8 belgi" value={draft.directorPassword} onChange={(e) => { setFormError(""); setDraft({ ...draft, directorPassword: e.target.value }); }}/><button type="button" onClick={() => setShowDirectorPassword((value) => !value)} aria-label={showDirectorPassword ? "Parolni yashirish" : "Parolni ko‘rsatish"}>{showDirectorPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></label></div>{formError && <p role="alert" className="sa-field-error">{formError}</p>}<button className="sa-primary"><Send size={17}/> Taklif yaratish</button></>}</form></div>}{editingTenant && <div className="sa-modal"><form className="sa-dialog" onSubmit={updateTenantCompanyName}><button type="button" className="sa-close" onClick={closeTenantEditor} aria-label="Yopish"><X size={18}/></button><div className="sa-dialog-head"><span className="sa-dialog-icon"><Pencil size={18}/></span><div><h2>Mijozni tahrirlash</h2><p>Nom direktor va xodimlar interfeysi hamda chek hujjatlarida chiqadi.</p></div></div><label>Kompaniya nomi<input required autoFocus value={companyNameDraft} onChange={(event) => setCompanyNameDraft(event.target.value)}/></label><button className="sa-primary"><Pencil size={16}/> Saqlash</button><div className={`sa-danger-zone${deleting ? " is-open" : ""}`}>{!deleting ? <div className="sa-danger-row"><div><b>Mijozni o‘chirish</b><small>Mijoz va uning Supabase loyihasi butunlay o‘chiriladi.</small></div><button type="button" className="sa-danger-btn" onClick={() => setDeleting({ password: "", busy: false, error: "" })}><Trash2 size={15}/> O‘chirish</button></div> : <><div className="sa-danger-title"><CircleAlert size={18}/><b>“{editingTenant.name}” butunlay o‘chiriladi</b></div><p>Mahsulotlar, sotuvlar, xodimlar va Supabase loyihasi qaytarib bo‘lmaydigan qilib o‘chadi.</p><label>Tasdiqlash uchun Super Admin paroli<input type="password" autoComplete="current-password" autoFocus value={deleting.password} onChange={(event) => setDeleting({ ...deleting, password: event.target.value })} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); deleteTenant(); } }}/></label>{deleting.error && <p role="alert" className="sa-danger-error">{deleting.error}</p>}<div className="sa-danger-actions"><button type="button" className="sa-ghost-btn" disabled={deleting.busy} onClick={() => setDeleting(null)}>Bekor qilish</button><button type="button" className="sa-danger-solid" disabled={deleting.busy || !deleting.password} onClick={deleteTenant}><Trash2 size={15}/> {deleting.busy ? "O‘chirilmoqda..." : "Butunlay o‘chirish"}</button></div></>}</div></form></div>}{newMessageModal && latestUnread && <NewMessageModal customerName={latestCustomerName} count={unreadMessages} onClose={() => setNewMessageModal(false)} onOpen={openNewMessage}/>}</div>;
}

function NewMessageModal({ customerName, count, onClose, onOpen }) { return <div className="sa-new-message-modal" role="dialog" aria-modal="true" aria-labelledby="sa-new-message-title"><div className="sa-new-message-card"><button className="sa-new-message-close" type="button" aria-label="Bildirishnomani yopish" onClick={onClose}><X size={19}/></button><div className="sa-new-message-icon"><Headphones size={26}/><i/></div><span className="sa-new-message-kicker">YANGI YORDAM XABARI</span><h2 id="sa-new-message-title">Sizga yangi xabar keldi</h2><p><b>{customerName}</b> yordam markazi orqali sizga xabar yubordi.</p>{count > 1 && <span className="sa-new-message-count">Yana {count - 1} ta o‘qilmagan xabar bor</span>}<div className="sa-new-message-actions"><button type="button" className="sa-new-message-later" onClick={onClose}>Keyinroq</button><button type="button" className="sa-primary" onClick={onOpen}><Headphones size={17}/> Xabarni ko‘rish</button></div></div></div>; }

function Support({ data, save, ticketId }) {
  const [selectedId, setSelectedId] = useState(ticketId || ""); const [reply, setReply] = useState("");
  const tickets = [...data.tickets].sort((a, b) => new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt));
  const selected = tickets.find((ticket) => ticket.id === selectedId);
  const messages = selected?.messages || (selected?.message ? [{ id: selected.id, sender: "customer", text: selected.message, createdAt: selected.createdAt }] : []);
  const customerName = (ticket) => data.tenants.find((tenant) => tenant.id === ticket.tenantId)?.name || ticket.customerName || "Mijoz";
  const open = (ticket) => { setSelectedId(ticket.id); if (ticket.unread) save({ ...data, tickets: data.tickets.map((item) => item.id === ticket.id ? { ...item, unread: false } : item) }); };
  const send = (event) => { event.preventDefault(); if (!reply.trim() || !selected) return; const timestamp = now(), message = { id: crypto.randomUUID(), sender: "admin", text: reply.trim(), createdAt: timestamp }; save({ ...data, tickets: data.tickets.map((ticket) => ticket.id === selected.id ? { ...ticket, messages: [...(ticket.messages || []), message], updatedAt: timestamp, unread: false } : ticket) }); setReply(""); };
  return <section className="sa-support"><article className="sa-card sa-support-list"><div className="sa-card-title"><div><Headphones/> Yordam xabarlari</div><span>{tickets.filter((ticket) => ticket.unread).length} yangi</span></div>{tickets.length ? tickets.map((ticket) => { const last = (ticket.messages || []).at(-1)?.text || ticket.message || ""; return <button type="button" className={`sa-conversation ${selected?.id === ticket.id ? "selected" : ""}`} onClick={() => open(ticket)} key={ticket.id}><span className="sa-avatar">{initials(customerName(ticket))}</span><span><b>{customerName(ticket)} {ticket.unread && <em>Yangi</em>}</b><small>{last}</small></span><time>{new Date(ticket.updatedAt || ticket.createdAt).toLocaleString("uz-UZ")}</time></button>; }) : <div className="sa-empty">Hozircha yordam so‘rovi yo‘q.</div>}</article><article className="sa-card sa-support-chat">{selected ? <><div className="sa-card-title"><div><Headphones/> {customerName(selected)}</div><small>{selected.tenantId}</small></div><div className="sa-admin-messages">{messages.map((message) => <div className={`sa-admin-message ${message.sender === "admin" ? "admin" : "customer"}`} key={message.id}><span>{message.text}</span><small>{new Date(message.createdAt).toLocaleString("uz-UZ")}</small></div>)}</div><form onSubmit={send}><textarea value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Mijozga javob yozing..."/><button className="sa-primary"><Send size={16}/> Yuborish</button></form></> : <div className="sa-empty"><Headphones size={28}/><p>Chatni boshlash uchun xabarni tanlang.</p></div>}</article></section>;
}

function Stat({ icon: Icon, label, value, tone, onClick, hint }) {
  const body = <><span className={tone}><Icon size={21}/></span><div><small>{label}</small><strong>{value}</strong></div></>;
  return onClick ? <button type="button" className="sa-stat sa-stat-link" onClick={onClick} title={hint} aria-label={`${label}: ${value}. ${hint || ""}`}>{body}</button> : <article className="sa-stat">{body}</article>;
}

function SystemState({ health }) {
  return <div className={`sa-system-state is-${health.level}`} role="status" aria-live="polite"><span/>{health.title}<small>{health.detail}</small></div>;
}

function LiveBadge({ status }) {
  const label = status.state === "online" ? "Online" : status.state === "offline" ? "Offline" : "Kirmagan";
  return <span className={`sa-live is-${status.state}`}><i aria-hidden="true"/>{label}{status.openErrors.length > 0 && <em title="Hal qilinmagan xatoliklar">{status.openErrors.length} xato</em>}</span>;
}

function LastActivity({ status, clock }) {
  if (status.state === "never") return <span className="sa-last"><b>—</b><small>Hali kirilmagan</small></span>;
  const who = status.activeUser || status.lastLoginBy;
  const login = status.lastLoginAt ? `Kirish: ${formatShort(status.lastLoginAt)}${who ? ` · ${who.name}` : ""}` : "";
  return <span className="sa-last" title={`Oxirgi faollik: ${formatExact(status.lastSeen)}${status.lastLoginAt ? `\nOxirgi kirish: ${formatExact(status.lastLoginAt)}${who ? ` (${who.name}, ${who.role})` : ""}` : ""}`}><b>{formatRelative(status.lastSeen, clock)}</b>{login && <small>{login}</small>}</span>;
}

const NEVER = { state: "never", openErrors: [] };

function Dashboard({ tenants, total, online, alerts, openTickets, health, live, clock, onTab, onBack, onCopy, copied, onEditTenant, onOpenTenant }) {
  return <><section className="sa-heading"><button className="app-back-button sa-back" type="button" onClick={onBack}><ArrowLeft size={17}/> Orqaga</button><div><h2>Control Center</h2><p>Mijozlar, holat va qo‘llab-quvvatlashni shu yerdan boshqaring.</p></div><SystemState health={health}/></section><section className="sa-stats"><Stat icon={Users} label="Jami mijozlar" value={total} tone="blue" onClick={() => onTab("clients")} hint="Barcha mijozlarni ochish"/><Stat icon={Activity} label="Onlayn CRM" value={online} tone="green" onClick={() => onTab("monitor")} hint="Live Monitoring'ni ochish"/><Stat icon={CircleAlert} label="Ochiq muammolar" value={alerts.length} tone="red" onClick={() => onTab("monitor")} hint="Xatoliklarni ko'rish"/><Stat icon={TicketCheck} label="Support ticket" value={openTickets} tone="violet" onClick={() => onTab("support")} hint="Javob kutayotgan murojaatlar"/></section><section className="sa-grid"><article className="sa-card sa-wide"><div className="sa-card-title"><div><Activity/> <span>CRM Health<small>Barcha mijozlar holati va faolliyatini kuzating</small></span></div><button onClick={() => onTab("monitor")}>Barchasini ko‘rish →</button></div><TenantTable tenants={tenants} live={live} clock={clock} onCopy={onCopy} copied={copied} onEditTenant={onEditTenant} onOpenTenant={onOpenTenant}/></article><article className="sa-card sa-security"><div className="sa-card-title"><div><ShieldCheck/> <span>Xavfsizlik<small>Mijoz ma’lumotlaringiz himoyada</small></span></div></div><div className="sa-security-mark"><ShieldCheck size={54}/></div><p>Har bir mijoz ma’lumotlari maxsus ajratilgan saqlash maydonida ishlaydi.</p><p className="sa-good">● Ma’lumotlar ajratilgan</p><p className="sa-good">● Taklif havolalari faqat bir mijozga tegishli</p></article></section></>;
}

function Clients({ tenants, live, clock, onCopy, copied, onEditTenant, onOpenTenant }) { return <section className="sa-card"><div className="sa-card-title"><div><Building2/> Mijozlar</div><span>{tenants.length} ta</span></div><TenantTable tenants={tenants} live={live} clock={clock} onCopy={onCopy} copied={copied} onEditTenant={onEditTenant} onOpenTenant={onOpenTenant} full/></section>; }

function TenantTable({ tenants, live, clock, onCopy, copied, onEditTenant, onOpenTenant }) { return tenants.length ? <div className="sa-table-wrap"><table><thead><tr><th>Mijoz</th><th>Holat</th><th>Oxirgi faollik</th><th>Taklif havolasi</th></tr></thead><tbody>{tenants.map((tenant) => { const status = live[tenant.id] || NEVER; return <tr key={tenant.id} className="sa-row-link" tabIndex={0} title="Mijoz ichiga kirish" onClick={() => onOpenTenant(tenant)} onKeyDown={(event) => { if (event.key === "Enter" && event.target === event.currentTarget) onOpenTenant(tenant); }}><td><span className="sa-avatar">{initials(tenant.name)}</span><span className="sa-tenant-name"><b>{tenant.name}</b><button type="button" className="sa-tenant-edit" onClick={(event) => { event.stopPropagation(); onEditTenant(tenant); }} aria-label="Mijozni tahrirlash" title="Mijozni tahrirlash"><Pencil size={13}/></button></span><small>{tenant.domain || tenant.phone || "—"}</small></td><td><LiveBadge status={status}/></td><td><LastActivity status={status} clock={clock}/></td><td><button className="sa-copy" onClick={(event) => { event.stopPropagation(); onCopy(tenant); }}><Link size={15}/>{copied === tenant.id ? "Nusxalandi" : "Havolani nusxalash"}</button></td></tr>; })}</tbody></table></div> : <div className="sa-empty"><Building2 size={26}/><p>Hozircha mijoz yo‘q. “Yangi mijoz” tugmasi orqali taklif yarating.</p></div>; }

function Monitoring({ tenants, alerts, live, clock, health, onResolve, onOpenTenant }) {
  return <section className="sa-grid"><article className="sa-card sa-wide"><div className="sa-card-title"><div><Activity/> <span>Live Monitoring<small>Har 5 soniyada avtomatik yangilanadi</small></span></div><SystemState health={health}/></div>{tenants.length ? tenants.map((tenant) => { const status = live[tenant.id] || NEVER; const who = status.activeUser || status.lastLoginBy; return <div className="sa-monitor sa-row-link" key={tenant.id} role="button" tabIndex={0} title="Mijoz ichiga kirish" onClick={() => onOpenTenant(tenant)} onKeyDown={(event) => { if (event.key === "Enter") onOpenTenant(tenant); }}><div className="sa-monitor-name"><b>{tenant.name}</b><small>{tenant.domain || tenant.phone || "—"}</small></div><LiveBadge status={status}/><span className="sa-monitor-meta"><small>Oxirgi faollik</small>{status.state === "never" ? "—" : formatRelative(status.lastSeen, clock)}</span><span className="sa-monitor-meta"><small>Oxirgi kirish</small>{status.lastLoginAt ? `${formatRelative(status.lastLoginAt, clock)}${who ? ` · ${who.name || who.role}` : ""}` : "—"}</span></div>; }) : <div className="sa-empty">Monitoring uchun mijoz qo‘shing.</div>}</article><article className="sa-card"><div className="sa-card-title"><div><BellRing/> Xatoliklar</div><span>{alerts.length} ta</span></div>{alerts.length ? <div className="sa-alert-list">{alerts.map((alert) => <div key={`${alert.tenant.id}-${alert.id}`} className="sa-alert"><div><b>{alert.tenant.name}</b><p>{alert.message}</p><small>{alert.lastAt || alert.at ? formatRelative(alert.lastAt || alert.at, clock) : ""}{alert.count > 1 ? ` · ${alert.count} marta` : ""}</small></div><button type="button" onClick={() => onResolve(alert)}>Hal qilindi</button></div>)}</div> : <div className="sa-empty">Xatoliklar yo‘q. Tizim barqaror.</div>}</article></section>;
}
