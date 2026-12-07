/* =====================================================
   SMART SEARCH — butun loyiha uchun yagona kuchli qidiruv
   - katta/kichik harf, apostrof turlari (o‘ / o' / oʻ) farqi yo'q
   - kirill ↔ lotin: "труба" = "truba"
   - harflarni tashlab yozish: "tbe" → "Trube", "tua" → "Turba"
     (birinchi yozilgan harf nomning bosh harfi bo'lishi shart)
   - bir nechta so'z istalgan tartibda: "45 tru" → "Truba 45mm"
   - 1 ta harf xatosi (4+ harfli so'zlarda): "trbua" → "truba"
   - telefon/raqamlar: bo'sh joy, +, - e'tiborsiz: "901234" → "+998 90 123 45 67"
===================================================== */

const CYRILLIC_TO_LATIN = {
  а: "a", б: "b", в: "v", г: "g", ғ: "g'", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
  и: "i", й: "y", к: "k", қ: "q", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
  с: "s", т: "t", у: "u", ў: "o'", ф: "f", х: "x", ҳ: "h", ц: "ts", ч: "ch", ш: "sh",
  щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
};

const cache = new Map();
const CACHE_LIMIT = 20000;

export function normalizeSearchText(value) {
  if (value == null) return "";
  const raw = String(value);
  const hit = cache.get(raw);
  if (hit !== undefined) return hit;
  const result = raw
    .toLocaleLowerCase("uz-UZ")
    .replace(/[а-яёғқўҳ]/g, (ch) => CYRILLIC_TO_LATIN[ch] ?? ch)
    .replace(/[‘’ʻʼ`´]/g, "'")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cache.size > CACHE_LIMIT) cache.clear();
  cache.set(raw, result);
  return result;
}

const digitsOnly = (value) => String(value ?? "").replace(/\D/g, "");
const compact = (value) => value.replace(/[\s'\-_.,/\\()#№]+/g, "");

/* Harflar tartibi saqlangan holda ketma-ket kelishi (oraliq harflar tashlab ketilgan).
   Birinchi yozilgan harf qiymatning (tovar nomining) bosh harfi bo'lishi shart:
   "tua" → "Turba" chiqadi, "Avtomat truba ulagich" esa chiqmaydi. */
function subsequenceScore(token, text) {
  if (!token || text[0] !== token[0]) return 0;
  let ti = 0;
  let firstAt = -1;
  let lastAt = -1;
  for (let i = 0; i < text.length && ti < token.length; i += 1) {
    if (text[i] === token[ti]) {
      if (firstAt < 0) firstAt = i;
      lastAt = i;
      ti += 1;
    }
  }
  if (ti < token.length) return 0;
  const span = lastAt - firstAt + 1;
  const tightness = token.length / span; // 1 = ketma-ket
  const wordStart = firstAt === 0 || /[\s\-_/(.]/.test(text[firstAt - 1]);
  return 20 + Math.round(tightness * 20) + (wordStart ? 15 : 0);
}

/* Bitta harf xatosi (almashgan, ortiqcha, yetishmaydigan yoki o'rni almashgan qo'shni harflar) */
function withinOneEdit(a, b) {
  if (a === b) return true;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  let i = 0;
  while (i < la && i < lb && a[i] === b[i]) i += 1;
  if (la === lb) {
    if (a.slice(i + 1) === b.slice(i + 1)) return true;
    return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
  }
  return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

function typoScore(token, text) {
  if (token.length < 4) return 0;
  const words = text.split(/[\s\-_/(),.]+/);
  for (const word of words) {
    if (word.length < 3) continue;
    if (withinOneEdit(token, word)) return 18;
    if (word.length > token.length && withinOneEdit(token, word.slice(0, token.length))) return 14;
  }
  return 0;
}

/* Bitta so'z (token) bitta qiymatga qanchalik mos — 0 = mos emas */
function tokenScore(token, text) {
  if (!token) return 1;
  if (!text) return 0;
  if (text === token) return 100;
  if (text.startsWith(token)) return 90;
  const idx = text.indexOf(token);
  if (idx > 0) {
    const wordStart = /[\s\-_/(.]/.test(text[idx - 1]);
    return wordStart ? 80 : 65;
  }
  const textCompact = compact(text);
  const tokenCompact = compact(token);
  if (tokenCompact && textCompact.includes(tokenCompact)) return 60;

  const tokenDigits = digitsOnly(token);
  if (tokenDigits && tokenDigits.length === tokenCompact.length) {
    // faqat raqam: telefon, ID, o'lcham — faqat ketma-ket mos kelishi kerak
    return digitsOnly(text).includes(tokenDigits) ? 55 : 0;
  }
  // 3+ harfli so'rovlarda harf tashlab yozishga ruxsat (1-2 harfda shovqin ko'p bo'ladi)
  if (tokenCompact.length >= 3) {
    const sub = subsequenceScore(tokenCompact, textCompact);
    if (sub) return sub;
  }
  return typoScore(token, text);
}

/**
 * So'rov qiymat(lar)ga qanchalik mos ekanini qaytaradi. 0 — mos emas.
 * Har bir so'z (bo'sh joy bilan ajratilgan) kamida bitta qiymatda topilishi shart.
 */
export function smartSearchScore(query, values) {
  const q = normalizeSearchText(query);
  if (!q) return 1;
  const list = (Array.isArray(values) ? values : [values])
    .flat(Infinity)
    .filter((v) => v != null && v !== "" && typeof v !== "object")
    .map(normalizeSearchText)
    .filter(Boolean);
  if (!list.length) return 0;

  // butun so'rov bitta qiymatga mos kelsa — eng yaxshi natija
  let whole = 0;
  for (const text of list) whole = Math.max(whole, tokenScore(q, text));

  const tokens = q.split(" ").filter(Boolean);
  if (tokens.length <= 1) return whole;

  let total = 0;
  for (const token of tokens) {
    let best = 0;
    for (const text of list) {
      best = Math.max(best, tokenScore(token, text));
      if (best >= 100) break;
    }
    if (!best) return whole;
    total += best;
  }
  return Math.max(whole, Math.round(total / tokens.length) - 5);
}

/** true/false — qiymat(lar) so'rovga mosmi. Bo'sh so'rov hammasiga mos. */
export function smartMatch(query, ...values) {
  return smartSearchScore(query, values) > 0;
}

/** `text.includes(query)` o'rniga ishlatish uchun */
export const smartIncludes = (text, query) => smartSearchScore(query, [text]) > 0;

/**
 * Ro'yxatni filtrlab, eng mosini birinchi qilib saralaydi.
 * getValues(item) — qidiriladigan maydonlar massivi.
 * Bo'sh so'rovda ro'yxat o'zgarmaydi.
 */
export function smartFilter(items, query, getValues) {
  if (!normalizeSearchText(query)) return items;
  return items
    .map((item, index) => ({ item, index, score: smartSearchScore(query, getValues(item)) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map((row) => row.item);
}
