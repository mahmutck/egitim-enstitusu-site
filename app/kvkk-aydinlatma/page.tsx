import type { Metadata } from "next";
import SubpageHeader from "../components/SubpageHeader";
import LegalText from "../registration/LegalText";
import { PRIVACY_NOTICE } from "../registration/legal";
import { TERMS_VERSION } from "../registration/shared";

export const metadata: Metadata = {
  title: "KVKK Aydınlatma Metni | Eğitim Enstitüsü",
  description: "Eğitim kayıtları ve e-posta duyuru aboneliğinde kişisel verilerin işlenmesine ilişkin aydınlatma metni.",
  alternates: { canonical: "/kvkk-aydinlatma" },
};

export default function PrivacyNoticePage() {
  return (
    <main>
      <SubpageHeader />
      <section className="legal-page">
        <p className="eyebrow">Kişisel verilerin korunması</p>
        <h1>KVKK Aydınlatma Metni</h1>
        <p className="legal-version">Eğitim kayıtları ve e-posta aboneliği için · Sürüm {TERMS_VERSION}</p>
        <LegalText sections={PRIVACY_NOTICE} />
      </section>
      <footer className="subpage-footer"><p>© 2026 Psikolojik Araştırmalar Enstitüsü. Tüm Hakları Saklıdır.</p></footer>
    </main>
  );
}
