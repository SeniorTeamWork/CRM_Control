import { cartTotals, makeCustomTotal } from "./cartTotals";

const cart = [{ price: 42000, qty: 2 }, { price: 145000, qty: 3 }];

test("qo'lda narx kiritilmasa jami savatchadan hisoblanadi", () => {
  expect(cartTotals(cart, 10)).toMatchObject({ subtotal: 519000, total: 467100, discountPercent: 10, discountAmount: 51900, markupAmount: 0, isCustom: false });
});

test("narx kamaytirilsa farqi chegirma, oshirilsa qo'shimcha bo'ladi", () => {
  expect(cartTotals(cart, 0, makeCustomTotal(500000, 519000))).toMatchObject({ total: 500000, discountAmount: 19000, markupAmount: 0, isCustom: true });
  expect(cartTotals(cart, 0, makeCustomTotal(550000, 519000))).toMatchObject({ total: 550000, discountAmount: 0, markupAmount: 31000, isCustom: true });
});

test("savatcha yoki chegirma o'zgarsa qo'lda narx bekor bo'ladi", () => {
  const custom = makeCustomTotal(500000, 519000);
  expect(cartTotals(cart.slice(0, 1), 0, custom)).toMatchObject({ total: 84000, isCustom: false });
  expect(cartTotals(cart, 10, custom)).toMatchObject({ total: 467100, isCustom: false });
});

test("bo'sh, nol yoki o'sha summa qo'lda narx hisoblanmaydi", () => {
  expect(makeCustomTotal("", 519000)).toBeNull();
  expect(makeCustomTotal(0, 519000)).toBeNull();
  expect(makeCustomTotal(519000, 519000)).toBeNull();
});
