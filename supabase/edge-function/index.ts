import { createClient } from "npm:@supabase/supabase-js@2";
import { SXEMA } from "./sxema.ts";

const API = "https://api.supabase.com/v1";

// Asosiy (markaziy) loyiha bazasi. Bu ikki qiymatni Supabase funksiyaga o'zi beradi.
const markaz = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const sarlavha = {
  // trim: Secrets'ga nusxalanganda token oxiriga bo'sh joy yoki yangi qator qo'shilib qolishi mumkin
  Authorization: `Bearer ${(Deno.env.get("MANAGEMENT_TOKEN") || "").trim()}`,
  "Content-Type": "application/json",
};

// Javob qaytarish uchun yordamchi. CORS sarlavhalari sayt brauzerdan chaqira olishi uchun.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });

// Super Admin parolini tekshirish (saytdagi accessStore.js bilan bir xil usul)
const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
async function superAdminmi(login: string, parol: string) {
  const { data: admin } = await markaz.from("super_admin").select("*").eq("id", 1).maybeSingle();
  if (!admin?.salt || !admin?.parol_hash || admin.login !== login) return false;
  const matn = new TextEncoder().encode(`${admin.salt}:${parol}`);
  let xesh: string;
  if (admin.parol_iteratsiya) {
    const kalit = await crypto.subtle.importKey("raw", matn, "PBKDF2", false, ["deriveBits"]);
    xesh = hex(await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(admin.salt), iterations: admin.parol_iteratsiya },
      kalit, 256,
    ));
  } else {
    xesh = hex(await crypto.subtle.digest("SHA-256", matn));
  }
  return xesh === admin.parol_hash;
}

