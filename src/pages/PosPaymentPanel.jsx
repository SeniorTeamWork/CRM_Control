import ReceivingCardSelect from "../components/ReceivingCardSelect";
import { translateText as tx } from "../locales/translateText";
import { useLanguage as useUILanguage } from "../context/LanguageContext";
import React, { useState } from "react";
import { FiCheckCircle, FiShoppingCart, FiX, FiCreditCard, FiCalendar } from "react-icons/fi";
import { formatDateInputValue } from './posHelpers';

import { currencyLabel, formatCurrency, getCurrencySettings, moneyInputValue, toBaseMoney } from "../data/currency";
import { uniqueProductCount } from "../data/productCounts";
export function PaymentSuccessAnimation({ amount, remainingDebt, title = "To'lov qabul qilindi" }) {
  useUILanguage();
  return (
    <div className="pos-faceid-backdrop" role="dialog" aria-modal="true" aria-label={tx("To'lov tasdiqlanmoqda")}>
      <div className="pos-faceid-modal">
        <div className="pos-faceid-orb" aria-hidden="true">
          <svg viewBox="0 0 120 120">
            <circle className="pos-faceid-track" cx="60" cy="60" r="46" />
            <circle className="pos-faceid-scan" cx="60" cy="60" r="46" />
            <path className="pos-faceid-check" d="M38 61.5 53 76 83 44" />
          </svg>
        </div>
        <div className="pos-faceid-copy">
          <strong>{tx(title)}</strong>
          <span>{formatCurrency(amount)}</span>
          {remainingDebt > 0 && <small>{tx("Qolgan qarz: ")}{formatCurrency(remainingDebt)}</small>}
        </div>
      </div>
    </div>
  );
}

