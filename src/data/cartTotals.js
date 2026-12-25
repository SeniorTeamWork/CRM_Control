// Savatcha jami — POS, qoralama, band qilish, chek va Excel uchun yagona hisob.
// customTotal = { base, value }: sotuvchi qo'lda yozgan yakuniy summa (value) va o'sha paytdagi hisoblangan summa (base).
// Savatcha yoki chegirma o'zgarsa base mos kelmay qoladi va qo'lda yozilgan summa o'z-o'zidan bekor bo'ladi.
const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const percent = (value) => Math.min(100, Math.max(0, num(value)));

export function cartTotals(cart, globalDiscount = 0, customTotal = null) {
  const subtotal = (cart || []).reduce((sum, item) => sum + num(item.price) * num(item.qty ?? item.quantity) * (1 - percent(item.discount) / 100), 0);
  const calculatedTotal = Math.max(0, subtotal * (1 - percent(globalDiscount) / 100));
  const customValue = Math.round(num(customTotal?.value));
  const isCustom = customValue > 0 && Math.round(num(customTotal?.base)) === Math.round(calculatedTotal);
  const total = isCustom ? customValue : calculatedTotal;
  return {
    subtotal,
    calculatedTotal,
    total,
    isCustom,
    discountPercent: isCustom ? 0 : percent(globalDiscount),
    discountAmount: Math.max(0, subtotal - total),
    markupAmount: Math.max(0, total - subtotal),
  };
}

// Yangi summa hisoblangan summaga teng yoki bo'sh bo'lsa null qaytadi (qo'lda narx kerak emas).
export function makeCustomTotal(value, calculatedTotal) {
  const base = Math.round(num(calculatedTotal));
  const next = Math.round(num(value));
  return next > 0 && next !== base ? { base, value: next } : null;
}
