"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import SubpageHeader from "../components/SubpageHeader";
import { ArrowIcon } from "../components/ProgramArtwork";
import SubscribeForm from "../components/SubscribeForm";
import { NEWSLETTER_ENABLED } from "../newsletter/shared";
import { MARKETING_CONSENT_TEXT, MEDIA_CONSENT_TEXT } from "../registration/legal";
import {
  ENABLED_PAYMENT_METHODS,
  FORMAT_LABELS,
  formatIban,
  formatPrice,
  PAYMENT_METHODS,
  registeredKey,
  type BankDetails,
  type PaymentMethod,
  type PublicTraining,
} from "../registration/shared";

type Done = { reference: string | null; amount: number; bank: BankDetails | null; emailSent: boolean; duplicate?: string };

function remember(slug: string) {
  try { window.localStorage.setItem(registeredKey(slug), String(Date.now())); } catch { /* private mode */ }
}

function CopyButton({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button type="button" className="registration-copy" onClick={async () => { try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ } }} aria-label={`${label} kopyala`}>
      {copied ? "Kopyalandı" : "Kopyala"}
    </button>
  );
}

export default function RegistrationPage() {
  const [training, setTraining] = useState<PublicTraining | null | undefined>(undefined);
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", birthYear: "", profession: "", city: "", instagram: "", website: "" });
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(ENABLED_PAYMENT_METHODS[0]);
  const [checks, setChecks] = useState({ termsAccepted: false, privacyRead: false, declaration: false, mediaConsent: false, marketingConsent: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<Done | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    fetch("/api/training/current").then((response) => response.json()).then((data: { training?: PublicTraining | null }) => setTraining(data.training ?? null)).catch(() => setTraining(null));
  }, []);
  useEffect(() => { if (done) headingRef.current?.focus(); }, [done]);

  const field = (key: keyof typeof form) => ({ value: form[key], onChange: (event: { target: { value: string } }) => setForm({ ...form, [key]: event.target.value }) });
  const check = (key: keyof typeof checks) => ({ checked: checks[key], onChange: (event: { target: { checked: boolean } }) => setChecks({ ...checks, [key]: event.target.checked }) });

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!training) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/registrations", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, birthYear: Number(form.birthYear), ...checks, paymentMethod, training: training.slug }) });
      const data = await response.json().catch(() => ({})) as { ok?: boolean; message?: string; duplicate?: boolean; reference?: string | null; amount?: number; emailSent?: boolean; payment?: { kind: string; url?: string; bank?: BankDetails | null } };
      if (!response.ok || !data.ok) throw new Error(data.message || "Kaydınız şu anda alınamadı. Lütfen tekrar deneyin.");
      remember(training.slug);
      if (data.payment?.kind === "redirect" && data.payment.url) { window.location.href = data.payment.url; return; }
      setDone({ reference: data.reference ?? null, amount: data.amount ?? training.price, bank: data.payment?.bank ?? null, emailSent: Boolean(data.emailSent), duplicate: data.duplicate ? data.message : undefined });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (x) {
      setError(x instanceof Error ? x.message : "Kaydınız şu anda alınamadı.");
    } finally {
      setBusy(false);
    }
  }

  const closed = training && (!training.open || training.full);

  return (
    <main>
      <SubpageHeader />
      <section className="review-write registration">
        <div className="review-write-card">
          {training === undefined && <p>Eğitim bilgileri yükleniyor…</p>}

          {training === null && (
            <>
              <p className="eyebrow light">Eğitime kayıt</p>
              <h1>Şu anda açık bir kayıt dönemi yok.</h1>
              <p>{NEWSLETTER_ENABLED ? "Yeni dönem açıldığında size e-postayla haber verelim ya da WhatsApp hattımızdan bize yazın." : "Yeni dönem tarihlerini öğrenmek için WhatsApp hattımızdan bize yazabilirsiniz."}</p>
              <SubscribeForm source="kayit-kapali" title="Yeni dönem açılınca haber verelim" text="Kayıtlar açıldığı gün size e-posta gönderelim." />
              <a className="text-link light" href="/whatsapp">WhatsApp ile yazın</a>
            </>
          )}

          {training && (
            <div className="registration-training" aria-label="Eğitim bilgileri">
              <p className="eyebrow light">{done ? "Kaydınız alındı" : "Gündemdeki eğitim"}</p>
              {!done && <h1>{training.title}</h1>}
              <dl>
                <div><dt>Tarih</dt><dd>{training.dateLabel}</dd></div>
                <div><dt>Katılım</dt><dd>{FORMAT_LABELS[training.format]}</dd></div>
                {training.location && <div><dt>Yer</dt><dd>{training.location}</dd></div>}
                {training.price > 0 && <div><dt>Ücret</dt><dd>{formatPrice(training.price)}</dd></div>}
              </dl>
            </div>
          )}

          {training && done && (
            <div className="registration-done">
              <h1 ref={headingRef} tabIndex={-1}>{done.duplicate ? "Kaydınız zaten var." : "Teşekkürler, kaydınız alındı."}</h1>
              {done.duplicate ? <p>{done.duplicate}</p> : (
                <>
                  {done.bank ? (
                    <>
                      <p>Kaydınızın kesinleşmesi için eğitim ücretini aşağıdaki hesaba <b>havale veya EFT</b> ile gönderin. <b>Açıklama kısmına kayıt kodunuzu yazmayı unutmayın.</b></p>
                      <div className="registration-bank">
                        <div><span>Tutar</span><b>{formatPrice(done.amount)}</b></div>
                        <div><span>Alıcı</span><b>{done.bank.accountName}</b></div>
                        <div><span>Banka</span><b>{done.bank.bankName}</b></div>
                        <div><span>IBAN</span><b className="registration-iban">{formatIban(done.bank.iban)}</b><CopyButton value={done.bank.iban} label="IBAN" /></div>
                        {done.reference && <div className="is-reference"><span>Açıklama</span><b>{done.reference} {form.fullName}</b><CopyButton value={`${done.reference} ${form.fullName}`} label="Açıklama" /></div>}
                      </div>
                    </>
                  ) : (
                    <p>Ödeme bilgileri ekibimiz tarafından size kısa süre içinde iletilecek.{done.reference ? <> Kayıt kodunuz: <b>{done.reference}</b></> : null}</p>
                  )}
                  <p>{done.emailSent ? `Bu bilgileri ${form.email} adresine de gönderdik.` : "Bu sayfanın ekran görüntüsünü almanızı öneririz."} Ödemeniz ulaştığında kaydınızın kesinleştiğini e-postayla bildireceğiz.</p>
                </>
              )}
              <a className="text-link light" href="/">Ana sayfaya dön</a>
            </div>
          )}

          {training && !done && closed && (
            <>
              <p>{training.full ? "Bu eğitimin kontenjanı doldu." : "Bu eğitimin kayıtları kapandı."} {NEWSLETTER_ENABLED ? "Bir sonraki dönem açıldığında size haber verelim." : "Bir sonraki dönem için WhatsApp hattımızdan bize yazabilirsiniz."}</p>
              <SubscribeForm source="kayit-dolu" title="Bir sonraki dönemden haberdar olun" text="Yeni dönemin kayıtları açıldığı gün size e-posta gönderelim." defaultTopics={training.program === "diger" ? [] : [training.program]} />
              <a className="text-link light" href="/whatsapp">WhatsApp ile yazın</a>
            </>
          )}

          {training && !done && !closed && (
            <form className="review-form registration-form" onSubmit={submit}>
              <label>Ad soyad<input {...field("fullName")} required autoComplete="name" maxLength={120} /></label>
              <label>E-posta<input {...field("email")} required type="email" autoComplete="email" maxLength={254} /></label>
              <label>Cep telefonu <small>Ülke koduyla</small><input {...field("phone")} required type="tel" autoComplete="tel" placeholder="+90 5xx xxx xx xx" maxLength={30} /></label>
              <label>Doğum yılı<input {...field("birthYear")} required inputMode="numeric" pattern="[0-9]{4}" placeholder="Ör. 1988" maxLength={4} /></label>
              <label>Mesleğiniz <small>İsteğe bağlı</small><input {...field("profession")} maxLength={80} placeholder="Ör. Psikolojik danışman" /></label>
              <label>Şehir <small>İsteğe bağlı</small><input {...field("city")} maxLength={60} autoComplete="address-level2" /></label>
              <label>Instagram <small>İsteğe bağlı</small><input {...field("instagram")} maxLength={60} placeholder="@kullaniciadi" /></label>
              <input className="review-honeypot" tabIndex={-1} autoComplete="off" aria-hidden="true" {...field("website")} />

              {ENABLED_PAYMENT_METHODS.length > 1 ? (
                <fieldset className="wide review-name-choice">
                  <legend>Ödeme yöntemi</legend>
                  {ENABLED_PAYMENT_METHODS.map((method) => (
                    <label key={method}><input type="radio" name="paymentMethod" checked={paymentMethod === method} onChange={() => setPaymentMethod(method)} /> {PAYMENT_METHODS[method].label}</label>
                  ))}
                </fieldset>
              ) : (
                <p className="review-help wide">Ödeme: <b>{PAYMENT_METHODS[paymentMethod].label}</b>. {PAYMENT_METHODS[paymentMethod].note}</p>
              )}

              <fieldset className="wide registration-consents">
                <legend>Onaylar</legend>
                <label className="review-consent"><input type="checkbox" required {...check("termsAccepted")} /> <span><a href="/katilim-sozlesmesi" target="_blank" rel="noopener">Katılım Sözleşmesi</a>’ni okudum ve kabul ediyorum.</span></label>
                <label className="review-consent"><input type="checkbox" required {...check("privacyRead")} /> <span>Kişisel verilerimin işlenmesine ilişkin <a href="/kvkk-aydinlatma" target="_blank" rel="noopener">KVKK Aydınlatma Metni</a>’ni okudum.</span></label>
                <label className="review-consent"><input type="checkbox" required {...check("declaration")} /> <span>18 yaşını doldurdum ve eğitime katılmama engel bir sağlık durumum yok.</span></label>
                <p className="registration-optional">İsteğe bağlı onaylar (vermeseniz de kaydınız alınır):</p>
                <label className="review-consent"><input type="checkbox" {...check("mediaConsent")} /> <span>{MEDIA_CONSENT_TEXT}</span></label>
                <label className="review-consent"><input type="checkbox" {...check("marketingConsent")} /> <span>{MARKETING_CONSENT_TEXT}</span></label>
              </fieldset>

              <button className="button button-gold" disabled={busy}>{busy ? "Gönderiliyor…" : "Kaydımı tamamla"} <ArrowIcon /></button>
              {error && <p className="review-error wide" role="alert">{error}</p>}
            </form>
          )}
        </div>
      </section>
      <footer className="subpage-footer"><p>© 2026 Psikolojik Araştırmalar Enstitüsü. Tüm Hakları Saklıdır.</p></footer>
    </main>
  );
}
