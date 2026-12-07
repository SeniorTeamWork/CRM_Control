import { useEffect, useState } from "react";
import { FileSpreadsheet, FileText, FolderOpen, Download, RefreshCw, HardDrive } from "lucide-react";
import { translateText as tx } from "../locales/translateText";
import { useToast } from "../context/ToastContext";
import {
  BACKUP_SECTIONS, BACKUP_FOLDER, AUTO_INTERVAL_MS, sectionTable, downloadExcel, printPdf,
  readAutoBackup, saveAutoBackup, chooseBackupFolder, clearFolder, writeBackupNow, folderPickerSupported,
} from "../data/dataBackup";
import "./BackupSettings.css";

const when = (time) => (time ? new Date(time).toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");

export default function BackupSettings() {
  const { success, error } = useToast();
  const [auto, setAuto] = useState(readAutoBackup);
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState({});
  const supported = folderPickerSupported();

  useEffect(() => {
    const next = {};
    BACKUP_SECTIONS.forEach((section) => { next[section.key] = sectionTable(section).count; });
    setCounts(next);
    const onChange = (event) => setAuto(event.detail || readAutoBackup());
    window.addEventListener("crm-auto-backup", onChange);
    return () => window.removeEventListener("crm-auto-backup", onChange);
  }, []);

  const run = (fn, message) => {
    try { fn(); if (message) success(message); } catch (e) { error(e?.message || "Yuklab bo'lmadi"); }
  };

  const pickFolder = async () => {
    try {
      await chooseBackupFolder();
      success(`Papka tanlandi: ${BACKUP_FOLDER}`);
    } catch (e) {
      if (e?.name !== "AbortError") error(tx("Bu papkani tanlab bo'lmadi. Ish stolida yangi papka yaratib, o'shani tanlang."));
    }
  };

  const backupNow = async () => {
    setBusy(true);
    try {
      const result = await writeBackupNow({ ask: true });
      if (result === "folder") success(tx("Zaxira papkaga saqlandi"));
      else if (result === "download") success(tx("Zaxira Yuklanmalar papkasiga yuklandi"));
      else error(tx("Papkaga yozishga ruxsat berilmadi"));
    } catch (e) {
      error(e?.message || "Saqlab bo'lmadi");
    } finally { setBusy(false); }
  };

  const toggleAuto = () => saveAutoBackup({ enabled: !auto.enabled });
  const forgetFolder = async () => { await clearFolder(); saveAutoBackup({ folderName: "" }); };
  const nextAt = auto.enabled ? (auto.lastAt ? auto.lastAt + AUTO_INTERVAL_MS : Date.now()) : 0;

  return (
    <div className="backup-settings">
      <div className="backup-all">
        <div>
          <h3>{tx("Barcha ma'lumotlar")}</h3>
          <p>{tx("Hamma bo'limlar bitta faylda — har bir bo'lim alohida varaqda. Fayl Yuklanmalar (Загрузки) papkasiga tushadi.")}</p>
        </div>
        <div className="backup-actions">
          <button type="button" className="backup-btn excel" onClick={() => run(() => downloadExcel(), tx("Excel yuklandi"))}><FileSpreadsheet size={16} />Excel</button>
          <button type="button" className="backup-btn pdf" onClick={() => run(() => printPdf(BACKUP_SECTIONS, tx("CRM — barcha ma'lumotlar")))}><FileText size={16} />PDF</button>
        </div>
      </div>

      <div className="backup-auto">
        <div className="backup-auto-head">
          <HardDrive size={18} />
          <div>
            <h3>{tx("Avtomatik zaxira — har kuni")}</h3>
            <p>{tx("Hamma ma'lumot boshidan oxirigacha kuniga bir marta Excel faylga yoziladi. Papka tanlash shart emas: fayl Yuklanmalarga tushadi va Ish stolidagi «Zaxira malumot» papkasiga ko'chiriladi. CRM ochiq turganda ishlaydi.")}</p>
          </div>
          <button type="button" role="switch" aria-checked={auto.enabled} className={`backup-switch${auto.enabled ? " on" : ""}`} onClick={toggleAuto}><span /></button>
        </div>
        <div className="backup-auto-grid">
          <div><span>{tx("Papka")}</span><b>{auto.folderName || tx("Ish stoli → Zaxira malumot")}</b></div>
          <div><span>{tx("Oxirgi zaxira")}</span><b>{when(auto.lastAt)}</b></div>
          <div><span>{tx("Keyingi zaxira")}</span><b>{auto.enabled ? when(nextAt) : tx("O'chirilgan")}</b></div>
        </div>
        {supported ? (
          <p className="backup-hint">{tx("Ixtiyoriy: xohlasangiz faylni to'g'ridan-to'g'ri boshqa papkaga yozish uchun papka tanlashingiz mumkin.")}</p>
        ) : (
          <p className="backup-hint">{tx("Bu brauzer papka tanlashni qo'llamaydi — zaxira Yuklanmalar papkasiga tushadi. Ish stoliga saqlash uchun Chrome yoki Edge'dan foydalaning.")}</p>
        )}
        <div className="backup-actions">
          {supported && <button type="button" className="backup-btn" onClick={pickFolder}><FolderOpen size={16} />{tx(auto.folderName ? "Papkani almashtirish" : "Papka tanlash")}</button>}
          {supported && auto.folderName && <button type="button" className="backup-btn ghost" onClick={forgetFolder}>{tx("Papkani unutish")}</button>}
          <button type="button" className="backup-btn primary" disabled={busy} onClick={backupNow}><RefreshCw size={16} className={busy ? "spin" : ""} />{tx("Hozir zaxiralash")}</button>
        </div>
      </div>

      <div className="backup-list">
        <h3>{tx("Bo'limlar bo'yicha")}</h3>
        {BACKUP_SECTIONS.map((section) => (
          <div key={section.key} className="backup-row">
            <div className="backup-row-name"><Download size={14} />{tx(section.label)}<small>{counts[section.key] ?? 0} {tx("ta")}</small></div>
            <div className="backup-actions">
              <button type="button" className="backup-mini excel" onClick={() => run(() => downloadExcel([section]))}><FileSpreadsheet size={14} />Excel</button>
              <button type="button" className="backup-mini pdf" onClick={() => run(() => printPdf([section], tx(section.label)))}><FileText size={14} />PDF</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
