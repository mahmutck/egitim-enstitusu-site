/**
 * Email newsletter: subscription topics, timing of automatic training announcements and the
 * emails subscribers receive. Shared by the worker, the admin panel and the public pages.
 */

import { emailShell, escapeHtml, formatPrice, PROGRAM_NAMES, trainingBox, type EmailTraining, type TrainingProgram } from "../registration/shared.ts";

/** Topics a subscriber can follow. An empty list means "everything". */
/**
 * Master switch for the newsletter. Off until the newsletter launch: signup forms, the admin
 * section, subscriptions from the registration form and automatic announcements stay inactive.
 * Registrants' announcement consent is still stored in `registrations.marketing_consent`.
 */
export const NEWSLETTER_ENABLED = false;

export type Topic = Exclude<TrainingProgram, "diger">;
export const TOPICS: Record<Topic, string> = {
  biosomatik: "Biosomatik",
  hipnosomatik: "Hipnosomatik",
  uygulayici: "Hipnoz Uygulayıcı",
};
export const TOPIC_KEYS = Object.keys(TOPICS) as Topic[];

export type SubscriberStatus = "pending" | "active" | "unsubscribed";
export const SUBSCRIBER_STATUS_LABELS: Record<SubscriberStatus, string> = {
  pending: "Onay bekliyor",
  active: "Aktif",
  unsubscribed: "Ayrıldı",
};

export type CampaignStatus = "draft" | "scheduled" | "sending" | "sent" | "cancelled";
export const CAMPAIGN_STATUS_LABELS: Record<CampaignStatus, string> = {
  draft: "Taslak",
  scheduled: "Zamanlandı",
  sending: "Gönderiliyor",
  sent: "Gönderildi",
  cancelled: "İptal edildi",
};

/** A training announcement waits this long after "Gündeme al", so a wrong date or price can still be fixed or the send cancelled. */
export const ANNOUNCEMENT_DELAY_MS = 60 * 60 * 1000;
/** Emails per queue run (every 15 minutes). Keeps each run short and within the email provider's limits. */
export const SEND_BATCH_SIZE = 90;

export function cleanTopics(value: unknown): Topic[] {
  return Array.isArray(value) ? [...new Set(value.map(String).filter((key): key is Topic => TOPIC_KEYS.includes(key as Topic)))] : [];
}

/** True when a subscriber following `topics` should receive a message about `topic` (null = general news). */
export function wantsTopic(topics: Topic[], topic: Topic | null) {
  return !topic || topics.length === 0 || topics.includes(topic);
}

export function topicOf(program: TrainingProgram): Topic | null {
  return program === "diger" ? null : program;
}

