import type { Metadata } from "next";
import SubpageHeader from "../components/SubpageHeader";
import LegalText from "../registration/LegalText";
import { AGREEMENT } from "../registration/legal";
import { TERMS_VERSION } from "../registration/shared";

export const metadata: Metadata = {
  title: "Katılım Sözleşmesi | Eğitim Enstitüsü",
  description: "Eğitim Enstitüsü eğitimlerine katılım koşulları.",
  alternates: { canonical: "/katilim-sozlesmesi" },
};

export default function AgreementPage() {
  return (
    <main>
      <SubpageHeader />
      <section className="legal-page">
        <p className="eyebrow">Kayıt koşulları</p>
        <h1>Katılım Sözleşmesi</h1>
        <p className="legal-version">Sürüm {TERMS_VERSION}</p>
        <LegalText sections={AGREEMENT} />
      </section>
      <footer className="subpage-footer"><p>© 2026 Psikolojik Araştırmalar Enstitüsü. Tüm Hakları Saklıdır.</p></footer>
    </main>
  );
}
