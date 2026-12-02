"use client";

import { FormEvent, useState } from "react";
import { NEWSLETTER_ENABLED, TOPIC_KEYS, TOPICS, type Topic } from "../newsletter/shared";

/** Newsletter signup used on several pages. Sends a confirmation email (double opt-in). */
export default function SubscribeForm(props: Parameters<typeof SubscribeFormInner>[0]) {
  return NEWSLETTER_ENABLED ? <SubscribeFormInner {...props} /> : null;
}

function SubscribeFormInner({ source, title = "Yeni eğitim ve duyurulardan haberdar olun", text = "Yeni dönemler, kayıt açılışları ve etkinliklerimizden ilk siz haberdar olun. Ayda birkaç e-postadan fazla göndermeyiz.", defaultTopics = [], tone = "dark" }: { source: string; title?: string; text?: string; defaultTopics?: Topic[]; tone?: "dark" | "light" }) {
  const [email, setEmail] = useState("");
  const [topics, setTopics] = useState<Topic[]>(defaultTopics);
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, topics, consent, source, website }) });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; message?: string };
      if (!response.ok || !data.ok) throw new Error(data.message || "Abonelik şu anda başlatılamadı.");
      setDone(data.message || "Onay e-postası gönderdik.");
    } catch (x) {
      setError(x instanceof Error ? x.message : "Abonelik şu anda başlatılamadı.");
    } finally {
      setBusy(false);
    }
  }

  const toggle = (topic: Topic) => setTopics(topics.includes(topic) ? topics.filter((item) => item !== topic) : [...topics, topic]);

  return (
    <section className={`subscribe subscribe-${tone}`} aria-labelledby={`subscribe-${source}`}>
      <div className="subscribe-copy">
        <p className="subscribe-eyebrow">E-posta aboneliği</p>
        <h2 id={`subscribe-${source}`}>{title}</h2>
        <p>{text}</p>
      </div>
      {done ? (
        <div className="subscribe-done" role="status">
          <b>Neredeyse tamam.</b>
          <p>{done} Gelen kutunuzda göremezseniz istenmeyen e-postalar klasörüne bakın.</p>
        </div>
      ) : (
        <form className="subscribe-form" onSubmit={submit}>
          <div className="subscribe-row">
            <label className="visually-hidden" htmlFor={`subscribe-email-${source}`}>E-posta adresiniz</label>
            <input id={`subscribe-email-${source}`} type="email" required autoComplete="email" placeholder="E-posta adresiniz" value={email} onChange={(event) => setEmail(event.target.value)} />
            <button className="button button-gold" disabled={busy}>{busy ? "Gönderiliyor…" : "Abone ol"}</button>
          </div>
          <fieldset className="subscribe-topics">
            <legend>İlgilendiğiniz eğitimler <small>(seçmezseniz hepsinden haberdar olursunuz)</small></legend>
            {TOPIC_KEYS.map((topic) => (
              <label key={topic}><input type="checkbox" checked={topics.includes(topic)} onChange={() => toggle(topic)} /> {TOPICS[topic]}</label>
            ))}
          </fieldset>
          <label className="subscribe-consent"><input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} /> <span>Yeni eğitim ve duyuruların bana e-postayla gönderilmesini istiyorum. <a href="/kvkk-aydinlatma" target="_blank" rel="noopener">Aydınlatma metni</a>. Dilediğim zaman tek tıkla ayrılabilirim.</span></label>
          <input className="review-honeypot" tabIndex={-1} autoComplete="off" aria-hidden="true" value={website} onChange={(event) => setWebsite(event.target.value)} />
          {error && <p className="subscribe-error" role="alert">{error}</p>}
        </form>
      )}
    </section>
  );
}