export function isEmailAddress(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

const SITE = "https://eenstitu.com";

export function unsubscribeUrl(token: string, origin = SITE) {
  return `${origin}/abonelik?cik=${encodeURIComponent(token)}`;
}
export function oneClickUnsubscribeUrl(token: string, origin = SITE) {
  return `${origin}/api/subscribe/unsubscribe?t=${encodeURIComponent(token)}`;
}
export function preferencesUrl(token: string, origin = SITE) {
  return `${origin}/abonelik?t=${encodeURIComponent(token)}`;
}

/** Headers that make Gmail/Outlook show their own one-click "unsubscribe" button. */
export function unsubscribeHeaders(token: string, origin = SITE) {
  return {
    "List-Unsubscribe": `<${oneClickUnsubscribeUrl(token, origin)}>, <mailto:info@eenstitu.com?subject=Abonelikten%20%C3%A7%C4%B1k>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

function footer(token: string, origin: string) {
  return `Bu e-postayı Eğitim Enstitüsü duyurularına abone olduğunuz için aldınız. <a href="${preferencesUrl(token, origin)}" style="color:#c9d2de;">Tercihlerinizi değiştirin</a> · <a href="${unsubscribeUrl(token, origin)}" style="color:#c9d2de;">Abonelikten çıkın</a>`;
}

function button(label: string, url: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:26px 0 6px;"><tr><td style="background:#0b1d33;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:16px 30px;font-family:'Helvetica Neue',Arial,sans-serif;font-size:14px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;color:#e8d5a9;text-decoration:none;">${escapeHtml(label)}</a></td></tr></table>`;
}

/** Double opt-in: the subscription starts only after this link is clicked. */
export function confirmSubscriptionEmail({ token, origin = SITE }: { token: string; origin?: string }) {
  const url = `${origin}/abonelik?onay=${encodeURIComponent(token)}`;
  const subject = "Aboneliğinizi onaylayın · Eğitim Enstitüsü";
  const html = emailShell({
    origin,
    preheader: "Yeni eğitim ve duyurularımızı almak için tek tıkla onaylayın.",
    heading: "Aboneliğinizi onaylayın",
    body: `<p style="margin:0;">Eğitim Enstitüsü’nün yeni eğitim ve duyurularını e-postayla almak için aşağıdaki düğmeye tıklayın.</p>${button("Aboneliğimi onayla", url)}
<p style="margin:14px 0 0;font-size:13px;color:#7a8594;">Bu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz; onaylamadığınız sürece size duyuru göndermeyiz.</p>`,
  });
  const text = `Eğitim Enstitüsü duyurularını almak için aboneliğinizi onaylayın:\n${url}\n\nBu isteği siz yapmadıysanız bu e-postayı yok sayabilirsiniz.`;
  return { subject, html, text };
}

export type AnnouncementTraining = EmailTraining & { program: TrainingProgram; price: number };

/** Automatic announcement for a training that was just set as current in the admin panel. */
export function trainingAnnouncementEmail({ training, token, origin = SITE }: { training: AnnouncementTraining; token: string; origin?: string }) {
  const subject = `Kayıtlar açıldı: ${training.title} · ${training.dateLabel}`;
  const html = emailShell({
    origin,
    preheader: `${training.title} için kayıtlar açıldı. ${training.dateLabel}.`,
    heading: `${training.title} için kayıtlar açıldı`,
    body: `<p style="margin:0;">${escapeHtml(PROGRAM_NAMES[training.program])} yeni dönemi için online kayıtlarımız başladı. Yerinizi ayırtmak için kayıt formunu doldurmanız yeterli.</p>${trainingBox(training)}${training.price > 0 ? `<p style="margin:0;">Ücret: <strong style="color:#0b1d33;">${formatPrice(training.price)}</strong></p>` : ""}${button("Kayıt ol", `${origin}/kayit`)}`,
    footerNote: footer(token, origin),
  });
  const text = `${training.title} için kayıtlar açıldı.\nTarih: ${training.dateLabel}${training.location ? `\nYer: ${training.location}` : ""}${training.price > 0 ? `\nÜcret: ${formatPrice(training.price)}` : ""}\n\nKayıt için: ${origin}/kayit\n\nAbonelikten çıkmak için: ${unsubscribeUrl(token, origin)}`;
  return { subject, html, text };
}

/** Free-form announcement written in the admin panel. Paragraphs are separated by blank lines. */
export function manualAnnouncementEmail({ subject, heading, body, buttonLabel, buttonUrl, token, origin = SITE }: { subject: string; heading: string; body: string; buttonLabel?: string | null; buttonUrl?: string | null; token: string; origin?: string }) {
  const paragraphs = body.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
  const html = emailShell({
    origin,
    preheader: paragraphs[0]?.slice(0, 120) || heading,
    heading,
    body: `${paragraphs.map((part) => `<p style="margin:0 0 14px;">${escapeHtml(part).replaceAll("\n", "<br>")}</p>`).join("")}${buttonLabel && buttonUrl ? button(buttonLabel, buttonUrl) : ""}`,
    footerNote: footer(token, origin),
  });
  const text = `${heading}\n\n${paragraphs.join("\n\n")}${buttonLabel && buttonUrl ? `\n\n${buttonLabel}: ${buttonUrl}` : ""}\n\nAbonelikten çıkmak için: ${unsubscribeUrl(token, origin)}`;
  return { subject, html, text };
}
