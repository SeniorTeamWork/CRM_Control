// "Yangi mijoz": har bir do'kon uchun alohida Supabase loyihasi.
// Ishni Supabase'dagi Edge Function bajaradi (kodi: supabase/edge-function/index.ts).
//   yarat   — Super Admin kirish kalitini (yoki parolini) tekshiradi, do'konni ro'yxatga yozadi va yangi loyiha ochadi
//   holat — loyiha tayyor bo'lsa, CRM jadvallarini o'rnatadi va "tayyor" deb belgilaydi
//   ochir   — do'konni va uning loyihasini o'chiradi (har doim parol bilan)
//   eslatma — Super Admin kirganda: login/parolni yopiq jadvalga yozadi va kirish kalitini qaytaradi
import { klientYarat, markaz } from "./supabase";

// Edge Function nomi (Supabase -> Edge Functions ro'yxatidagi nom).
export const MIJOZ_FUNKSIYASI = process.env.REACT_APP_MIJOZ_FUNKSIYASI || "smooth-task";

async function chaqir(body) {
  const { data, error } = await markaz.functions.invoke(MIJOZ_FUNKSIYASI, { body });
  if (error) {
    let xabar = error.message;
    try {
      const javob = await error.context.json();
      // tafsilot — Supabase Management API'ning o'z javobi (nima uchun rad etilgani)
      const tafsilot = typeof javob.tafsilot === "string" ? javob.tafsilot : javob.tafsilot && JSON.stringify(javob.tafsilot);
      xabar = [javob.xato || xabar, tafsilot].filter(Boolean).join(": ");
    } catch { /* javob JSON emas */ }
    throw new Error(xabar);
  }
  return data;
}