// Kirish kaliti (token): Super Admin saytga kirganda beriladi, keyin "Yangi mijoz" parol so'ramaydi.
// HMAC bilan imzolanadi, 12 soat amal qiladi. Parol almashsa (salt o'zgaradi) eski kalit bekor bo'ladi.
const TOKEN_MUDDATI = 12 * 60 * 60 * 1000;
const imzoKaliti = crypto.subtle.importKey(
  "raw", new TextEncoder().encode(Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!),
  { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"],
);
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64dan = (text: string) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function tokenYarat(login: string) {
  const { data: admin } = await markaz.from("super_admin").select("salt").eq("id", 1).maybeSingle();
  const malumot = b64(new TextEncoder().encode(JSON.stringify({ login, salt: admin?.salt, exp: Date.now() + TOKEN_MUDDATI })));
  const imzo = new Uint8Array(await crypto.subtle.sign("HMAC", await imzoKaliti, new TextEncoder().encode(malumot)));
  return `${malumot}.${b64(imzo)}`;
}

async function tokenTogrimi(token: string) {
  try {
    const [malumot, imzo] = String(token || "").split(".");
    if (!malumot || !imzo) return false;
    const togri = await crypto.subtle.verify("HMAC", await imzoKaliti, b64dan(imzo), new TextEncoder().encode(malumot));
    if (!togri) return false;
    const { login, salt, exp } = JSON.parse(new TextDecoder().decode(b64dan(malumot)));
    if (!exp || Date.now() > exp) return false;
    const { data: admin } = await markaz.from("super_admin").select("login, salt").eq("id", 1).maybeSingle();
    return Boolean(admin) && admin.login === login && admin.salt === salt;
  } catch {
    return false;
  }
}

// Parol yoki kirish kaliti bilan tekshirish
const ruxsatmi = (body: any) => (body.token ? tokenTogrimi(body.token) : superAdminmi(body.login, body.parol));

// Saytdagi accessStore.js bilan bir xil: PBKDF2 (yangi) yoki SHA-256 (eski) xesh.
async function xeshMosmi(salt: string, kutilgan: string, iteratsiya: number | undefined, parol: string) {
  if (!salt || !kutilgan) return false;
  const matn = new TextEncoder().encode(`${salt}:${parol}`);
  if (iteratsiya) {
    const kalit = await crypto.subtle.importKey("raw", matn, "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: iteratsiya }, kalit, 256,
    );
    return hex(bits) === kutilgan;
  }
  return hex(await crypto.subtle.digest("SHA-256", matn)) === kutilgan;
}

// Do'kon direktorining login/paroli to'g'rimi (direktor hisobi do'konning o'z loyihasida saqlanadi).
async function direktormi(dokonId: string, login: string, parol: string) {
  const { data: m } = await markaz.from("mijoz_loyihalari").select("supabase_url, publishable_key, holat").eq("dokon_id", dokonId).maybeSingle();
  const klient = m?.supabase_url && m?.publishable_key ? createClient(m.supabase_url, m.publishable_key) : markaz;
  const { data: qatorlar } = await klient.from("xodimlar").select("login, parol_hash, malumot").eq("dokon_id", dokonId).eq("rol", "direktor").limit(1);
  const q = qatorlar?.[0];
  if (!q) return false;
  const hisob = (q.malumot && typeof q.malumot === "object" ? q.malumot : {}) as Record<string, any>;
  const hisobLogin = String(q.login || hisob.login || "").trim().toLowerCase();
  if (!hisobLogin || hisobLogin !== String(login || "").trim().toLowerCase()) return false;
  return xeshMosmi(hisob.salt, q.parol_hash || hisob.passwordHash, hisob.passwordIterations, String(parol || ""));
}

// Do'kon yozuvi + yangi Supabase loyihasi ("yarat" va "filial_yarat" uchun umumiy).
async function dokonVaLoyihaYarat(nomi: string, domen: string | null, telefon: string | null, keyin?: (dokonId: string) => Promise<string | null>) {
  const { data: dokon, error: dokonXato } = await markaz
    .from("dokonlar")
    .insert({ nomi, domen: domen || null, telefon: telefon || null, asosiy: false })
    .select("id, taklif_kodi")
    .single();
  if (dokonXato) return { xato: dokonXato.message };
  // Masalan filial bog'lanishi — muvaffaqiyatsiz bo'lsa do'kon ham o'chiriladi.
  if (keyin) {
    const xato = await keyin(dokon.id);
    if (xato) {
      await markaz.from("dokonlar").delete().eq("id", dokon.id);
      return { xato };
    }
  }
  const tashkilotlar = await (await fetch(`${API}/organizations`, { headers: sarlavha })).json();
  const javob = await fetch(`${API}/projects`, {
    method: "POST",
    headers: sarlavha,
    body: JSON.stringify({ name: nomi, organization_id: tashkilotlar[0].id, region: "eu-central-1", db_pass: crypto.randomUUID() + "Aa1!" }),
  });
  const loyiha = await javob.json();
  if (!javob.ok) {
    await markaz.from("dokonlar").delete().eq("id", dokon.id);
    return { xato: "loyiha yaratilmadi", tafsilot: loyiha };
  }
  await markaz.from("mijoz_loyihalari").insert({ dokon_id: dokon.id, project_ref: loyiha.id, supabase_url: `https://${loyiha.id}.supabase.co` });
  return { dokon_id: dokon.id, taklif_kodi: dokon.taklif_kodi, ref: loyiha.id, holat: "yaratilmoqda" };
}

const FILIAL_CHEGARASI = 20;

// SQL ichiga matn qo'yish uchun: ' belgisini ikkilaymiz
const sqlMatn = (s: string) => `'${String(s).replace(/'/g, "''")}'`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  // Kutilmagan xato bo'lsa ham javob CORS sarlavhalari bilan qaytadi — sayt sababini ko'radi.
  try {
    return await ishla(req);
  } catch (error) {
    console.error(error);
    return json({ xato: "Funksiyada xato", tafsilot: String((error as Error)?.message || error) }, 500);
  }
});

