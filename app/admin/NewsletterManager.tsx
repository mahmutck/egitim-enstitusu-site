"use client";

import { FormEvent, useEffect, useState } from "react";
import {
  CAMPAIGN_STATUS_LABELS,
  SUBSCRIBER_STATUS_LABELS,
  TOPIC_KEYS,
  TOPICS,
  type CampaignStatus,
  type SubscriberStatus,
  type Topic,
} from "../newsletter/shared";
import { formatDateRange } from "../registration/shared";

type Subscriber = { id: number; email: string; topics: Topic[]; status: SubscriberStatus; source: string | null; consent_at: number; confirmed_at: number | null; unsubscribed_at: number | null; created_at: number };
type Campaign = {
  id: number; kind: "training" | "manual"; training_id: number | null; subject: string | null; topic: Topic | null; status: CampaignStatus;
  send_at: number | null; sent_at: number | null; sent_count: number; delivered: number; training_title: string | null; start_date: string | null; end_date: string | null; created_at: number;
};

const SOURCES: Record<string, string> = { anasayfa: "Ana sayfa", mezunlar: "Mezunlar sayfası", kayit: "Kayıt formu", "kayit-kapali": "Kayıt sayfası (kapalı dönem)", "kayit-dolu": "Kayıt sayfası (kontenjan dolu)" };
const when = (time: number) => new Date(time).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const emptyDraft = { subject: "", heading: "", body: "", buttonLabel: "", buttonUrl: "", topic: "" };

