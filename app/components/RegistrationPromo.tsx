"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { FORMAT_LABELS, registeredKey, type PublicTraining } from "../registration/shared";

/** Pages where the floating "Kayıt ol" card appears; the popup itself only opens on the homepage. */
const PROMO_PATHS = new Set(["/", "/programlar", "/mezunlar", "/iletisim", "/instagram", "/whatsapp", "/uygunluk-testi"]);
const POPUP_DELAY_MS = 2500;

function read(storage: "local" | "session", key: string) {
  try { return (storage === "local" ? window.localStorage : window.sessionStorage).getItem(key); } catch { return null; }
}
function write(storage: "local" | "session", key: string) {
  try { (storage === "local" ? window.localStorage : window.sessionStorage).setItem(key, String(Date.now())); } catch { /* private mode */ }
}

/**
 * Promotes the training registrations are open for: a one-time popup on the homepage, then a small
 * floating card. Both disappear once this browser has registered for that training, and come back
 * automatically (with the new name) when the next training is set as current in the admin panel.
 */
export default function RegistrationPromo() {
  const pathname = decodeURIComponent(usePathname() || "/");
  const [training, setTraining] = useState<PublicTraining | null>(null);
  const [popup, setPopup] = useState(false);
  const [cardHidden, setCardHidden] = useState(true);
  const dialogRef = useRef<HTMLDivElement>(null);
  const eligible = PROMO_PATHS.has(pathname);

  useEffect(() => {
    if (!eligible || training) return;
    let cancelled = false;
    fetch("/api/training/current").then((response) => response.json()).then((data: { training?: PublicTraining | null }) => {
      const current = data.training;
      if (cancelled || !current || !current.open || current.full || read("local", registeredKey(current.slug))) return;
      setTraining(current);
      setCardHidden(Boolean(read("session", `eenstitu-promo-hidden:${current.slug}`)));
    }).catch(() => null);
    return () => { cancelled = true; };
  }, [eligible, training]);

  useEffect(() => {
    if (!training || pathname !== "/" || read("local", `eenstitu-promo-seen:${training.slug}`)) return;
    const timer = window.setTimeout(() => setPopup(true), POPUP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [training, pathname]);

  useEffect(() => {
    if (!popup || !training) return;
    const previous = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>(".button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      write("local", `eenstitu-promo-seen:${training.slug}`);
      setPopup(false);
    };
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("keydown", onKey); previous?.focus?.(); };
  }, [popup, training]);

  if (!training || !eligible) return null;

  function closePopup() {
    write("local", `eenstitu-promo-seen:${training!.slug}`);
    setPopup(false);
  }

  function hideCard() {
    write("session", `eenstitu-promo-hidden:${training!.slug}`);
    setCardHidden(true);
  }

  const details = [training.dateLabel, FORMAT_LABELS[training.format], training.location].filter(Boolean).join(" · ");

  return (
    <>
      {popup && (
        <div className="promo-overlay" onClick={(event) => { if (event.target === event.currentTarget) closePopup(); }}>
          <div className="promo-dialog" role="dialog" aria-modal="true" aria-labelledby="promo-title" ref={dialogRef}>
            <button type="button" className="promo-close" onClick={closePopup} aria-label="Kapat">×</button>
            <p className="promo-eyebrow">Kayıtlar açık</p>
            <h2 id="promo-title">{training.title}</h2>
            <p className="promo-details">{details}</p>
            <p>Online kayıt formunu doldurarak yerinizi ayırtın. Kayıt birkaç dakika sürer.</p>
            <div className="promo-actions">
              <a className="button button-gold" href="/kayit" onClick={() => write("local", `eenstitu-promo-seen:${training.slug}`)}>Kayıt ol</a>
              <button type="button" className="promo-later" onClick={closePopup}>Daha sonra</button>
            </div>
          </div>
        </div>
      )}
      {!popup && !cardHidden && pathname !== "/kayit" && (
        <aside className="promo-card" aria-label="Gündemdeki eğitime kayıt">
          <button type="button" className="promo-card-close" onClick={hideCard} aria-label="Kayıt kutusunu gizle">×</button>
          <span className="promo-card-label">Kayıtlar açık</span>
          <b>{training.title}</b>
          <small>{training.dateLabel}</small>
          <a href="/kayit">Kayıt ol <span aria-hidden="true">→</span></a>
        </aside>
      )}
    </>
  );
}
