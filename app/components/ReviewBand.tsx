"use client";

import { useEffect, useState } from "react";
import { ArrowIcon } from "./ProgramArtwork";
import type { PublicReview } from "../reviews/shared";

/** The band appears on the homepage only once this many reviews are approved. */
export const REVIEW_BAND_MIN = 10;
const BAND_SIZE = 12;
const EXCERPT = 170;

function excerpt(text: string) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= EXCERPT) return flat;
  return `${flat.slice(0, flat.lastIndexOf(" ", EXCERPT)).replace(/[,.;:]$/, "")}…`;
}

function BandCard({ review }: { review: PublicReview }) {
  const details = [review.profession, review.city].filter(Boolean).join(", ");
  return (
    <figure className="band-card">
      <blockquote>{excerpt(review.body)}</blockquote>
      <figcaption>
        <b>{review.name}</b>{details && <span> · {details}</span>}
        <small>{review.training}{review.year ? ` · ${review.year}` : ""}</small>
        <span className="review-verified">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5 10 17l9-10" /></svg>
          Doğrulanmış mezun
        </span>
      </figcaption>
    </figure>
  );
}

/**
 * Homepage band of approved graduate reviews (featured first), scrolling sideways.
 * Hidden until REVIEW_BAND_MIN reviews are approved. Pauses on hover or focus; with
 * reduced motion it becomes a row the visitor scrolls by hand.
 */
export default function ReviewBand({ language }: { language: "tr" | "en" }) {
  const [reviews, setReviews] = useState<PublicReview[]>([]);

  useEffect(() => {
    fetch("/api/reviews")
      .then((response) => response.json())
      .then((data: { reviews?: PublicReview[] }) => setReviews(data.reviews || []))
      .catch(() => setReviews([]));
  }, []);

  if (reviews.length < REVIEW_BAND_MIN) return null;
  const shown = reviews.slice(0, BAND_SIZE);
  const tr = language === "tr";

  return (
    <section className="review-band" aria-labelledby="review-band-title">
      <div className="review-band-head">
        <div>
          <p className="eyebrow light">{tr ? "Mezunlarımız" : "Our graduates"}</p>
          <h2 id="review-band-title">{tr ? "Mezunlarımız anlatıyor." : "In our graduates’ words."}</h2>
        </div>
        <a className="text-link light" href="/mezunlar">{tr ? `Tüm yorumlar (${reviews.length})` : `All reviews (${reviews.length})`} <ArrowIcon /></a>
      </div>
      <div className="review-band-viewport" tabIndex={0} aria-label={tr ? "Mezun yorumları" : "Graduate reviews"}>
        <div className="review-band-track" style={{ animationDuration: `${shown.length * 7}s` }}>
          <div className="review-band-set">{shown.map((review) => <BandCard key={review.id} review={review} />)}</div>
          <div className="review-band-set" aria-hidden="true">{shown.map((review) => <BandCard key={review.id} review={review} />)}</div>
        </div>
      </div>
    </section>
  );
}