async function ishla(req: Request): Promise<Response> {

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    // body bo'sh yoki JSON emas
  }

  // ---------------------------------------------------------------
  // 1) YARAT: { "amal": "yarat", "token" (yoki "login", "parol"), "nomi", "domen"?, "telefon"? }
  //    Do'konni ro'yxatga yozadi va unga yangi Supabase loyihasi ochadi.
  // ---------------------------------------------------------------
  if (body.amal === "yarat") {
    if (!(await ruxsatmi(body))) return json({ xato: body.token ? "sessiya eskirgan" : "login yoki parol noto'g'ri" }, 401);
    if (!body.nomi) return json({ xato: "nomi kerak" }, 400);
    const natija = await dokonVaLoyihaYarat(body.nomi, body.domen, body.telefon);
    return json(natija, natija.xato ? 400 : 200);
  }

  // ---------------------------------------------------------------
  // 1b) FILIAL_YARAT: { "amal": "filial_yarat", "dokon_id", "taklif", "login", "parol", "nomi", "telefon"? }
  //    Do'kon direktori (o'z login/paroli bilan) o'ziga filial ochadi: yangi do'kon + yangi loyiha.
  //    Filial har doim bosh do'konga bog'lanadi (filial ichidan ochilsa ham).
  // ---------------------------------------------------------------
  if (body.amal === "filial_yarat") {
    const nomi = String(body.nomi || "").trim();
    if (!nomi) return json({ xato: "filial nomi kerak" }, 400);
    const { data: men } = await markaz.from("dokonlar").select("id, taklif_kodi").eq("id", body.dokon_id).maybeSingle();
    if (!men || String(men.taklif_kodi) !== String(body.taklif || "")) return json({ xato: "do'kon topilmadi" }, 404);
    if (!(await direktormi(men.id, body.login, body.parol))) return json({ xato: "direktor logini yoki paroli noto'g'ri" }, 401);

    const { data: ota, error: otaXato } = await markaz.from("filiallar").select("ota_id").eq("filial_id", men.id).maybeSingle();
    if (otaXato) return json({ xato: "filiallar jadvali yo'q — supabase/filiallar.sql faylini asosiy loyihada ishga tushiring", tafsilot: otaXato.message }, 400);
    const ildiz = ota?.ota_id || men.id;
    const { count } = await markaz.from("filiallar").select("filial_id", { count: "exact", head: true }).eq("ota_id", ildiz);
    if ((count || 0) >= FILIAL_CHEGARASI) return json({ xato: `filiallar soni ${FILIAL_CHEGARASI} tadan oshmasin` }, 400);

    const natija = await dokonVaLoyihaYarat(nomi, null, body.telefon, async (dokonId) => {
      const { error } = await markaz.from("filiallar").insert({ filial_id: dokonId, ota_id: ildiz });
      return error ? error.message : null;
    });
    return json({ ...natija, ota_id: ildiz }, natija.xato ? 400 : 200);
  }

  // ---------------------------------------------------------------
  // 2) HOLAT: { "amal": "holat", "dokon_id": "..." }
  //    Loyiha tayyor bo'lsa: jadvallarni o'rnatadi, kalitni oladi va "tayyor" deb belgilaydi.
  //    Sayt buni har bir necha soniyada chaqiradi.
  // ---------------------------------------------------------------
  if (body.amal === "holat") {
    const { data: m } = await markaz.from("mijoz_loyihalari").select("*").eq("dokon_id", body.dokon_id).maybeSingle();
    if (!m) return json({ xato: "bunday do'kon yo'q" }, 404);
    if (m.holat === "tayyor") return json({ holat: "tayyor", supabase_url: m.supabase_url });

    // a) Loyiha ishga tushdimi?
    const loyiha = await (await fetch(`${API}/projects/${m.project_ref}`, { headers: sarlavha })).json();
    if (loyiha.status !== "ACTIVE_HEALTHY") return json({ holat: "yaratilmoqda", loyiha_holati: loyiha.status });

    // b) CRM jadvallari + do'konning o'z qatori (asosiy loyihadagi bilan bir xil id va taklif kodi)
    if (!m.jadvallar_ornatildi) {
      const { data: d } = await markaz.from("dokonlar").select("id, nomi, taklif_kodi").eq("id", m.dokon_id).single();
      const sql = SXEMA + `
        insert into public.dokonlar (id, nomi, taklif_kodi, asosiy)
        values ('${d.id}', ${sqlMatn(d.nomi)}, '${d.taklif_kodi}', true)
        on conflict (id) do nothing;`;
      const javob = await fetch(`${API}/projects/${m.project_ref}/database/query`, {
        method: "POST",
        headers: sarlavha,
        body: JSON.stringify({ query: sql }),
      });
      if (!javob.ok) {
        const xato = await javob.text();
        await markaz.from("mijoz_loyihalari").update({ holat: "xato", xato }).eq("dokon_id", m.dokon_id);
        return json({ holat: "xato", xato }, 400);
      }
      await markaz.from("mijoz_loyihalari").update({ jadvallar_ornatildi: true, xato: null }).eq("dokon_id", m.dokon_id);
    }

    // c) Yangi loyihaning publishable kaliti (saytga beriladigan ochiq kalit)
    const kalitlar = await (await fetch(`${API}/projects/${m.project_ref}/api-keys`, { headers: sarlavha })).json();
    const kalit = kalitlar.find((k: any) => k.type === "publishable") || kalitlar.find((k: any) => k.name === "anon");
    if (!kalit?.api_key) return json({ holat: "yaratilmoqda", izoh: "kalit hali tayyor emas" });

    await markaz.from("mijoz_loyihalari").update({
      publishable_key: kalit.api_key,
      holat: "tayyor",
      tayyor_at: new Date().toISOString(),
    }).eq("dokon_id", m.dokon_id);

    return json({ holat: "tayyor", supabase_url: m.supabase_url });
  }

  // ---------------------------------------------------------------
  // 3) OCHIR: { "amal": "ochir", "login", "parol", "dokon_id" }
  //    Do'konning Supabase loyihasini va asosiy loyihadagi yozuvini butunlay o'chiradi.
  // ---------------------------------------------------------------
  if (body.amal === "ochir") {
    if (!(await superAdminmi(body.login, body.parol))) return json({ xato: "login yoki parol noto'g'ri" }, 401);

    const { data: dokon } = await markaz.from("dokonlar").select("id, asosiy").eq("id", body.dokon_id).maybeSingle();
    if (!dokon) return json({ xato: "bunday do'kon yo'q" }, 404);
    if (dokon.asosiy) return json({ xato: "asosiy do'konni o'chirib bo'lmaydi" }, 400);

    // a) O'z loyihasi bo'lsa, Supabase'dan o'chiramiz
    const { data: m } = await markaz.from("mijoz_loyihalari").select("project_ref").eq("dokon_id", dokon.id).maybeSingle();
    let loyihaOchirildi = false;
    if (m?.project_ref) {
      const javob = await fetch(`${API}/projects/${m.project_ref}`, { method: "DELETE", headers: sarlavha });
      // 404 — loyiha allaqachon o'chirilgan (masalan, Dashboard'dan qo'lda)
      if (!javob.ok && javob.status !== 404) {
        return json({ xato: "Supabase loyihasi o'chirilmadi", tafsilot: await javob.text() }, 400);
      }
      loyihaOchirildi = true;
    }

    // b) Asosiy loyihadagi do'kon yozuvi (mijoz_loyihalari qatori ham birga o'chadi)
    const { error } = await markaz.from("dokonlar").delete().eq("id", dokon.id);
    if (error) return json({ xato: error.message }, 400);

    return json({ ochirildi: true, loyiha_ochirildi: loyihaOchirildi });
  }

  // ---------------------------------------------------------------
  // 4) ESLATMA: { "amal": "eslatma", "login", "parol" }  — Super Admin saytga kirganda chaqiriladi.
  //    Login/parolni yopiq super_admin_eslatma jadvaliga ochiq holda yozadi (faqat Dashboard'da ko'rinadi)
  //    va kirish kalitini (token) qaytaradi.
  // ---------------------------------------------------------------
  if (body.amal === "eslatma") {
    if (!(await superAdminmi(body.login, body.parol))) return json({ xato: "login yoki parol noto'g'ri" }, 401);
    const { error } = await markaz.from("super_admin_eslatma").upsert({
      id: 1,
      login: body.login,
      parol: body.parol,
      yangilangan_at: new Date().toISOString(),
    });
    return json({ saqlandi: !error, token: await tokenYarat(body.login) });
  }

  // ---------------------------------------------------------------
  // 5) PAROL_YOZ: { "amal": "parol_yoz", "token", "dokon_id", "xodim", "login", "parol" }
  //    Super Admin do'kon xodimiga yangi parol berganda, uni yopiq dokon_parollari jadvaliga yozadi
  //    (keyin Super Admin panelida ko'rish uchun). Jadvalga sayt kaliti bilan kirib bo'lmaydi.
  // ---------------------------------------------------------------
  if (body.amal === "parol_yoz") {
    if (!(await ruxsatmi(body))) return json({ xato: "sessiya eskirgan" }, 401);
    if (!body.dokon_id || !body.xodim || !body.parol) return json({ xato: "dokon_id, xodim va parol kerak" }, 400);
    const { error } = await markaz.from("dokon_parollari").upsert({
      dokon_id: body.dokon_id,
      xodim: String(body.xodim),
      login: body.login || null,
      parol: body.parol,
      yangilangan_at: new Date().toISOString(),
    });
    if (error) return json({ xato: error.message }, 400);
    return json({ saqlandi: true });
  }

  // ---------------------------------------------------------------
  // 6) PAROLLAR: { "amal": "parollar", "token", "dokon_id" } — Super Admin o'rnatgan parollar ro'yxati.
  // ---------------------------------------------------------------
  if (body.amal === "parollar") {
    if (!(await ruxsatmi(body))) return json({ xato: "sessiya eskirgan" }, 401);
    const { data, error } = await markaz.from("dokon_parollari").select("xodim, login, parol, yangilangan_at").eq("dokon_id", body.dokon_id);
    if (error) return json({ xato: error.message }, 400);
    return json({ parollar: data || [] });
  }

  return json({ xato: "amal noma'lum: 'yarat', 'filial_yarat', 'holat', 'ochir', 'eslatma', 'parol_yoz' yoki 'parollar' bo'lishi kerak" }, 400);
}
