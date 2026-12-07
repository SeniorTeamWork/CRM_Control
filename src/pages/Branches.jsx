import { useCallback, useEffect, useRef, useState } from "react";
import { Building2, ExternalLink, Eye, EyeOff, Plus, RefreshCw, Store } from "lucide-react";
import { translateText as tx } from "../locales/translateText";
import { useLanguage as useUILanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { createCredentials, getDirector } from "../data/accessStore";
import PhoneInput from "../components/PhoneInput";
import {
  direktorHisobiniYoz, dokonFiliallari, dokonHavolasi, filialStatistikasi, filialYarat, joriyDokon, tayyorBolishiniKut,
} from "../supabase/mijozLoyiha";

const money = (value) => `${Math.round(Number(value || 0)).toLocaleString("ru-RU")} ${tx("so'm")}`;

// Har bir filial alohida sayt (alohida Supabase loyihasi). Telegramdagi akkauntlar kabi:
// ro'yxatdan do'konni tanlab "Kirish" bosilsa, o'sha do'kon yangi oynada ochiladi.
function BranchCard({ dokon, joriyId }) {
  useUILanguage();
  const [stat, setStat] = useState(null);
  const [xato, setXato] = useState("");
  const tayyor = dokon.holat === "tayyor";
  const joriy = String(dokon.id) === String(joriyId);

  useEffect(() => {
    let tirik = true;
    if (!tayyor) return undefined;
    filialStatistikasi(dokon).then((value) => { if (tirik) setStat(value); }).catch((error) => { if (tirik) setXato(error.message); });
    return () => { tirik = false; };
  }, [dokon, tayyor]);

  return (
    <div className="rounded-2xl p-4" style={{ border: `1px solid ${joriy ? "var(--brand-border)" : "var(--border)"}`, background: joriy ? "var(--brand-light)" : "var(--surface-2)" }}>
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white" style={{ background: dokon.turi === "bosh" ? "linear-gradient(135deg,var(--brand),var(--violet))" : "var(--text-faint)" }}>
          {dokon.turi === "bosh" ? <Building2 size={18} /> : <Store size={18} />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold truncate" style={{ color: "var(--text-primary)" }}>{dokon.nomi}</div>
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>
            {tx(dokon.turi === "bosh" ? "Bosh do'kon" : "Filial")}
            {dokon.telefon ? ` · ${dokon.telefon}` : ""}
            {joriy ? ` · ${tx("Hozir shu yerdasiz")}` : ""}
          </div>
        </div>
        {joriy ? null : (
          <button type="button" className="btn-primary" disabled={!tayyor} onClick={() => window.open(dokonHavolasi(dokon), "_blank", "noopener")} style={{ display: "inline-flex", alignItems: "center", gap: 6, opacity: tayyor ? 1 : 0.6 }}>
            <ExternalLink size={14} /> {tx("Kirish")}
          </button>
        )}
      </div>
      {!tayyor && <p className="text-xs mt-3" style={{ color: "var(--warning, #d97706)" }}>{tx("Loyiha tayyorlanmoqda — bir necha daqiqadan keyin yangilang.")}</p>}
      {tayyor && xato && <p className="text-xs mt-3" style={{ color: "var(--danger, #ef4444)" }}>{tx("Ko'rsatkichlarni olib bo'lmadi")}: {xato}</p>}
      {tayyor && !xato && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
          {[
            ["Bugungi savdo", stat ? money(stat.bugunSavdo) : "…"],
            ["Bugungi cheklar", stat ? stat.bugunSoni : "…"],
            ["Bugungi qarz", stat ? money(stat.bugunQarz) : "…"],
            ["Mahsulotlar", stat ? `${stat.mahsulotSoni}${stat.tugagan ? ` · ${stat.tugagan} ${tx("tugagan")}` : ""}` : "…"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl px-3 py-2" style={{ background: "var(--surface)", border: "1px solid var(--border-subtle)" }}>
              <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{tx(label)}</div>
              <div className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>{value}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function PasswordField({ label, value, onChange, disabled, autoComplete = "new-password" }) {
  useUILanguage();
  const [korinsin, setKorinsin] = useState(false);
  return (
    <label className="block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>{tx(label)}
      <div className="mt-1.5" style={{ position: "relative" }}>
        <input type={korinsin ? "text" : "password"} className="input-base" style={{ paddingRight: 44, width: "100%" }} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} disabled={disabled} />
        <button type="button" onClick={() => setKorinsin((v) => !v)} aria-label={tx(korinsin ? "Parolni yashirish" : "Parolni ko'rsatish")} title={tx(korinsin ? "Parolni yashirish" : "Parolni ko'rsatish")} style={{ position: "absolute", top: "50%", right: 8, transform: "translateY(-50%)", display: "flex", alignItems: "center", justifyContent: "center", width: 32, height: 32, padding: 0, border: 0, background: "transparent", cursor: "pointer", color: "var(--text-muted)" }}>
          {korinsin ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </label>
  );
}

export default function Branches() {
  useUILanguage();
  const { success, error: showError } = useToast();
  const dokon = joriyDokon();
  const [royxat, setRoyxat] = useState([]);
  const [yuklanmoqda, setYuklanmoqda] = useState(Boolean(dokon));
  const [xato, setXato] = useState("");
  const [formOchiq, setFormOchiq] = useState(false);
  const [nomi, setNomi] = useState("");
  const [telefon, setTelefon] = useState("");
  const [parol, setParol] = useState("");
  const [filialLogin, setFilialLogin] = useState("");
  const [filialParol, setFilialParol] = useState("");
  const [filialParol2, setFilialParol2] = useState("");
  const [jarayon, setJarayon] = useState("");
  const bekor = useRef(false);

  const yukla = useCallback(async () => {
    if (!dokon) return;
    setYuklanmoqda(true);
    setXato("");
    try { setRoyxat(await dokonFiliallari(dokon)); } catch (error) { setXato(error.message); } finally { setYuklanmoqda(false); }
    // dokon URL'dan olinadi va sahifa davomida o'zgarmaydi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dokon?.id, dokon?.taklif]);

  useEffect(() => { bekor.current = false; yukla(); return () => { bekor.current = true; }; }, [yukla]);

  const yarat = async (event) => {
    event.preventDefault();
    if (jarayon) return;
    const direktor = getDirector();
    if (!nomi.trim()) { showError("Filial nomini kiriting"); return; }
    if (!parol) { showError("Direktor parolini kiriting"); return; }
    if (!direktor?.login) { showError("Direktor hisobi topilmadi"); return; }
    const loginMatn = filialLogin.trim().toLowerCase();
    if (loginMatn.length < 3) { showError("Filial logini kamida 3 belgidan iborat bo'lsin"); return; }
    if (filialParol.length < 8) { showError("Filial paroli kamida 8 belgidan iborat bo'lsin"); return; }
    if (filialParol !== filialParol2) { showError("Filial parollari bir xil emas"); return; }
    const digits = String(telefon || "").replace(/\D/g, "");
    try {
      setJarayon("Filial yaratilmoqda…");
      const hisob = await createCredentials(loginMatn, filialParol);
      const natija = await filialYarat({ dokon, login: direktor.login, parol, nomi: nomi.trim(), telefon: digits && digits !== "998" ? `+${digits}` : "" });
      setParol("");
      setJarayon("Supabase loyihasi tayyorlanmoqda (2–5 daqiqa)…");
      await yukla();
      const tayyor = await tayyorBolishiniKut(natija.dokon_id, { bekor: () => bekor.current, onHolat: (h) => h?.izoh && setJarayon(`${tx("Tayyorlanmoqda")}: ${h.izoh}`) });
      if (!tayyor) return;
      setJarayon("Direktor hisobi filialga yozilmoqda…");
      await direktorHisobiniYoz({ dokonId: natija.dokon_id, taklif: natija.taklif_kodi, hisob });
      success("Filial tayyor", `${tx("Filialga kirish logini")}: ${hisob.login}`);
      setNomi(""); setTelefon(""); setFilialLogin(""); setFilialParol(""); setFilialParol2(""); setFormOchiq(false);
      await yukla();
    } catch (error) {
      showError("Filial yaratilmadi", error.message);
      yukla();
    } finally {
      if (!bekor.current) setJarayon("");
    }
  };

  if (!dokon) return (
    <div className="rounded-2xl p-4 text-sm" style={{ background: "var(--surface-2)", border: "1px solid var(--border)", color: "var(--text-muted)" }}>
      {tx("Filiallar faqat alohida do'kon saytida ishlaydi (havolada ?tenant=… bo'lishi kerak). Do'koningiz havolasi orqali kiring.")}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>{tx("Har bir filial — alohida sayt va alohida ma'lumotlar. \"Kirish\" bosilsa filial yangi oynada ochiladi va unda hamma bo'limlar ishlaydi.")}</p>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" onClick={yukla} disabled={yuklanmoqda} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><RefreshCw size={14} /> {tx("Yangilash")}</button>
          <button type="button" className="btn-primary" onClick={() => setFormOchiq((v) => !v)} disabled={Boolean(jarayon)} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><Plus size={14} /> {tx("Yangi filial")}</button>
        </div>
      </div>

      {formOchiq && (
        <form onSubmit={yarat} className="rounded-2xl p-4 space-y-3" style={{ border: "1px solid var(--border)", background: "var(--surface-2)" }}>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>{tx("Filial nomi *")}
              <input className="input-base mt-1.5" value={nomi} onChange={(e) => setNomi(e.target.value)} placeholder={tx("Masalan: Chilonzor filiali")} disabled={Boolean(jarayon)} maxLength={80} />
            </label>
            <label className="block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>{tx("Telefon")}
              <div className="mt-1.5"><PhoneInput value={telefon} onChange={setTelefon} /></div>
            </label>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>{tx("Filial logini *")}
              <input className="input-base mt-1.5" value={filialLogin} onChange={(e) => setFilialLogin(e.target.value.replace(/\s/g, ""))} placeholder={tx("Masalan: chilonzor")} autoComplete="off" disabled={Boolean(jarayon)} maxLength={40} />
            </label>
            <div />
            <PasswordField label="Filial paroli *" value={filialParol} onChange={setFilialParol} disabled={Boolean(jarayon)} />
            <PasswordField label="Filial parolini tasdiqlang *" value={filialParol2} onChange={setFilialParol2} disabled={Boolean(jarayon)} />
          </div>
          <div style={{ borderTop: "1px solid var(--border-subtle)", paddingTop: 12 }}>
            <PasswordField label="Sizning (direktor) parolingiz — tasdiqlash uchun *" value={parol} onChange={setParol} disabled={Boolean(jarayon)} autoComplete="current-password" />
          </div>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>{tx("Filialga shu yangi login va parol bilan kirasiz. Filial ma'lumotlari bosh do'kondan alohida saqlanadi.")}</p>
          {jarayon && <p className="text-sm" role="status" style={{ color: "var(--brand)" }}>{tx(jarayon)}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setFormOchiq(false)} disabled={Boolean(jarayon)}>{tx("Bekor qilish")}</button>
            <button type="submit" className="btn-primary" disabled={Boolean(jarayon)}>{tx("Filial yaratish")}</button>
          </div>
        </form>
      )}

      {xato && <p className="text-sm" role="alert" style={{ color: "var(--danger, #ef4444)" }}>{tx(xato)}</p>}
      {yuklanmoqda && !royxat.length && <p className="text-sm" style={{ color: "var(--text-muted)" }}>{tx("Yuklanmoqda…")}</p>}
      <div className="space-y-3">
        {royxat.map((item) => <BranchCard key={item.id} dokon={item} joriyId={dokon.id} />)}
      </div>
      {!yuklanmoqda && !xato && royxat.length <= 1 && (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>{tx("Hozircha filial yo'q. \"Yangi filial\" tugmasi bilan qo'shing.")}</p>
      )}
    </div>
  );
}
