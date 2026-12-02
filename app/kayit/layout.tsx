import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Eğitime kayıt | Eğitim Enstitüsü",
  description: "Gündemdeki eğitimimize online kayıt formu.",
  alternates: { canonical: "/kayit" },
};

export default function RegistrationLayout({ children }: { children: React.ReactNode }) {
  return children;
}
