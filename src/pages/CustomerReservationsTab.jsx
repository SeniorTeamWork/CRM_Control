import { BadgeCheck, FilePenLine, Lock } from "lucide-react";
import PdfButton from "../components/PdfButton";
import { formatCurrency } from "../data/currency";
import { customerReservationSpec, customerReservationsListSpec } from "../data/customerPdf";
import { translateText as tx } from "../locales/translateText";

export const RESERVATION_LABEL = { order: "Band qilingan", draft: "Qoralama" };

export default function CustomerReservationsTab({ rows, customer, dateLabel, onOpen }) {
  if (!rows.length) return <div className="customer-returns-empty"><Lock size={28} /><strong>{tx("Qoralama yoki band qilingan tovar yo'q")}</strong><span>{tx("Shu mijozga qoralama yoki band qilingan tovarlar shu yerda ko'rinadi.")}</span></div>;
  return <div className="customer-returns-panel">
    <div className="customer-pdf-bar" style={{ padding: 0 }}><PdfButton getSpec={() => customerReservationsListSpec(rows, customer)} /></div>
    {rows.map((row) => <div className="customer-pdf-row" key={row.id}>
      <article className="customer-reservation-card">
        <header>
          <span className={`customer-reservation-kind is-${row.kind}`}>{row.kind === "order" ? <Lock size={13} /> : <FilePenLine size={13} />}{tx(RESERVATION_LABEL[row.kind])}</span>
          {row.number && <b>{row.number}</b>}<small>{dateLabel(row.date)}</small>
        </header>
        <ul>{row.lines.map((item, index) => <li key={item.cartKey || `${item.id}-${index}`}>
          <span>{item.name || tx("Mahsulot")}{item.isDefectSale ? ` (${tx("brak")})` : ""}</span>
          <small>{Number(item.qty || 0).toLocaleString("uz-UZ")} {tx("dona")} × {formatCurrency(item.price)}</small>
        </li>)}</ul>
        <footer>
          <span><small>{tx("Jami summa")}</small><strong>{formatCurrency(row.total)}</strong></span>
          {row.advance > 0 && <span><small>{tx("Oldindan to‘langan")}</small><strong>{formatCurrency(row.advance)}</strong></span>}
          <button type="button" className="btn-primary" onClick={() => onOpen(row)}><BadgeCheck size={15} />{tx("Sotuvga o‘tkazish")}</button>
        </footer>
      </article>
      <PdfButton compact getSpec={() => customerReservationSpec(row, customer)} />
    </div>)}
  </div>;
}
