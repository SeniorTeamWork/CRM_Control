// "1 qurilma" rejimi: Super Admin do'kon uchun yoqsa, bitta hisob bilan bir vaqtda faqat bitta qurilmada ishlash mumkin.
// Har kirishda yangi sessiya raqami xodimlar.faol_sessiya ustuniga yoziladi. Boshqa qurilmada shu hisob bilan
// kirilsa, raqam almashadi va eski qurilma keyingi tekshiruvda chiqarib yuboriladi (oxirgi kirgan qoladi).
// Ustun bo'lmasa yoki internet yo'q bo'lsa — hech kim chiqarilmaydi.
import { supabase, alohidaLoyihami } from "../supabase/supabase";
import { getData } from "../supabase/db";

export const KICKED_KEY = "crm_device_kicked";
const DIRECTOR_KEY = "crm_director_account";

export const singleDeviceMode = () => {
  try { return getData(DIRECTOR_KEY, null)?.deviceMode === "single"; } catch { return false; }
};

const newId = () => (typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

const rowQuery = (query, tenantId, user) => {
  const scoped = query.eq("dokon_id", tenantId);
  return user.type === "director" ? scoped.eq("rol", "direktor") : scoped.eq("ilova_id", String(user.id));
};

const enabled = (tenantId, user) => Boolean(tenantId && user && process.env.NODE_ENV !== "test" && alohidaLoyihami());

// Kirishda chaqiriladi: yangi sessiya raqamini qaytaradi va bazaga yozadi.
export function claimDeviceSession(tenantId, user) {
  const id = newId();
  if (enabled(tenantId, user)) {
    Promise.resolve(rowQuery(supabase.from("xodimlar").update({ faol_sessiya: id }), tenantId, user)).catch(() => { /* ustun yo'q bo'lishi mumkin */ });
  }
  return id;
}

// true — boshqa qurilmada kirilgan (shu qurilma chiqishi kerak).
export async function deviceSessionTaken(tenantId, user) {
  if (!enabled(tenantId, user) || !user.deviceSid || !singleDeviceMode()) return false;
  try {
    const { data, error } = await rowQuery(supabase.from("xodimlar").select("faol_sessiya"), tenantId, user).limit(1);
    if (error) return false;
    const current = data?.[0]?.faol_sessiya;
    return Boolean(current) && current !== user.deviceSid;
  } catch { return false; }
}

export function markKicked() {
  try { sessionStorage.setItem(KICKED_KEY, "1"); } catch { /* yo'q */ }
}

export function takeKickedNotice() {
  try {
    const value = sessionStorage.getItem(KICKED_KEY);
    sessionStorage.removeItem(KICKED_KEY);
    return Boolean(value);
  } catch { return false; }
}
