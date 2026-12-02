"use client";

import { useEffect, useRef, useState } from "react";
import SubpageHeader from "../components/SubpageHeader";
import { TOPIC_KEYS, TOPICS, type SubscriberStatus, type Topic } from "../newsletter/shared";

type Subscriber = { email: string; status: SubscriberStatus; topics: Topic[] };

async function manage(token: string, action: string, topics?: Topic[]) {
  const response = await fetch("/api/subscribe/manage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, action, topics }) });
  const data = await response.json().catch(() => ({})) as { ok?: boolean; message?: string; subscriber?: Subscriber };
  if (!response.ok || !data.ok || !data.subscriber) throw new Error(data.message || "İşlem yapılamadı.");
  return data.subscriber;
}

/** Confirmation (?onay=), unsubscribe (?cik=) and preferences (?t=) for newsletter subscribers. */
export default function SubscriptionPage() {
  const [token, setToken] = useState("");
  const [subscriber, setSubscriber] = useState<Subscriber | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const [key, value] = params.get("onay") ? ["confirm", params.get("onay")!] : params.get("cik") ? ["unsubscribe", params.get("cik")!] : ["read", params.get("t") || ""];
    setToken(value);
    if (!value) { setError("Bu sayfaya e-postanızdaki bağlantıyla ulaşabilirsiniz."); setBusy(false); return; }
    manage(value, key).then((row) => {
      setSubscriber(row); setTopics(row.topics);
      setNotice(key === "confirm" ? "Aboneliğiniz başladı. Yeni eğitim ve duyurularımızı e-postayla alacaksınız." : key === "unsubscribe" ? "Abonelikten çıktınız. Size bir daha duyuru e-postası göndermeyeceğiz." : "");
      window.history.replaceState(null, "", `/abonelik?t=${encodeURIComponent(value)}`);
    }).catch((x) => setError(x instanceof Error ? x.message : "İşlem yapılamadı.")).finally(() => setBusy(false));
  }, []);

  useEffect(() => { headingRef.current?.focus(); }, [notice, subscriber]);

  async function run(action: string, success: string) {
    setBusy(true); setError("");
    try { const row = await manage(token, action, topics); setSubscriber(row); setTopics(row.topics); setNotice(success); }
    catch (x) { setError(x instanceof Error ? x.message : "İşlem yapılamadı."); }
    finally { setBusy(false); }
  }

  const active = subscriber?.status === "active";

  return (
    <main>
      <SubpageHeader />
      <section className="review-write subscription-page">
        <div className="review-write-card">
          <p className="eyebrow light">E-posta aboneliği</p>
          <h1 ref={headingRef} tabIndex={-1}>{!subscriber ? "Abonelik" : active ? "Aboneliğiniz aktif." : subscriber.status === "unsubscribed" ? "Abonelikten çıktınız." : "Aboneliğiniz onay bekliyor."}</h1>
          {busy && !subscriber && <p>Kontrol ediliyor…</p>}
          {notice && <p className="subscription-notice" role="status">{notice}</p>}
          {subscriber && <p><b>{subscriber.email}</b></p>}
          {subscriber && active && (
            <div className="subscription-manage">
              <fieldset className="subscribe-topics">
                <legend>Hangi eğitimlerin duyurularını almak istersiniz? <small>(hiçbirini seçmezseniz hepsini alırsınız)</small></legend>
                {TOPIC_KEYS.map((topic) => (
                  <label key={topic}><input type="checkbox" checked={topics.includes(topic)} onChange={() => setTopics(topics.includes(topic) ? topics.filter((item) => item !== topic) : [...topics, topic])} /> {TOPICS[topic]}</label>
                ))}
              </fieldset>
              <div className="subscription-actions">
                <button type="button" className="button button-gold" disabled={busy} onClick={() => run("topics", "Tercihleriniz kaydedildi.")}>Tercihleri kaydet</button>
                <button type="button" className="promo-later" disabled={busy} onClick={() => run("unsubscribe", "Abonelikten çıktınız. Size bir daha duyuru e-postası göndermeyeceğiz.")}>Abonelikten çık</button>
              </div>
            </div>
          )}
          {subscriber?.status === "unsubscribed" && (
            <div className="subscription-actions">
              <button type="button" className="button button-gold" disabled={busy} onClick={() => run("resubscribe", "Yeniden abone oldunuz.")}>Yanlışlıkla mı çıktınız? Yeniden abone olun</button>
            </div>
          )}
          {subscriber?.status === "pending" && (
            <div className="subscription-actions">
              <button type="button" className="button button-gold" disabled={busy} onClick={() => run("confirm", "Aboneliğiniz başladı.")}>Aboneliğimi onayla</button>
            </div>
          )}
          {error && <p className="review-error" role="alert">{error}</p>}
          <a className="text-link light" href="/">Ana sayfaya dön</a>
        </div>
      </section>
      <footer className="subpage-footer"><p>© 2026 Psikolojik Araştırmalar Enstitüsü. Tüm Hakları Saklıdır.</p></footer>
    </main>
  );
}