async function post(body: unknown) {
  const response = await fetch("/api/admin/newsletter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as { ok?: boolean; message?: string };
  if (!response.ok || !data.ok) throw new Error(data.message || "İşlem yapılamadı.");
}

/** Subscribers, automatic training announcements and free-form announcements. */
export default function NewsletterManager() {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [draft, setDraft] = useState(emptyDraft);
  const [composing, setComposing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/admin/newsletter");
    const data = await response.json().catch(() => ({})) as { subscribers?: Subscriber[]; campaigns?: Campaign[] };
    setSubscribers(data.subscribers || []);
    setCampaigns(data.campaigns || []);
  }
  useEffect(() => { void load(); }, []);

  async function run(task: () => Promise<string>) {
    setBusy(true); setError(""); setMessage("");
    try { setMessage(await task()); await load(); }
    catch (x) { setError(x instanceof Error ? x.message : "İşlem yapılamadı."); }
    finally { setBusy(false); }
  }

  const active = subscribers.filter((s) => s.status === "active");
  const audience = (topic: Topic | null) => active.filter((s) => !topic || s.topics.length === 0 || s.topics.includes(topic)).length;

  function send(event: FormEvent) {
    event.preventDefault();
    const topic = (draft.topic || null) as Topic | null;
    if (!window.confirm(`Bu duyuru ${audience(topic)} aboneye gönderilecek. Gönderilen e-posta geri alınamaz. Devam edilsin mi?`)) return;
    void run(async () => {
      await post({ action: "send", ...draft });
      setDraft(emptyDraft); setComposing(false);
      return "Duyuru sıraya alındı; 15 dakika içinde gönderilmeye başlanacak.";
    });
  }

  function download() {
    const cell = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const rows = subscribers.map((s) => [s.email, SUBSCRIBER_STATUS_LABELS[s.status], s.topics.map((t) => TOPICS[t]).join(", ") || "Hepsi", SOURCES[s.source || ""] || s.source, new Date(s.consent_at).toLocaleString("tr-TR"), s.confirmed_at ? new Date(s.confirmed_at).toLocaleString("tr-TR") : ""].map(cell).join(";"));
    const blob = new Blob([`﻿${[["E-posta", "Durum", "İlgi alanları", "Kaynak", "İzin tarihi", "Onay tarihi"].map(cell).join(";"), ...rows].join("\n")}`], { type: "text/csv;charset=utf-8" });
    const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = "aboneler.csv"; link.click(); URL.revokeObjectURL(link.href);
  }

  const scheduled = campaigns.filter((c) => c.status === "scheduled" || c.status === "sending");
  const history = campaigns.filter((c) => c.status !== "scheduled" && c.status !== "sending");
  const title = (c: Campaign) => c.kind === "training" ? `Yeni eğitim duyurusu: ${c.training_title || "silinmiş eğitim"}${c.start_date && c.end_date ? ` (${formatDateRange(c.start_date, c.end_date)})` : ""}` : c.subject || "Duyuru";

  return (
    <section className="admin-card newsletter-manager" id="duyurular">
      <header className="certificate-manager-head">
        <div>
          <p className="eyebrow">E-posta aboneliği</p>
          <h2>Duyurular</h2>
          <p>Bir eğitim "Gündeme al" yapılınca 1 saat sonra ilgili abonelere duyuru e-postası kendiliğinden gider. Bu sürede aşağıdan iptal edebilirsiniz.</p>
        </div>
        <button type="button" className="button button-gold" onClick={() => setComposing(!composing)}>{composing ? "Vazgeç" : "Yeni duyuru yaz"}</button>
      </header>

      <div className="newsletter-stats">
        <div><b>{active.length}</b><span>Aktif abone</span></div>
        <div><b>{subscribers.filter((s) => s.status === "pending").length}</b><span>Onay bekleyen</span></div>
        <div><b>{subscribers.filter((s) => s.status === "unsubscribed").length}</b><span>Ayrılan</span></div>
        {TOPIC_KEYS.map((topic) => <div key={topic}><b>{audience(topic)}</b><span>{TOPICS[topic]} duyurusunu alır</span></div>)}
      </div>

      {message && <p className="admin-success" role="status">{message}</p>}
      {error && <p className="admin-error" role="alert">{error}</p>}

      {composing && (
        <form className="admin-form training-form" onSubmit={send}>
          <label className="wide">E-posta konusu<input value={draft.subject} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} required maxLength={150} placeholder="Ör. Mart ayı atölye programımız" /></label>
          <label className="wide">Başlık <small>Boş bırakılırsa konu yazılır</small><input value={draft.heading} onChange={(e) => setDraft({ ...draft, heading: e.target.value })} maxLength={150} /></label>
          <label className="wide">Metin <small>Paragrafları boş satırla ayırın</small><textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} required rows={8} maxLength={6000} /></label>
          <label>Düğme yazısı <small>İsteğe bağlı</small><input value={draft.buttonLabel} onChange={(e) => setDraft({ ...draft, buttonLabel: e.target.value })} maxLength={40} placeholder="Ör. Kayıt ol" /></label>
          <label>Düğme bağlantısı <small>https:// ile</small><input value={draft.buttonUrl} onChange={(e) => setDraft({ ...draft, buttonUrl: e.target.value })} maxLength={400} placeholder="https://eenstitu.com/kayit" /></label>
          <label className="wide">Kimlere gitsin?<select value={draft.topic} onChange={(e) => setDraft({ ...draft, topic: e.target.value })}>
            <option value="">Tüm aktif aboneler ({active.length})</option>
            {TOPIC_KEYS.map((topic) => <option key={topic} value={topic}>{TOPICS[topic]} ile ilgilenenler ({audience(topic)})</option>)}
          </select></label>
          <div className="wide newsletter-compose-actions">
            <button type="button" className="admin-forgot" disabled={busy || !draft.subject || !draft.body} onClick={() => void run(async () => { await post({ action: "test", ...draft }); return "Deneme e-postası panel hesabınızın adresine gönderildi."; })}>Önce kendime deneme gönder</button>
            <button className="button button-gold" disabled={busy}>Abonelere gönder</button>
          </div>
        </form>
      )}

      <h3 className="newsletter-subtitle">Sıradaki gönderimler</h3>
      {scheduled.length === 0 ? <p>Bekleyen gönderim yok.</p> : (
        <ul className="newsletter-campaigns">
          {scheduled.map((c) => (
            <li key={c.id} className="is-scheduled">
              <div><b>{title(c)}</b><small>{c.status === "sending" ? `Gönderiliyor · ${c.delivered} kişiye ulaştı` : `${c.send_at ? when(c.send_at) : ""} itibarıyla gönderilecek`} · {audience(c.topic)} abone</small></div>
              {c.status === "scheduled" && <button type="button" disabled={busy} onClick={() => { if (window.confirm("Bu gönderim iptal edilecek. Devam edilsin mi?")) void run(async () => { await post({ action: "cancel", id: c.id }); return "Gönderim iptal edildi."; }); }}>İptal et</button>}
            </li>
          ))}
        </ul>
      )}

      {history.length > 0 && (
        <details className="cert-settings">
          <summary>Geçmiş duyurular ({history.length})</summary>
          <ul className="newsletter-campaigns">
            {history.map((c) => (
              <li key={c.id}><div><b>{title(c)}</b><small>{CAMPAIGN_STATUS_LABELS[c.status]}{c.sent_at ? ` · ${when(c.sent_at)} · ${c.sent_count} kişiye gönderildi` : ""}</small></div></li>
            ))}
          </ul>
        </details>
      )}

      <details className="cert-settings">
        <summary>Aboneler ({subscribers.length})</summary>
        <div className="newsletter-subscribers">
          {subscribers.length > 0 && <button type="button" className="admin-forgot" onClick={download}>Excel'e aktar (CSV)</button>}
          <ul>
            {subscribers.map((s) => (
              <li key={s.id}>
                <div><b>{s.email}</b><small>{SUBSCRIBER_STATUS_LABELS[s.status]} · {s.topics.length ? s.topics.map((t) => TOPICS[t]).join(", ") : "Tüm duyurular"} · {SOURCES[s.source || ""] || s.source || "Site"} · {when(s.created_at)}</small></div>
                <button type="button" disabled={busy} onClick={() => { if (window.confirm(`${s.email} abone listesinden kalıcı olarak silinecek. Silme talebi gelen kişiler için kullanın. Devam edilsin mi?`)) void run(async () => { await post({ action: "delete_subscriber", id: s.id }); return "Abone silindi."; }); }}>Sil</button>
              </li>
            ))}
          </ul>
        </div>
      </details>
    </section>
  );
}
