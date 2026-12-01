"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import SubpageHeader from "../../components/SubpageHeader";
import { ArrowIcon } from "../../components/ProgramArtwork";
import { publicName, REVIEW_MAX, REVIEW_MIN, type NameDisplay } from "../../reviews/shared";
import { ReviewCard } from "../ReviewsWall";

type Graduate = { fullName: string; training: string; year: string | null };
type Existing = { status: string; body: string; profession: string | null; city: string | null; name_display: NameDisplay } | null;

async function post<T>(path: string, body: unknown): Promise<T> {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({})) as { ok?: boolean; message?: string } & T;
  if (!response.ok || !data.ok) throw new Error(data.message || "İşlem şu anda tamamlanamadı. Lütfen tekrar deneyin.");
  return data;
}

export default function WriteReviewPage() {
  const [credentials, setCredentials] = useState<{ invite?: string; serial?: string; name?: string }>({});
  const [serial, setSerial] = useState("");
  const [name, setName] = useState("");
  const [graduate, setGraduate] = useState<Graduate | null>(null);
  const [existing, setExisting] = useState<Existing>(null);
  const [body, setBody] = useState("");
  const [profession, setProfession] = useState("");
  const [city, setCity] = useState("");
  const [nameDisplay, setNameDisplay] = useState<NameDisplay>("initial");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkingInvite, setCheckingInvite] = useState(true);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  async function verify(next: { invite?: string; serial?: string; name?: string }) {
    setBusy(true); setError("");
    try {
      const data = await post<{ graduate: Graduate; existing: Existing }>("/api/reviews/verify", next);
      setCredentials(next);
      setGraduate(data.graduate);
      setExisting(data.existing);
      if (data.existing) {
        setBody(data.existing.body);
        setProfession(data.existing.profession || "");
        setCity(data.existing.city || "");
        setNameDisplay(data.existing.name_display === "full" ? "full" : "initial");
      }
    } catch (x) {
      setError(x instanceof Error ? x.message : "Doğrulama yapılamadı.");
    } finally {
      setBusy(false);
    }
  }

  // A personal invite link (?davet=…) verifies the graduate without asking for anything.
  useEffect(() => {
    const invite = new URLSearchParams(window.location.search).get("davet");
    if (invite) void verify({ invite }).finally(() => setCheckingInvite(false));
    else setCheckingInvite(false);
  }, []);

  useEffect(() => { headingRef.current?.focus(); }, [graduate, done]);

  async function submitVerify(event: FormEvent) {
    event.preventDefault();
    await verify({ serial, name });
  }

  async function submitReview(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError("");
    try {
      await post("/api/reviews", { ...credentials, body, profession, city, nameDisplay, consent, website });
      setDone(true);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (x) {
      setError(x instanceof Error ? x.message : "Yorum gönderilemedi.");
    } finally {
      setBusy(false);
    }
  }

  const length = body.trim().length;

  return (
    <main>
      <SubpageHeader />
      <section className="review-write">
        {done ? (
          <div className="review-write-card review-thanks">
            <p className="eyebrow light">Teşekkürler</p>
            <h1 ref={headingRef} tabIndex={-1}>Yorumunuz bize ulaştı.</h1>
            <p>Ekibimiz yorumunuzu inceledikten sonra Mezunlarımız sayfasında yayımlayacağız. Paylaştığınız için çok teşekkür ederiz.</p>
            <a className="button button-gold" href="/mezunlar">Mezunlarımız sayfasına git <ArrowIcon /></a>
          </div>
        ) : !graduate ? (
          <div className="review-write-card">
            <p className="eyebrow light">Mezun yorumu</p>
            <h1 ref={headingRef} tabIndex={-1}>Deneyiminizi paylaşın.</h1>
            {checkingInvite ? (
              <p>Davet bağlantınız kontrol ediliyor…</p>
            ) : (
              <>
                <p>Yorumların gerçek mezunlarımıza ait olduğundan emin olmak için sertifikanızdaki seri numarasını ve soyadınızı yazın.</p>
                <form className="review-form" onSubmit={submitVerify}>
                  <label>Sertifika seri numarası<input value={serial} onChange={(event) => setSerial(event.target.value)} required placeholder="Ör. HS-ON-1910" autoComplete="off" /></label>
                  <label>Adınız ve soyadınız<input value={name} onChange={(event) => setName(event.target.value)} required placeholder="Sertifikadaki gibi" autoComplete="name" /></label>
                  <button className="button button-gold" disabled={busy}>{busy ? "Kontrol ediliyor…" : "Devam et"} <ArrowIcon /></button>
                </form>
                <p className="review-help">Seri numarası sertifikanızın alt kısmında yazar. Bulamazsanız <a href="/whatsapp">WhatsApp hattımızdan</a> bize yazın.</p>
              </>
            )}
            {error && <p className="review-error" role="alert">{error}</p>}
          </div>
        ) : (
          <div className="review-write-card">
            <p className="eyebrow light">Mezun yorumu</p>
            <h1 ref={headingRef} tabIndex={-1}>Merhaba {graduate.fullName.split(" ")[0]},</h1>
            <p><b>{graduate.training}{graduate.year ? ` (${graduate.year})` : ""}</b> mezunu olarak kaydınızı bulduk. Eğitimin size neler kattığını birkaç cümleyle anlatır mısınız?</p>
            {existing && <p className="review-help">Daha önce bir yorum gönderdiniz{existing.status === "approved" ? " ve yayında" : ""}. Değiştirip yeniden gönderirseniz yeni hâli incelendikten sonra yayımlanır.</p>}
            <form className="review-form" onSubmit={submitReview}>
              <label className="wide">Yorumunuz
                <textarea value={body} onChange={(event) => setBody(event.target.value)} rows={7} maxLength={REVIEW_MAX} required placeholder="Eğitime neden katıldınız, en çok neyi sevdiniz, size neler kattı?" />
                <small className={length > 0 && length < REVIEW_MIN ? "is-short" : undefined}>{length} / {REVIEW_MAX} karakter{length < REVIEW_MIN ? ` · en az ${REVIEW_MIN}` : ""}</small>
              </label>
              <p className="review-guideline wide">Eğitimlerimiz terapi veya tedavi amacı taşımaz; bu nedenle iyileşme ya da tedavi iddiası içeren yorumları yayımlayamıyoruz.</p>
              <label>Mesleğiniz <small>İsteğe bağlı</small><input value={profession} onChange={(event) => setProfession(event.target.value)} maxLength={80} placeholder="Ör. Psikolojik danışman" /></label>
              <label>Şehir <small>İsteğe bağlı</small><input value={city} onChange={(event) => setCity(event.target.value)} maxLength={60} placeholder="Ör. İzmir" /></label>
              <fieldset className="wide review-name-choice">
                <legend>Adınız sitede nasıl görünsün?</legend>
                <label><input type="radio" name="nameDisplay" checked={nameDisplay === "initial"} onChange={() => setNameDisplay("initial")} /> {publicName(graduate.fullName, "initial")}</label>
                <label><input type="radio" name="nameDisplay" checked={nameDisplay === "full"} onChange={() => setNameDisplay("full")} /> {publicName(graduate.fullName, "full")}</label>
              </fieldset>
              <input className="review-honeypot" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} aria-hidden="true" />
              {length >= REVIEW_MIN && (
                <div className="wide review-preview">
                  <p>Sitede böyle görünecek:</p>
                  <ReviewCard review={{ id: 0, name: publicName(graduate.fullName, nameDisplay), program: "diger", training: graduate.training, year: graduate.year, profession: profession.trim() || null, city: city.trim() || null, body: body.trim(), featured: false }} />
                </div>
              )}
              <label className="wide review-consent"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} required /> Yorumumun, seçtiğim ad ve bilgilerle Eğitim Enstitüsü’nün web sitesinde ve tanıtımlarında yayımlanmasına izin veriyorum. Bu izni dilediğim zaman WhatsApp veya e-postayla geri alabilirim.</label>
              <button className="button button-gold wide" disabled={busy || length < REVIEW_MIN}>{busy ? "Gönderiliyor…" : "Yorumumu gönder"} <ArrowIcon /></button>
            </form>
            {error && <p className="review-error" role="alert">{error}</p>}
          </div>
        )}
      </section>
      <footer className="subpage-footer"><p>© 2026 Psikolojik Araştırmalar Enstitüsü. Tüm Hakları Saklıdır.</p></footer>
    </main>
  );
}
