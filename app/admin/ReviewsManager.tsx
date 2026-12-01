"use client";

import { useEffect, useState } from "react";
import { publicName, type NameDisplay, type ReviewStatus } from "../reviews/shared";

type AdminReview = {
  id: number;
  full_name: string;
  name_display: NameDisplay;
  training: string;
  year: string | null;
  profession: string | null;
  city: string | null;
  body: string;
  status: ReviewStatus;
  featured: number;
  created_at: number;
  updated_at: number;
};

const TABS: { status: ReviewStatus; label: string }[] = [
  { status: "pending", label: "Onay bekleyen" },
  { status: "approved", label: "Yayında" },
  { status: "rejected", label: "Reddedilen" },
];

/** Moderation of graduate reviews: nothing is published until it is approved here. */
export default function ReviewsManager() {
  const [reviews, setReviews] = useState<AdminReview[]>([]);
  const [tab, setTab] = useState<ReviewStatus>("pending");
  const [editing, setEditing] = useState<{ id: number; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/admin/reviews");
    const data = await response.json().catch(() => ({})) as { reviews?: AdminReview[] };
    setReviews(data.reviews || []);
  }
  useEffect(() => { void load(); }, []);

  async function act(id: number, action: string, body?: string) {
    if (action === "delete" && !window.confirm("Bu yorum kalıcı olarak silinecek. Devam edilsin mi?")) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin/reviews", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action, body }) });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; message?: string };
      if (!response.ok || !data.ok) throw new Error(data.message || "İşlem yapılamadı.");
      setEditing(null);
      await load();
    } catch (x) {
      setError(x instanceof Error ? x.message : "İşlem yapılamadı.");
    } finally {
      setBusy(false);
    }
  }

  const shown = reviews.filter((review) => review.status === tab);
  const count = (status: ReviewStatus) => reviews.filter((review) => review.status === status).length;

  return (
    <section className="admin-card reviews-manager" id="yorumlar">
      <header>
        <p className="eyebrow">Mezun yorumları</p>
        <h2>Yorumlar</h2>
        <p>Yorumlar siz onaylamadan sitede görünmez. Tedavi veya iyileşme iddiası içeren yorumları yayımlamayın; yazım hatalarını Düzenle ile düzeltebilirsiniz. Öne çıkanlar ana sayfada gösterilir.</p>
      </header>
      <div className="reviews-tabs" role="tablist">
        {TABS.map((item) => (
          <button key={item.status} type="button" role="tab" aria-selected={tab === item.status} className={tab === item.status ? "is-active" : undefined} onClick={() => setTab(item.status)}>
            {item.label} <span>{count(item.status)}</span>
          </button>
        ))}
      </div>
      {error && <p className="admin-error" role="alert">{error}</p>}
      {!shown.length && <p className="reviews-empty">Bu bölümde yorum yok.</p>}
      <ul className="reviews-admin-list">
        {shown.map((review) => (
          <li key={review.id}>
            <div className="reviews-admin-meta">
              <b>{review.full_name}</b>
              <small>
                Sitede: {publicName(review.full_name, review.name_display)} · {review.training}{review.year ? ` · ${review.year}` : ""}
                {review.profession ? ` · ${review.profession}` : ""}{review.city ? ` · ${review.city}` : ""}
                {" · "}{new Date(review.updated_at).toLocaleDateString("tr-TR")}
              </small>
              {review.featured ? <span className="reviews-featured">Öne çıkan</span> : null}
            </div>
            {editing?.id === review.id ? (
              <textarea rows={5} value={editing.body} onChange={(event) => setEditing({ id: review.id, body: event.target.value })} />
            ) : (
              <p className="reviews-admin-body">{review.body}</p>
            )}
            <div className="cert-actions">
              {editing?.id === review.id ? (
                <>
                  <button type="button" disabled={busy} onClick={() => act(review.id, "edit", editing.body)}>Kaydet</button>
                  <button type="button" onClick={() => setEditing(null)}>Vazgeç</button>
                </>
              ) : (
                <>
                  {review.status !== "approved" && <button type="button" disabled={busy} onClick={() => act(review.id, "approve")}>Onayla</button>}
                  {review.status === "approved" && <button type="button" disabled={busy} onClick={() => act(review.id, review.featured ? "unfeature" : "feature")}>{review.featured ? "Öne çıkarmayı kaldır" : "Öne çıkar"}</button>}
                  {review.status !== "rejected" && <button type="button" disabled={busy} onClick={() => act(review.id, "reject")}>{review.status === "approved" ? "Yayından kaldır" : "Reddet"}</button>}
                  <button type="button" onClick={() => setEditing({ id: review.id, body: review.body })}>Düzenle</button>
                  {review.status === "rejected" && <button type="button" disabled={busy} onClick={() => act(review.id, "delete")}>Sil</button>}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
