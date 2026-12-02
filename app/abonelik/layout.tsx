import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "E-posta aboneliği | Eğitim Enstitüsü",
  robots: { index: false, follow: false },
};

export default function SubscriptionLayout({ children }: { children: React.ReactNode }) {
  return children;
}
