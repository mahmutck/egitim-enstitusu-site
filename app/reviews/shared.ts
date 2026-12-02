/**
 * Graduate reviews: helpers shared by the worker, the admin panel and the public pages.
 * Reviews can only be written by verified graduates (personal invite link or certificate
 * serial number) and are published only after an administrator approves them.
 */

import { slugifyName } from "../certificates/key.ts";

export type ReviewProgram = "biosomatik" | "hipnosomatik" | "uygulayici" | "diger";
export type ReviewStatus = "pending" | "approved" | "rejected";
export type NameDisplay = "full" | "initial";

export const PROGRAM_LABELS: Record<ReviewProgram, string> = {
  biosomatik: "Biosomatik Eğitimi",
  hipnosomatik: "Hipnosomatik Eğitimi",
  uygulayici: "Hipnoz Uygulayıcı Sertifika Programı",
  diger: "Eğitim Enstitüsü",
};

/** A published review as the public pages receive it (no email, no full name unless allowed). */
export type PublicReview = {
  id: number;
  name: string;
  program: ReviewProgram;
  training: string;
  year: string | null;
  profession: string | null;
  city: string | null;
  body: string;
  featured: boolean;
};

export const REVIEW_MIN = 40;
export const REVIEW_MAX = 800;

const EMAIL_PATTERN = /[^\s<>,;()]+@[^\s<>,;()]+\.[^\s<>,;()]+/;

/**
 * Splits a participant line typed in the admin panel into the name and an optional email,
 * e.g. "Ayşe Kaya, ayse@example.com" -> { name: "Ayşe Kaya", email: "ayse@example.com" }.
 */
export function splitParticipantLine(line: string): { name: string; email: string | null } {
  const match = line.match(EMAIL_PATTERN);
  if (!match) return { name: line.trim(), email: null };
  const name = line.replace(match[0], "").replace(/[\s,;<>()]+$/g, "").replace(/^[\s,;<>()]+/g, "").replace(/\s{2,}/g, " ").trim();
  return { name, email: match[0].toLowerCase() };
}

export function isEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

/** Which programme a verification record belongs to, from its title or slug. */
export function programOf(title: string, slug = ""): ReviewProgram {
  const text = slugifyName(`${title} ${slug}`);
  if (text.includes("uygulayici")) return "uygulayici";
  if (text.includes("hipnosomatik")) return "hipnosomatik";
  if (text.includes("biosomatik")) return "biosomatik";
  return "diger";
}

/** "Ayşe Gül Kaya" -> "Ayşe Gül K." */
export function shortName(fullName: string) {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words[0] || "";
  const last = words[words.length - 1];
  return `${words.slice(0, -1).join(" ")} ${last.charAt(0).toLocaleUpperCase("tr-TR")}.`;
}

export function publicName(fullName: string, display: NameDisplay) {
  return display === "full" ? fullName.trim() : shortName(fullName);
}

export function normalizeSerial(value: string) {
  return value.toLocaleUpperCase("tr-TR").replace(/[^A-Z0-9]/g, "");
}

/** True when the surname the visitor typed is one of the words of the participant's name. */
export function surnameMatches(typedName: string, participantName: string) {
  const typedWords = slugifyName(typedName).split("-").filter(Boolean);
  const words = new Set(slugifyName(participantName).split("-").filter(Boolean));
  const surname = typedWords[typedWords.length - 1];
  return Boolean(surname && surname.length >= 2 && words.has(surname));
}