export function PosPaymentPanel({
  cart,
  total,
  paymentAmount,
  previouslyPaidAmount = 0,
  setPaymentAmount,
  method,
  setMethod,
  selectedCardId, setSelectedCardId,
  debtDueDate,
  setDebtDueDate,
  deliveryDate = "",
  setDeliveryDate = () => {},
  deliveryDateSelected = false,
  setDeliveryDateSelected = () => {},
  error,
  setError,
  completed,
  paidAmount,
  onConfirm,
  onClose,
  anonymous = false,
}) {
  useUILanguage();
  const productTypeCount = uniqueProductCount(cart);
  const [showProducts, setShowProducts] = useState(true);
  // Dollarda kasr (sent) yozish uchun kiritilayotgan matn alohida saqlanadi.
  const [amountText, setAmountText] = useState(null);
  const isUsdSale = getCurrencySettings().code === "USD";
  const saleTotal = Math.round(total);
  // Kiritilgan summa cheklanmaydi: jami summadan ortig'i "Ortiqcha to'lov" bo'lib daromadga qo'shiladi.
  const priorPaid = Math.min(saleTotal, Math.max(0, Number(previouslyPaidAmount || 0)));
  // Ismsiz sotuv: summa bo'sh bo'lsa to'liq to'lov deb hisoblanadi (qarz yozilmaydi).
  const rawEnteredAmount = paymentAmount === "" ? (anonymous ? Math.max(0, saleTotal - priorPaid) : 0) : Math.max(0, Number(paymentAmount) || 0);
  // Dollarda sentgacha yaxlitlash farqi (1 sentdan kam) qarz yoki ortiqcha to'lov sifatida ko'rinmasin.
  const dueNow = Math.max(0, saleTotal - priorPaid);
  const usdRateNow = getCurrencySettings().usdRate;
  const enteredAmount = isUsdSale && rawEnteredAmount > 0 && Math.abs(rawEnteredAmount - dueNow) < usdRateNow * 0.01 ? dueNow : rawEnteredAmount;
  const receivedTotal = completed ? paidAmount : priorPaid + enteredAmount;
  // Ismsiz sotuvda kam to'langan farq qarz emas — chegirma.
  const shortfall = Math.max(0, saleTotal - receivedTotal);
  const remaining = anonymous ? 0 : shortfall;
  const paymentDiscount = anonymous ? shortfall : 0;
  const overpaid = Math.max(0, Math.round(receivedTotal - saleTotal));
  // Ortiqcha summa sotuv summasidan ham katta bo'lsa (masalan, ortiqcha nol yozilgan), avval tasdiq so'raladi.
  const [confirmedOverpay, setConfirmedOverpay] = useState(null);
  const needsOverpayConfirm = !completed && saleTotal > 0 && overpaid > saleTotal && confirmedOverpay !== receivedTotal;
  const handleConfirm = () => {
    if (needsOverpayConfirm) return;
    onConfirm();
  };
  const methodBlock = (
    <>
      <div className="pos-payment-fieldset">
        <strong>{tx("To'lov usuli")}</strong>
        <div className="pos-payment-choices">
          <button type="button" className={method === "cash" ? "is-active" : ""} aria-pressed={method === "cash"} onClick={() => { setMethod("cash"); setError(""); }} disabled={completed}>{tx("Naqd")}</button>
          <button type="button" className={method === "card" ? "is-active" : ""} aria-pressed={method === "card"} onClick={() => { setMethod("card"); setError(""); }} disabled={completed}><FiCreditCard size={15} />{tx(" Karta")}</button>
        </div>
      </div>
      {method === "card" && (
        <ReceivingCardSelect value={selectedCardId} onChange={setSelectedCardId} disabled={completed} />
      )}
    </>
  );
  return (
    <section className="pos-cart-section pos-order-panel pos-payment-panel" aria-label={tx("To'lovni qabul qilish")}>
      <div className="pos-payment-header">
        <h2>{tx("To'lovni qabul qilish")}</h2>
        <button type="button" onClick={onClose} aria-label={tx("To'lov oynasini yopish")}><FiX size={18} /></button>
      </div>

      <div className="pos-payment-body">
        <div className="pos-payment-summary">
          <div className="pos-payment-products-head">
            <span className="pos-payment-icon"><FiShoppingCart size={19} /></span>
            <div><strong>{tx("Olingan tovarlar")}</strong><small>{tx(productTypeCount)}{tx(" ta mahsulot")}</small></div>
            <button type="button" onClick={() => setShowProducts((open) => !open)} aria-expanded={showProducts}>{tx("Batafsil ")}<span aria-hidden="true">{tx(showProducts ? "⌄" : "›")}</span>
            </button>
          </div>
          {showProducts && (
            <ol className="pos-payment-products-list">
              {cart.map((item, index) => (
                <li key={item.cartKey}>
                  <span className="pos-payment-product-index">{tx(index + 1)}.</span>
                  <span>{item.name}</span>
                  <span>{tx(item.qty)}{tx(" dona")}</span>
                  <strong>{formatCurrency(item.price * item.qty)}</strong>
                </li>
              ))}
            </ol>
          )}
          <div className="pos-payment-totals">
            <div><span>{tx("Jami to'lov")}</span><strong>{formatCurrency(saleTotal)}</strong></div>
            {priorPaid > 0 && <div><span>{tx("Oldindan to‘langan")}</span><strong className="is-paid">{formatCurrency(priorPaid)}</strong></div>}
            <div><span>{tx(completed ? "To'landi" : "To'lov summasi")}</span><strong className="is-paid">{formatCurrency(completed ? Math.max(0, paidAmount - priorPaid) : enteredAmount)}</strong></div>
            {overpaid > 0 && <div><span>{tx("Ortiqcha to'lov")}</span><strong className="is-paid">+{formatCurrency(overpaid)}</strong></div>}
            {paymentDiscount > 0 && <div><span>{tx("Chegirma")}</span><strong>−{formatCurrency(paymentDiscount)}</strong></div>}
            {!anonymous && <div className="is-remaining"><span>{tx("Qolgan qarz")}</span><strong>{formatCurrency(remaining)}</strong></div>}
          </div>
        </div>

        <div className="pos-payment-fieldset">
          <strong>{tx("To'lovni kiriting")}</strong>
          <label className="pos-payment-amount-input">
            <input
              type="text"
              inputMode="decimal"
              value={isUsdSale && amountText !== null ? amountText : moneyInputValue(paymentAmount, true)}
              onChange={(event) => {
                const entered = isUsdSale
                  ? event.target.value.replace(/[^\d.,]/g, "").replace(/,/g, "").replace(/^(\d*\.?\d{0,2}).*$/, "$1")
                  : event.target.value;
                if (isUsdSale) setAmountText(entered);
                if (entered === "" || entered === ".") setPaymentAmount("");
                else setPaymentAmount(String(Math.max(0, toBaseMoney(entered))));
                setError("");
              }}
              onBlur={() => setAmountText(null)}
              placeholder={anonymous ? moneyInputValue(Math.max(0, saleTotal - priorPaid), true) || "0" : "0"}
              disabled={completed}
              aria-label={tx("To'lanadigan summa")}
            />
            <span>{isUsdSale ? "USD" : tx(currencyLabel())}</span>
          </label>
          {!anonymous && <div className="pos-payment-calculation">
            <span>{tx("To'lovdan keyingi qarz")}</span>
            <strong>{formatCurrency(remaining)}</strong>
          </div>}
          {overpaid > 0 && <div className="pos-payment-calculation"><span>{tx("Ortiqcha to'lov (daromadga qo'shiladi)")}</span><strong style={{ color: "var(--success)" }}>+{formatCurrency(overpaid)}</strong></div>}
          {!anonymous && <small>{tx("Bo'sh yoki 0 qoldirilsa, summa qarzga yoziladi. Qisman to'lov kiritsangiz, to'langan summa qarzdan ayriladi.")}</small>}
        </div>

        {!anonymous && remaining > 0 && <div className="pos-payment-fieldset pos-payment-due-date">
          <strong>{tx("Qaytarish muddati")}</strong>
          <label>
            <FiCalendar size={15} aria-hidden="true" />
            <input
              type="date"
              min={formatDateInputValue(new Date())}
              value={debtDueDate}
              onChange={(event) => {
                setDebtDueDate(event.target.value);
                setError("");
              }}
              disabled={completed || remaining === 0}
              required={remaining > 0}
            />
          </label>
          <small>{tx("Qolgan qarz shu sanagacha to'lanishi kerak")}</small>
        </div>}

        {!anonymous && <div className="pos-payment-fieldset pos-payment-due-date">
          <strong>{tx("Yetkazib berish sanasi (ixtiyoriy)")}</strong>
          <label>
            <FiCalendar size={15} aria-hidden="true" />
            <input
              type="date"
              min={formatDateInputValue(new Date())}
              value={deliveryDateSelected ? deliveryDate || "" : ""}
              onChange={(event) => {
                setDeliveryDate(event.target.value);
                setDeliveryDateSelected(Boolean(event.target.value));
                setError("");
              }}
              disabled={completed}
              aria-label={tx("Yetkazib berish sanasi (ixtiyoriy)")}
            />
            {deliveryDateSelected && deliveryDate && !completed && <button type="button" className="pos-payment-date-clear" onClick={() => { setDeliveryDate(""); setDeliveryDateSelected(false); }}>{tx("Tozalash")}</button>}
          </label>
          <small>{tx("Sana tanlansa, mahsulot Kutishdagi tovarlar bo'limida ko'rinadi")}</small>
        </div>}

        {!anonymous && methodBlock}
        {error && <p className="pos-payment-error" role="alert">{tx(error)}</p>}
      </div>

      <div className="pos-payment-footer">
        {/* Ismsiz sotuvda to'lov usuli pastda — "To'lovni qabul qilish" tugmasi ustida turadi. */}
        {anonymous && !completed && <div className="pos-payment-footer-method">{methodBlock}</div>}
        {needsOverpayConfirm && (
          <div className="pos-payment-error" role="alert" style={{ marginBottom: 8 }}>
            <p style={{ margin: 0 }}>{tx("Kiritilgan summa juda katta")}: {formatCurrency(receivedTotal)}. {tx("Ortiqcha to'lov")}: +{formatCurrency(overpaid)}. {tx("Summa to'g'riligini tekshiring.")}</p>
            <button type="button" className="btn-ghost text-xs" style={{ marginTop: 6 }} onClick={() => setConfirmedOverpay(receivedTotal)}>{tx("Ha, summa to'g'ri")}</button>
          </div>
        )}
        {completed ? (
          <div className="pos-payment-complete" role="status"><FiCheckCircle size={18} /><strong>{tx(paidAmount === 0 ? "Qarz qayd etildi" : "To'lov qabul qilindi")}</strong><small>{tx(paidAmount === 0 ? "Sotuv qarz sifatida saqlandi." : "To'lov muvaffaqiyatli qayd etildi.")}</small></div>
        ) : (
          <button type="button" className="pos-payment-submit" onClick={handleConfirm} disabled={saleTotal <= 0 || needsOverpayConfirm}><FiCheckCircle size={18} /> {tx(enteredAmount === 0 && !anonymous ? "Qarzga rasmiylashtirish" : "To'lovni qabul qilish")}</button>
        )}
      </div>
    </section>
  );
}
