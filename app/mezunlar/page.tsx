import type { Metadata } from "next";
import SubpageHeader from "../components/SubpageHeader";
import { ArrowIcon } from "../components/ProgramArtwork";
import ReviewsWall from "./ReviewsWall";
import SubscribeForm from "../components/SubscribeForm";

export const metadata: Metadata = {
  title: "Mezunlarımız anlatıyor | Eğitim Enstitüsü",
  description: "Biosomatik, Hipnosomatik ve Hipnoz Uygulayıcı eğitimlerimizi tamamlayan mezunlarımızın sertifika numarasıyla doğrulanmış yorumları.",
  alternates: { canonical: "/mezunlar" },
};

export default function GraduatesPage() {
  return (
    <main>
      <SubpageHeader />
      <section className="subpage-hero reviews-hero">
        <p className="eyebrow light">Mezunlarımız</p>
        <h1>Mezunlarımız anlatıyor.</h1>
        <p>Buradaki her yorum, eğitimlerimizi tamamlamış bir mezunumuza ait. Yorumlar sertifika kaydıyla doğrulanır ve ekibimizin incelemesinden sonra yayımlanır.</p>
        <a className="button button-gold" href="/mezunlar/yorum">Mezunuz, yorum yazmak istiyorum <ArrowIcon /></a>
      </section>
      <ReviewsWall />
      <SubscribeForm source="mezunlar" tone="light" />
      <footer className="subpage-footer"><p>© 2026 Psikolojik Araştırmalar Enstitüsü. Tüm Hakları Saklıdır.</p></footer>
    </main>
  );
}
