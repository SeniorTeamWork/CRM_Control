import brandMark from "../assets/brand/osonsavdo-belgi.svg";

// osonsavdo belgisi (to'q sariq kvadrat). Direktor va xodimlar panelida kompaniya nomi o'zgarmaydi — faqat shu belgi chiqadi.
export default function BrandMark({ size = 36, className = "", style }) {
  return (
    <img
      src={brandMark}
      alt="osonsavdo"
      width={size}
      height={size}
      className={className}
      draggable={false}
      style={{ width: size, height: size, flexShrink: 0, maxWidth: "none", display: "block", borderRadius: Math.round(size * 0.27), ...style }}
    />
  );
}
