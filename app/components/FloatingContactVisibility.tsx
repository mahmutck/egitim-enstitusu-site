"use client";

import { usePathname } from "next/navigation";
import FloatingContact from "./FloatingContact";

const publicPaths = new Set(["/", "/iletisim", "/instagram", "/programlar", "/mezunlar", "/whatsapp", "/kayit", "/katilim-sozlesmesi", "/kvkk-aydinlatma"]);

export default function FloatingContactVisibility() {
  const pathname = usePathname();
  const decodedPathname = decodeURIComponent(pathname);

  if (!publicPaths.has(decodedPathname)) return null;

  return <FloatingContact />;
}
