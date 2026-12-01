import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Mezun yorumu yazın | Eğitim Enstitüsü",
  robots: { index: false, follow: false },
};

export default function WriteReviewLayout({ children }: { children: React.ReactNode }) {
  return children;
}