/** Invitations go out automatically this many days after the training's last day. */
export const INVITE_DELAY_DAYS = 3;
/** Graduates who have not written a review get one reminder this many days after the invitation. */
export const REMINDER_DELAY_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Today's date in Istanbul as YYYY-MM-DD; training dates are stored as Istanbul calendar days. */
export function istanbulDate(now: number) {
  return new Date(now + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function addDays(isoDate: string, days: number) {
  return new Date(Date.parse(`${isoDate}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The day the automatic invitation goes out for a training ending on `endDate`. */
export function inviteDate(endDate: string) {
  return addDays(endDate, INVITE_DELAY_DAYS);
}

/** Latest training end date whose invitations are due today. */
export function inviteCutoff(now: number) {
  return addDays(istanbulDate(now), -INVITE_DELAY_DAYS);
}

/** Invitations sent before this moment are due a reminder. */
export function reminderCutoff(now: number) {
  return now - REMINDER_DELAY_DAYS * DAY_MS;
}

/** True once the training's last day has passed; records without dates count as finished. */
export function trainingFinished(endDate: string | null | undefined, now: number) {
  return !endDate || endDate < istanbulDate(now);
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

/** Branded HTML invitation asking a graduate to write a review. Table layout and inline styles for email clients. */
export function reviewInviteEmail({ name, training, url, origin, reminder = false }: { name: string; training: string; url: string; origin: string; reminder?: boolean }) {
  const firstName = escapeHtml(name.trim().split(/\s+/)[0] || name);
  const safeTraining = escapeHtml(training);
  const safeUrl = escapeHtml(url);
  const serif = "Georgia, 'Times New Roman', serif";
  const sans = "'Helvetica Neue', Arial, sans-serif";
  const first = name.trim().split(/\s+/)[0] || name;
  const subject = reminder ? `Hatırlatma: ${first}, deneyiminizi paylaşmak ister misiniz?` : `${first}, eğitim deneyiminizi bizimle paylaşır mısınız?`;
  const intro = reminder
    ? `Birkaç gün önce <strong style="color:#0b1d33;">${safeTraining}</strong> deneyiminizi sormak için size yazmıştık. Henüz fırsat bulamadıysanız diye kısa bir hatırlatma bırakıyoruz.`
    : `<strong style="color:#0b1d33;">${safeTraining}</strong> yolculuğunu bizimle paylaştığınız için teşekkür ederiz.`;
  const lastLine = reminder ? "Bu konuda size başka e-posta göndermeyeceğiz." : "Bu e-postayı, enstitümüzün bir eğitimini tamamladığınız için aldınız.";
  const html = `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#efe9dc;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${safeTraining} deneyiminizi iki dakikada paylaşın; yorumunuz yeni katılımcılara yol göstersin.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fffdf8;border:1px solid #e2d8c3;">
<tr><td style="height:6px;background:#c8a45d;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:40px 40px 8px;">
<img src="${origin}/images/email-logo.png" width="88" height="89" alt="Eğitim Enstitüsü" style="display:block;border:0;width:88px;height:auto;">
<p style="margin:18px 0 0;font-family:${sans};font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#8a6a2b;">Psikolojik Araştırmalar Enstitüsü</p>
</td></tr>
<tr><td style="padding:28px 48px 8px;">
<h1 style="margin:0;font-family:${serif};font-size:30px;line-height:1.2;font-weight:normal;color:#0b1d33;">Sevgili ${firstName},</h1>
<p style="margin:20px 0 0;font-family:${sans};font-size:16px;line-height:1.7;color:#3d4a5c;">${intro}</p>
<p style="margin:16px 0 0;font-family:${sans};font-size:16px;line-height:1.7;color:#3d4a5c;">Eğitimin size neler kattığını birkaç cümleyle anlatır mısınız? Yorumunuz, bu yola çıkmayı düşünen yeni katılımcılara yol gösterecek.</p>
</td></tr>
<tr><td align="center" style="padding:32px 48px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#0b1d33;">
<a href="${safeUrl}" style="display:inline-block;padding:17px 34px;font-family:${sans};font-size:14px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#e8d5a9;text-decoration:none;">Yorumumu yaz</a>
</td></tr></table>
<p style="margin:14px 0 0;font-family:${sans};font-size:13px;color:#7a8594;">Yaklaşık 2 dakika sürer · Kayıt gerekmez</p>
</td></tr>
<tr><td style="padding:24px 48px 8px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e9e1cf;"><tr><td style="padding-top:22px;font-family:${serif};font-size:17px;font-style:italic;line-height:1.6;color:#8a6a2b;">
“Yorumunuz yalnızca sizin onayınızla ve ekibimizin incelemesinden sonra sitemizdeki Mezunlarımız sayfasında yayımlanır.”
</td></tr></table>
</td></tr>
<tr><td style="padding:24px 48px 40px;font-family:${sans};font-size:12px;line-height:1.7;color:#7a8594;">
Buton çalışmazsa bu bağlantıyı tarayıcınıza yapıştırın:<br><a href="${safeUrl}" style="color:#315e86;word-break:break-all;">${safeUrl}</a>
</td></tr>
<tr><td style="background:#0b1d33;padding:26px 40px;text-align:center;font-family:${sans};font-size:12px;line-height:1.8;color:#c9d2de;">
<strong style="color:#e8d5a9;font-family:${serif};font-size:15px;font-weight:normal;">Eğitim Enstitüsü</strong><br>
<a href="https://eenstitu.com" style="color:#c9d2de;text-decoration:none;">eenstitu.com</a> · +90 505 505 34 20<br>
${lastLine}
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const textIntro = reminder ? `Birkaç gün önce ${training} deneyiminizi sormak için size yazmıştık; henüz fırsat bulamadıysanız diye kısa bir hatırlatma bırakıyoruz.` : `${training} yolculuğunu bizimle paylaştığınız için teşekkür ederiz.`;
  const text = `Sevgili ${first},\n\n${textIntro} Eğitimin size neler kattığını birkaç cümleyle anlatır mısınız? Yorumunuz yeni katılımcılara yol gösterecek.\n\nYorumunuzu yazmak için: ${url}\n\nEğitim Enstitüsü · eenstitu.com · +90 505 505 34 20`;
  return { subject, html, text };
}