// Super Admin kirish kaliti (token): shu brauzer tabi yopilguncha saqlanadi.
const TOKEN_KEY = "super_admin_fn_token";
export const superAdminTokeni = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
export const superAdminTokeniniOchir = () => { try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* yo'q */ } };
const tokenniSaqla = (token) => { try { if (token) sessionStorage.setItem(TOKEN_KEY, token); } catch { /* yo'q */ } };

// Kalit bo'lsa parol so'ralmaydi. Kalit eskirgan bo'lsa o'chiriladi va xato qaytadi — sayt parolni so'raydi.
// => { dokon_id, taklif_kodi, ref, holat: "yaratilmoqda" }
export async function yangiMijozYarat({ login, parol, nomi, domen, telefon }) {
  const token = parol ? "" : superAdminTokeni();
  try {
    return await chaqir({ amal: "yarat", ...(token ? { token } : { login, parol }), nomi, domen, telefon });
  } catch (error) {
    if (token && /sessiya eskirgan/.test(error.message)) {
      superAdminTokeniniOchir();
      throw new Error("Sessiya eskirgan. Super Admin parolini kiriting.");
    }
    throw error;
  }
}

export const mijozHolati = (dokonId) => chaqir({ amal: "holat", dokon_id: dokonId });

// Do'konni va uning Supabase loyihasini butunlay o'chiradi. => { ochirildi, loyiha_ochirildi }
export const mijozniOchir = ({ login, parol, dokonId }) =>
  chaqir({ amal: "ochir", login, parol, dokon_id: dokonId });

// Super Admin kirganda: login/parol Supabase'dagi yopiq super_admin_eslatma jadvaliga yoziladi
// (faqat Dashboard -> Table Editor'da ko'rinadi) va kirish kaliti olinadi.
// Funksiya parolni tekshiradi: yangi parol xeshi bazaga yetib borguncha bir necha marta urinadi.
export async function superAdminEslatma({ login, parol }) {
  if (process.env.NODE_ENV === "test" || !login || !parol) return false;
  for (let urinish = 0; urinish < 5; urinish += 1) {
    try {
      const javob = await chaqir({ amal: "eslatma", login, parol });
      tokenniSaqla(javob?.token);
      return true;
    } catch { /* xesh hali yozilmagan bo'lishi mumkin — qayta urinamiz */ }
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return false;
}

// Yangi do'kon loyihasiga direktor hisobini yozadi. hisob — createCredentials() natijasi:
// parol ochiq holda yuborilmaydi, faqat xesh va salt. Do'kon shu login/parol bilan kiradi.
export async function direktorHisobiniYoz({ dokonId, taklif, hisob }) {
  const { data, error } = await markaz.rpc("mijoz_loyihasi", { p_dokon: dokonId, p_taklif: taklif });
  if (error) throw new Error(error.message);
  const loyiha = (data || [])[0];
  if (!loyiha?.supabase_url || !loyiha?.publishable_key) throw new Error("Do'kon loyihasi hali tayyor emas.");
  const dokon = klientYarat(loyiha.supabase_url, loyiha.publishable_key);
  const qator = { login: hisob.login, parol_hash: hisob.passwordHash, malumot: hisob };
  const yangilandi = await dokon.from("xodimlar").update(qator).eq("dokon_id", dokonId).eq("rol", "direktor").select("id");
  if (yangilandi.error) throw new Error(yangilandi.error.message);
  if (yangilandi.data.length) return;
  const qoshildi = await dokon.from("xodimlar").insert({
    dokon_id: dokonId, ilova_id: "director", ism: "Direktor", lavozim: "Direktor", rol: "direktor",
    holat: "active", hisob_faol: true, ...qator,
  });
  if (qoshildi.error) throw new Error(qoshildi.error.message);
}

// Loyiha tayyor bo'lguncha har bir necha soniyada so'raydi. bekor() true qaytarsa to'xtaydi.
export async function tayyorBolishiniKut(dokonId, { onHolat, bekor = () => false, oraliq = 5000, muddat = 10 * 60000 } = {}) {
  const tugash = Date.now() + muddat;
  let xatolar = 0;
  while (!bekor()) {
    let javob;
    try {
      javob = await mijozHolati(dokonId);
      xatolar = 0;
    } catch (error) {
      // Internet uzilishi kabi bir martalik xatoda qayta so'raymiz, 3 marta ketma-ket bo'lsa to'xtaymiz.
      xatolar += 1;
      if (xatolar >= 3) throw error;
      javob = { holat: "yaratilmoqda", izoh: error.message };
    }
    if (bekor()) return null;
    onHolat?.(javob);
    if (javob?.holat === "tayyor") return javob;
    if (Date.now() > tugash) throw new Error("Loyiha 10 daqiqada tayyor bo'lmadi. Keyinroq qayta tekshiring.");
    await new Promise((resolve) => setTimeout(resolve, oraliq));
  }
  return null;
}

// ---------------------------------------------------------------
// FILIALLAR: bitta direktorning bir nechta do'koni (har biri alohida loyiha).
// ---------------------------------------------------------------

// Hozir ochiq do'kon (URL: ?tenant=<id>&invite=<taklif>). Asosiy saytda bo'sh qaytadi.
export function joriyDokon() {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const id = params.get("tenant") || "";
  const taklif = params.get("invite") || "";
  return id && taklif ? { id, taklif } : null;
}

export const dokonHavolasi = (dokon) =>
  `${window.location.origin}${window.location.pathname}?tenant=${encodeURIComponent(dokon.id)}&invite=${encodeURIComponent(dokon.taklif_kodi)}`;

// Guruhdagi barcha do'konlar: bosh do'kon + filiallar.
export async function dokonFiliallari({ id, taklif }) {
  const { data, error } = await markaz.rpc("dokon_filiallari", { p_dokon: id, p_taklif: taklif });
  if (error) {
    if (/dokon_filiallari|function|schema cache/i.test(error.message)) throw new Error("Filiallar hali yoqilmagan: supabase/filiallar.sql faylini asosiy loyihada ishga tushiring.");
    throw new Error(error.message);
  }
  return data || [];
}

// Direktor login/paroli bilan yangi filial ochish. => { dokon_id, taklif_kodi, ref, holat }
export const filialYarat = ({ dokon, login, parol, nomi, telefon }) =>
  chaqir({ amal: "filial_yarat", dokon_id: dokon.id, taklif: dokon.taklif, login, parol, nomi, telefon });

// Filialning qisqa ko'rsatkichlari (bugungi savdo, qarz, mahsulotlar) — filial loyihasidan o'qiladi.
export async function filialStatistikasi(dokon) {
  if (!dokon?.supabase_url || !dokon?.publishable_key || dokon.holat !== "tayyor") return null;
  const klient = klientYarat(dokon.supabase_url, dokon.publishable_key);
  const bugun = new Date();
  bugun.setHours(0, 0, 0, 0);
  const [sotuv, mahsulot] = await Promise.all([
    klient.from("sotuvlar").select("jami_summa, tolangan_summa").eq("dokon_id", dokon.id).gte("sana", bugun.toISOString()).limit(5000),
    klient.from("mahsulotlar").select("qoldiq, holat").eq("dokon_id", dokon.id).limit(10000),
  ]);
  if (sotuv.error) throw new Error(sotuv.error.message);
  if (mahsulot.error) throw new Error(mahsulot.error.message);
  const sotuvlar = sotuv.data || [];
  const mahsulotlar = mahsulot.data || [];
  return {
    bugunSavdo: sotuvlar.reduce((s, q) => s + Number(q.jami_summa || 0), 0),
    bugunSoni: sotuvlar.length,
    bugunQarz: sotuvlar.reduce((s, q) => s + Math.max(0, Number(q.jami_summa || 0) - Number(q.tolangan_summa || 0)), 0),
    mahsulotSoni: mahsulotlar.length,
    tugagan: mahsulotlar.filter((q) => q.holat === "out").length,
    kam: mahsulotlar.filter((q) => q.holat === "low").length,
  };
}

// ---------------------------------------------------------------
// SUPER ADMIN: mijoz (do'kon) ichidagi xodimlar va hisoblar.
// ---------------------------------------------------------------

// Do'konning o'z loyihasiga ulanish (alohida loyihasi bo'lmasa — asosiy loyiha).
export async function dokonKlienti({ id, invite }) {
  const { data, error } = await markaz.rpc("mijoz_loyihasi", { p_dokon: id, p_taklif: invite });
  if (error) throw new Error(error.message);
  const loyiha = (data || [])[0];
  return loyiha?.supabase_url && loyiha?.publishable_key ? klientYarat(loyiha.supabase_url, loyiha.publishable_key) : markaz;
}

const XODIM_USTUNLARI = "id, ilova_id, ism, familiya, lavozim, rol, login, holat, hisob_faol, oxirgi_faollik, oxirgi_kirish, malumot";

// Direktor va barcha xodimlar (parol xeshi ham kerak — almashtirishda malumot saqlanib qoladi).
export async function dokonXodimlari(tenant) {
  const klient = await dokonKlienti(tenant);
  const { data, error } = await klient.from("xodimlar").select(XODIM_USTUNLARI).eq("dokon_id", tenant.id).order("id");
  if (error) throw new Error(error.message);
  return data || [];
}

// Xodim yoki direktor login/parolini almashtirish. hisob — createCredentials() natijasi (parol berilsa),
// faqat login o'zgarsa — { login }. Eski sessiyalar (boshqa salt) avtomatik yaroqsiz bo'ladi.
export async function xodimHisobiniYangila(tenant, xodim, hisob) {
  const klient = await dokonKlienti(tenant);
  const login = String(hisob.login || "").trim().toLowerCase();
  const { data: band, error: bandXato } = await klient.from("xodimlar").select("id").eq("dokon_id", tenant.id).ilike("login", login).neq("id", xodim.id).limit(1);
  if (bandXato) throw new Error(bandXato.message);
  if (band?.length) throw new Error("Bu login shu do'konda boshqa xodimda band.");
  const eski = xodim.malumot && typeof xodim.malumot === "object" ? xodim.malumot : {};
  const yangi = hisob.passwordHash
    ? { ...eski, login, salt: hisob.salt, passwordHash: hisob.passwordHash, passwordIterations: hisob.passwordIterations, ...(xodim.rol === "direktor" ? { resetVersion: 1 } : {}) }
    : { ...eski, login };
  const patch = { login, malumot: yangi, ...(hisob.passwordHash ? { parol_hash: hisob.passwordHash } : {}) };
  const { data, error } = await klient.from("xodimlar").update(patch).eq("id", xodim.id).select(XODIM_USTUNLARI);
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Xodim topilmadi yoki o'zgartirishga ruxsat yo'q.");
  return data[0];
}

// Xodimning bo'lim ruxsatlari yoki direktor hisobidagi sozlamani (bo'limlar, qurilma rejimi) yangilash.
// Xodim: ruxsatlar ustuni va malumot.permissions birga (ilova malumot'dan o'qiydi).
// Direktor: malumot ichiga qo'shiladi — login/parol xeshi saqlanib qoladi.
export async function xodimMalumotiniYangila(tenant, xodim, { permissions, director } = {}) {
  const klient = await dokonKlienti(tenant);
  const eski = xodim.malumot && typeof xodim.malumot === "object" ? xodim.malumot : {};
  const patch = {};
  if (permissions) { patch.ruxsatlar = permissions; patch.malumot = { ...eski, permissions }; }
  if (director) patch.malumot = { ...(patch.malumot || eski), ...director };
  const { data, error } = await klient.from("xodimlar").update(patch).eq("id", xodim.id).select(XODIM_USTUNLARI);
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("Xodim topilmadi yoki o'zgartirishga ruxsat yo'q.");
  return data[0];
}

// Super Admin o'rnatgan parollar eslatmasi (asosiy loyihadagi yopiq jadval, faqat Edge Function orqali).
// Token bo'lmasa yoki funksiya yangilanmagan bo'lsa — jim o'tadi (bo'sh ro'yxat).
export async function parolEslatmalari(dokonId) {
  const token = superAdminTokeni();
  if (!token) return { list: [], available: false };
  try {
    const javob = await chaqir({ amal: "parollar", token, dokon_id: dokonId });
    return { list: Array.isArray(javob?.parollar) ? javob.parollar : [], available: true };
  } catch { return { list: [], available: false }; }
}

export async function parolEslatmasiniYoz({ dokonId, xodim, login, parol }) {
  const token = superAdminTokeni();
  if (!token) return false;
  try { await chaqir({ amal: "parol_yoz", token, dokon_id: dokonId, xodim, login, parol }); return true; } catch { return false; }
}
