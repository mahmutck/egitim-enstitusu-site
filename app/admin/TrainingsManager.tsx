"use client";

import { FormEvent, useEffect, useState } from "react";
import DateRangePicker from "./DateRangePicker";
import {
  FORMAT_LABELS,
  formatDateRange,
  formatIban,
  formatPrice,
  PROGRAM_NAMES,
  STATUS_LABELS,
  type BankDetails,
  type RegistrationStatus,
  type TrainingFormat,
  type TrainingProgram,
} from "../registration/shared";

type Training = {
  id: number; slug: string; title: string; program: TrainingProgram; start_date: string; end_date: string; location: string | null;
  format: TrainingFormat; price: number; capacity: number | null; open: number; active: number; record_slug: string | null; registered: number; paid: number;
};

type Registration = {
  id: number; reference: string; full_name: string; email: string; phone: string; birth_year: number; profession: string | null; city: string | null;
  instagram: string | null; media_consent: number; marketing_consent: number; terms_version: string; accepted_at: number; status: RegistrationStatus;
  payment_method: string; amount: number; paid_at: number | null; created_at: number;
};

const emptyForm = { id: 0, title: "", program: "hipnosomatik" as TrainingProgram, startDate: "", endDate: "", location: "", format: "classroom" as TrainingFormat, price: "", capacity: "", open: true };
const day = (time: number) => new Date(time).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });

async function post<T = Record<string, unknown>>(path: string, body: unknown) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as { ok?: boolean; message?: string } & T;
  if (!response.ok || !data.ok) throw new Error(data.message || "İşlem yapılamadı.");
  return data;
}

function csv(rows: Registration[]) {
  const head = ["Kayıt kodu", "Ad soyad", "E-posta", "Telefon", "Doğum yılı", "Meslek", "Şehir", "Instagram", "Durum", "Tutar", "Kayıt tarihi", "Foto/video izni", "Duyuru izni"];
  const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
  const lines = rows.map((r) => [r.reference, r.full_name, r.email, r.phone, r.birth_year, r.profession, r.city, r.instagram, STATUS_LABELS[r.status], r.amount, day(r.created_at), r.media_consent ? "Evet" : "Hayır", r.marketing_consent ? "Evet" : "Hayır"].map(cell).join(";"));
  return `﻿${[head.map(cell).join(";"), ...lines].join("\n")}`;
}

