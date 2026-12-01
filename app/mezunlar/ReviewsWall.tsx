"use client";

import { useEffect, useState } from "react";
import { PROGRAM_LABELS, type PublicReview, type ReviewProgram } from "../reviews/shared";

const FILTERS: { key: ReviewProgram | "all"; label: string }[] = [
  { key: "all", label: "Tümü" },
  { key: "biosomatik", label: "Biosomatik" },
  { key: "hipnosomatik", label: "Hipnosomatik" },
  { key: "uygulayici", label: "Hipnoz Uygulayıcı" },
];

export function VerifiedMark() {
  return (
    <span className="review-verified">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5 10 17l9-10" /></svg>
      Doğrulanmış mezun
    </span>
  );
}

export function ReviewCard({ review }: { review: PublicReview }) {
  const details = [review.profession, review.city].filter(Boolean).join(", ");
  return (
    <figure className="review-card">
      <blockquote>{review.body}</blockquote>
      <figcaption>
        <b>{review.name}</b>
        {details && <small>{details}</small>}
        <small className="review-training">{review.training || PROGRAM_LABELS[review.program]}{review.year ? ` · ${review.year}` : ""}</small>
        <VerifiedMark />
      </figcaption>
    </figure>
  );
}

export default function ReviewsWall() {
  const [reviews, setReviews] = useState<PublicReview[] | null>(null);
  const [filter, setFilter] = useState<ReviewProgram | "all">("all");

  useEffect(() => {
    fetch("/api/reviews")
      .then((response) => response.json())
      .then((data: { reviews?: PublicReview[] }) => setReviews(data.reviews || []))
      .catch(() => setReviews([]));
  }, []);

  const shown = (reviews || []).filter((review) => filter === "all" || review.program === filter);
  const available = FILTERS.filter((item) => item.key === "all" || (reviews || []).some((review) => review.program === item.key));

  return (
    <section className="section reviews-section" aria-live="polite">
      {reviews && reviews.length > 0 && available.length > 2 && (
        <div className="reviews-filter" role="group" aria-label="Eğitime göre filtrele">
          {available.map((item) => (
            <button key={item.key} type="button" aria-pressed={filter === item.key} onClick={() => setFilter(item.key)}>{item.label}</button>
          ))}
        </div>
      )}
      {reviews === null && <p className="reviews-status">Yorumlar yükleniyor…</p>}
      {reviews && reviews.length === 0 && (
        <div className="reviews-empty-state">
          <h2>İlk yorumlar yakında burada.</h2>
          <p>Mezunlarımızın deneyimleri, onaylandıkça bu sayfada yayımlanacak. Eğitimlerimizden birini tamamladıysanız ilk yorumu siz yazın.</p>
          <a className="text-link" href="/mezunlar/yorum">Yorum yaz</a>
        </div>
      )}
      {shown.length > 0 && (
        <div className="reviews-grid">
          {shown.map((review) => <ReviewCard key={review.id} review={review} />)}
        </div>
      )}
    </section>
  );
}