/** Current training shown on the site, its registrations and the bank details shown after registering. */
export default function TrainingsManager({ onRecordsChanged }: { onRecordsChanged: () => Promise<void> }) {
  const [trainings, setTrainings] = useState<Training[]>([]);
  const [bank, setBank] = useState<BankDetails | null>(null);
  const [bankForm, setBankForm] = useState({ bankName: "", accountName: "", iban: "" });
  const [form, setForm] = useState(emptyForm);
  const [selected, setSelected] = useState<number | null>(null);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [filter, setFilter] = useState<RegistrationStatus | "all">("all");
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/admin/trainings");
    const data = await response.json().catch(() => ({})) as { trainings?: Training[]; bank?: BankDetails | null };
    const list = data.trainings || [];
    setTrainings(list);
    setBank(data.bank ?? null);
    if (data.bank) setBankForm({ bankName: data.bank.bankName, accountName: data.bank.accountName, iban: formatIban(data.bank.iban) });
    setSelected((current) => current ?? list.find((t) => t.active)?.id ?? list[0]?.id ?? null);
  }

  async function loadRegistrations(id: number | null) {
    if (!id) { setRegistrations([]); return; }
    const response = await fetch(`/api/admin/registrations?training=${id}`);
    const data = await response.json().catch(() => ({})) as { registrations?: Registration[] };
    setRegistrations(data.registrations || []);
  }

  useEffect(() => { void load(); }, []);
  useEffect(() => { void loadRegistrations(selected); }, [selected]);

  async function run(task: () => Promise<string | void>) {
    setBusy(true); setError(""); setMessage("");
    try {
      const done = await task();
      if (done) setMessage(done);
      await load();
      await loadRegistrations(selected);
    } catch (x) {
      setError(x instanceof Error ? x.message : "İşlem yapılamadı.");
    } finally {
      setBusy(false);
    }
  }

  function saveTraining(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      const data = await post<{ id?: number; activated?: boolean; announcement?: number | null }>("/api/admin/trainings", { action: "save", ...form, endDate: form.endDate || form.startDate });
      setShowForm(false); setForm(emptyForm);
      if (data.id) setSelected(data.id);
      return form.id ? "Eğitim güncellendi." : data.activated ? "Eğitim eklendi ve sitede gündemdeki eğitim olarak gösteriliyor. Abonelere duyuru e-postası 1 saat sonra gidecek (Duyurular bölümünden iptal edilebilir)." : "Eğitim eklendi. Sitede göstermek için \"Gündeme al\" düğmesine basın.";
    });
  }

  function edit(t: Training) {
    setForm({ id: t.id, title: t.title, program: t.program, startDate: t.start_date, endDate: t.end_date, location: t.location || "", format: t.format, price: String(t.price), capacity: t.capacity ? String(t.capacity) : "", open: Boolean(t.open) });
    setShowForm(true);
  }

  function registrationAction(r: Registration, action: string) {
    const prompts: Record<string, string> = {
      paid: `${r.full_name} için ödeme alındı olarak işaretlenecek ve kişiye "kaydınız kesinleşti" e-postası gidecek. Devam edilsin mi?`,
      cancel: `${r.full_name} kaydı iptal edilecek. Devam edilsin mi?`,
      delete: `${r.full_name} kaydı kalıcı olarak silinecek; geri alınamaz. Devam edilsin mi?`,
    };
    if (prompts[action] && !window.confirm(prompts[action])) return;
    void run(async () => {
      const data = await post<{ emailSent?: boolean }>("/api/admin/registrations", { id: r.id, action });
      if (action === "paid") return data.emailSent ? `${r.full_name}: ödeme alındı, onay e-postası gönderildi.` : `${r.full_name}: ödeme alındı olarak işaretlendi.`;
    });
  }

  function exportToCertificates(t: Training) {
    if (!window.confirm(`Ödemesi alınmış ${t.paid} kişi, e-postalarıyla birlikte "${t.title}" sertifika kaydına aktarılacak. Eğitim bitişinden 3 gün sonra yorum davetleri otomatik gidecek. Devam edilsin mi?`)) return;
    void run(async () => {
      const data = await post<{ added: number; total: number; slug: string }>("/api/admin/registrations/export", { trainingId: t.id });
      await onRecordsChanged();
      return `${data.added} kişi sertifika kaydına eklendi (kayıtta toplam ${data.total} kişi). Kayıt aşağıdaki "Tüm kayıtlar" listesinde.`;
    });
  }

  function download(t: Training) {
    const blob = new Blob([csv(registrations)], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `kayitlar-${t.slug}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const current = trainings.find((t) => t.id === selected) || null;
  const shown = registrations.filter((r) => filter === "all" || r.status === filter);
  const count = (status: RegistrationStatus) => registrations.filter((r) => r.status === status).length;

  return (
    <section className="admin-card trainings-manager" id="kayitlar">
      <header className="certificate-manager-head">
        <div>
          <p className="eyebrow">Eğitim kayıtları</p>
          <h2>Gündemdeki eğitim ve kayıtlar</h2>
          <p>Gündemdeki eğitim sitede açılır pencere ve "Kayıt ol" kutusuyla duyurulur; kayıt formu eenstitu.com/kayit adresindedir.</p>
        </div>
        <button type="button" className="button button-gold" onClick={() => { setForm(emptyForm); setShowForm(!showForm); }}>{showForm && !form.id ? "Vazgeç" : "Yeni eğitim ekle"}</button>
      </header>

      {!bank && <p className="admin-error">Banka bilgileri girilmedi. Kayıt olanlar ödeme bilgisini göremez; aşağıdan IBAN'ı ekleyin.</p>}
      {message && <p className="admin-success" role="status">{message}</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}

      {showForm && (
        <form className="admin-form training-form" onSubmit={saveTraining}>
          <label>Eğitim türü<select value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value as TrainingProgram })}>{(Object.keys(PROGRAM_NAMES) as TrainingProgram[]).map((key) => <option key={key} value={key}>{PROGRAM_NAMES[key]}</option>)}</select></label>
          <label>Sitede görünecek ad <small>Boş bırakılırsa eğitim türü yazılır</small><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={`Ör. 22. Grup ${PROGRAM_NAMES[form.program]}`} /></label>
          <div className="wide admin-field"><span className="admin-field-label">Eğitim tarihleri</span><DateRangePicker start={form.startDate} end={form.endDate} onChange={(startDate, endDate) => setForm({ ...form, startDate, endDate })} /></div>
          <label>Katılım şekli<select value={form.format} onChange={(e) => setForm({ ...form, format: e.target.value as TrainingFormat })}>{(Object.keys(FORMAT_LABELS) as TrainingFormat[]).map((key) => <option key={key} value={key}>{FORMAT_LABELS[key]}</option>)}</select></label>
          <label>Yer <small>İsteğe bağlı</small><input value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} placeholder="Ör. Kağıthane, İstanbul" /></label>
          <label>Ücret (TL)<input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" required placeholder="Ör. 12500" /></label>
          <label>Kontenjan <small>Boş bırakılırsa sınırsız</small><input value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value.replace(/[^\d]/g, "") })} inputMode="numeric" /></label>
          <label className="wide admin-check"><input type="checkbox" checked={form.open} onChange={(e) => setForm({ ...form, open: e.target.checked })} /> Kayıt açık (kapatılırsa form ve duyurular gizlenir)</label>
          <button className="button button-gold" disabled={busy || !form.startDate}>{busy ? "Kaydediliyor…" : form.id ? "Eğitimi güncelle" : "Eğitimi ekle"}</button>
        </form>
      )}

      {trainings.length > 0 && (
        <div className="training-list">
          {trainings.map((t) => (
            <article key={t.id} className={`${t.id === selected ? "is-selected" : ""} ${t.active ? "is-active" : ""}`}>
              <button type="button" className="training-pick" onClick={() => setSelected(t.id)} aria-pressed={t.id === selected}>
                <b>{t.title}</b>
                <small>{formatDateRange(t.start_date, t.end_date)} · {formatPrice(t.price)} · {t.registered} kayıt, {t.paid} ödendi{t.capacity ? ` · kontenjan ${t.capacity}` : ""}{!t.open ? " · kayıt kapalı" : ""}</small>
              </button>
              <div>
                {t.active ? <span className="training-badge">Sitede gündemde</span> : <button type="button" disabled={busy} onClick={() => void run(async () => { const data = await post<{ announcement?: number | null }>("/api/admin/trainings", { action: "activate", id: t.id }); return `"${t.title}" artık sitede gündemdeki eğitim.${data.announcement ? " Abonelere duyuru e-postası 1 saat sonra gidecek (Duyurular bölümünden iptal edilebilir)." : ""}`; })}>Gündeme al</button>}
                <button type="button" onClick={() => edit(t)}>Düzenle</button>
                {!t.registered && <button type="button" disabled={busy} onClick={() => { if (window.confirm(`"${t.title}" silinecek. Devam edilsin mi?`)) void run(async () => { await post("/api/admin/trainings", { action: "delete", id: t.id }); setSelected(null); return "Eğitim silindi."; }); }}>Sil</button>}
              </div>
            </article>
          ))}
          {trainings.some((t) => t.active) && <button type="button" className="admin-forgot" disabled={busy} onClick={() => void run(async () => { await post("/api/admin/trainings", { action: "activate", id: 0 }); return "Sitede gündemdeki eğitim kaldırıldı; duyurular gizlendi."; })}>Sitedeki duyuruyu kaldır</button>}
        </div>
      )}

      {current && (
        <div className="registrations">
          <div className="registrations-head">
            <h3>{current.title} · kayıtlar</h3>
            <div>
              {registrations.length > 0 && <button type="button" onClick={() => download(current)}>Excel'e aktar (CSV)</button>}
              {current.paid > 0 && <button type="button" disabled={busy} onClick={() => exportToCertificates(current)}>{current.record_slug ? "Sertifika kaydını güncelle" : "Sertifika kaydına aktar"}</button>}
            </div>
          </div>
          <div className="reviews-tabs" role="group" aria-label="Duruma göre filtrele">
            <button type="button" className={filter === "all" ? "is-active" : undefined} onClick={() => setFilter("all")}>Tümü<span>{registrations.length}</span></button>
            {(Object.keys(STATUS_LABELS) as RegistrationStatus[]).map((status) => (
              <button key={status} type="button" className={filter === status ? "is-active" : undefined} onClick={() => setFilter(status)}>{STATUS_LABELS[status]}<span>{count(status)}</span></button>
            ))}
          </div>
          {shown.length === 0 ? <p>Bu listede kayıt yok.</p> : (
            <ol className="registration-list">
              {shown.map((r) => (
                <li key={r.id} className={`is-${r.status}`}>
                  <div>
                    <b>{r.full_name}</b>
                    <small>{r.reference} · {STATUS_LABELS[r.status]}{r.paid_at ? ` (${day(r.paid_at)})` : ""} · Kayıt: {day(r.created_at)}</small>
                    <small>{r.email} · {r.phone} · {r.birth_year}{r.profession ? ` · ${r.profession}` : ""}{r.city ? ` · ${r.city}` : ""}{r.instagram ? ` · @${r.instagram}` : ""}</small>
                    <small className="registration-flags">Foto/video izni: {r.media_consent ? "Var" : "Yok"} · Duyuru izni: {r.marketing_consent ? "Var" : "Yok"} · Sözleşme sürümü {r.terms_version}</small>
                  </div>
                  <div className="registration-actions">
                    {r.status === "awaiting_payment" && <button type="button" className="button button-gold" disabled={busy} onClick={() => registrationAction(r, "paid")}>Ödeme alındı</button>}
                    {r.status === "paid" && <button type="button" disabled={busy} onClick={() => registrationAction(r, "unpaid")}>Ödemeyi geri al</button>}
                    {r.status !== "cancelled" ? <button type="button" disabled={busy} onClick={() => registrationAction(r, "cancel")}>İptal et</button> : <button type="button" disabled={busy} onClick={() => registrationAction(r, "restore")}>Geri al</button>}
                    {r.status === "cancelled" && <button type="button" disabled={busy} onClick={() => registrationAction(r, "delete")}>Sil</button>}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      <details className="cert-settings bank-settings" open={!bank}>
        <summary>Banka bilgileri (havale / EFT)</summary>
        <form className="admin-form" onSubmit={(event) => { event.preventDefault(); void run(async () => { await post("/api/admin/trainings", { action: "bank", ...bankForm }); return "Banka bilgileri kaydedildi."; }); }}>
          <label>Banka adı<input value={bankForm.bankName} onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })} required /></label>
          <label>Alıcı (hesap sahibi)<input value={bankForm.accountName} onChange={(e) => setBankForm({ ...bankForm, accountName: e.target.value })} required placeholder="Şirket unvanı" /></label>
          <label className="wide">IBAN<input value={bankForm.iban} onChange={(e) => setBankForm({ ...bankForm, iban: e.target.value.toUpperCase() })} required placeholder="TR00 0000 0000 0000 0000 0000 00" /></label>
          <button className="button button-gold" disabled={busy}>Banka bilgilerini kaydet</button>
        </form>
      </details>
    </section>
  );
}
