/**
 * Email newsletter: double opt-in subscriptions, one-click unsubscribe, automatic training
 * announcements and a send queue that the 15-minute cron drains in small batches.
 */

import {
  ANNOUNCEMENT_DELAY_MS,
  cleanTopics,
  confirmSubscriptionEmail,
  isEmailAddress,
  manualAnnouncementEmail,
  SEND_BATCH_SIZE,
  topicOf,
  TOPIC_KEYS,
  trainingAnnouncementEmail,
  unsubscribeHeaders,
  wantsTopic,
  type CampaignStatus,
  type SubscriberStatus,
  type Topic,
} from "../app/newsletter/shared";
import { formatDateRange, type TrainingFormat, type TrainingProgram } from "../app/registration/shared";

type Statement = { bind(...values: unknown[]): Statement; run(): Promise<unknown>; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> };
export type NewsletterEnv = { DB: { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown> }; RESEND_API_KEY?: string };

export const NEWSLETTER_TABLES = [
  "CREATE TABLE IF NOT EXISTS subscribers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, topics TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'pending', token TEXT NOT NULL UNIQUE, source TEXT, consent_at INTEGER NOT NULL, confirmed_at INTEGER, unsubscribed_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers(status)",
  "CREATE TABLE IF NOT EXISTS campaigns (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, training_id INTEGER UNIQUE, subject TEXT, heading TEXT, body TEXT, button_label TEXT, button_url TEXT, topic TEXT, status TEXT NOT NULL, send_at INTEGER, sent_at INTEGER, sent_count INTEGER NOT NULL DEFAULT 0, created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS campaign_deliveries (campaign_id INTEGER NOT NULL, subscriber_id INTEGER NOT NULL, result TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (campaign_id, subscriber_id))",
];

const SITE = "https://eenstitu.com";
const FROM = "Eğitim Enstitüsü <info@eenstitu.com>";
const subscribeWindows = new Map<string, { count: number; resetAt: number }>();

type SubscriberRow = { id: number; email: string; topics: string; status: SubscriberStatus; token: string; source: string | null; consent_at: number; confirmed_at: number | null; unsubscribed_at: number | null; created_at: number; updated_at: number };
type CampaignRow = { id: number; kind: "training" | "manual"; training_id: number | null; subject: string | null; heading: string | null; body: string | null; button_label: string | null; button_url: string | null; topic: Topic | null; status: CampaignStatus; send_at: number | null; sent_at: number | null; sent_count: number; created_at: number };
type TrainingRow = { id: number; title: string; program: TrainingProgram; start_date: string; end_date: string; location: string | null; format: TrainingFormat; price: number; open: number; active: number };

function jsonError(message: string, status = 400) { return Response.json({ ok: false, message }, { status }); }

function randomToken() {
  const bytes = new Uint8Array(24); crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function istanbulToday(now: number) { return new Date(now + 3 * 3600 * 1000).toISOString().slice(0, 10); }

function parseTopics(json: string): Topic[] { try { return cleanTopics(JSON.parse(json)); } catch { return []; } }

async function sendOne(env: NewsletterEnv, to: string, message: { subject: string; html: string; text: string }, headers?: Record<string, string>) {
  if (!env.RESEND_API_KEY) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [to], reply_to: "info@eenstitu.com", subject: message.subject, html: message.html, text: message.text, ...(headers ? { headers } : {}) }),
  }).catch(() => null);
  return Boolean(response?.ok);
}

function rateLimited(request: Request) {
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now(); const current = subscribeWindows.get(key);
  if (!current || current.resetAt <= now) { subscribeWindows.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 }); return false; }
  current.count += 1; return current.count > 6;
}

/** POST /api/subscribe: starts a subscription and sends the confirmation email. */
export async function handleSubscribe(request: Request, env: NewsletterEnv) {
  if (rateLimited(request)) return jsonError("Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.", 429);
  const data = await request.json().catch(() => null) as { email?: string; topics?: unknown; source?: string; consent?: boolean; website?: string } | null;
  if (!data) return jsonError("Form bilgileri okunamadı.");
  const generic = { ok: true, message: "Onay e-postası gönderdik. Aboneliğinizi başlatmak için e-postadaki bağlantıya tıklayın." };
  if (data.website) return Response.json(generic); // honeypot
  const email = String(data.email || "").trim().toLowerCase();
  if (!isEmailAddress(email)) return jsonError("E-posta adresiniz geçerli görünmüyor.");
  if (data.consent !== true) return jsonError("Abone olmak için duyuru iletilerini almayı kabul etmeniz gerekiyor.");
  const topics = cleanTopics(data.topics);
  const source = String(data.source || "site").slice(0, 40);
  const now = Date.now();
  const existing = await env.DB.prepare("SELECT * FROM subscribers WHERE email=?").bind(email).first<SubscriberRow>();
  if (existing?.status === "active") {
    if (topics.length) await env.DB.prepare("UPDATE subscribers SET topics=?,updated_at=? WHERE id=?").bind(JSON.stringify(topics), now, existing.id).run();
    return Response.json(generic);
  }
  // Do not resend the confirmation more than once every 5 minutes.
  if (existing?.status === "pending" && now - existing.updated_at < 5 * 60 * 1000) return Response.json(generic);
  const token = existing?.token || randomToken();
  if (existing) await env.DB.prepare("UPDATE subscribers SET topics=?,status='pending',source=?,consent_at=?,unsubscribed_at=NULL,updated_at=? WHERE id=?").bind(JSON.stringify(topics), source, now, now, existing.id).run();
  else await env.DB.prepare("INSERT INTO subscribers (email,topics,status,token,source,consent_at,created_at,updated_at) VALUES (?,?,'pending',?,?,?,?,?)").bind(email, JSON.stringify(topics), token, source, now, now, now).run();
  await sendOne(env, email, confirmSubscriptionEmail({ token }));
  return Response.json(generic);
}

/**
 * Registrants who ticked the announcements box on the registration form are subscribed directly:
 * they gave consent on the form and confirmed the address by registering with it.
 */
export async function subscribeFromRegistration(env: NewsletterEnv, email: string, program: TrainingProgram) {
  const now = Date.now();
  const topic = topicOf(program);
  const existing = await env.DB.prepare("SELECT * FROM subscribers WHERE email=?").bind(email).first<SubscriberRow>();
  if (existing?.status === "active") return;
  if (existing) await env.DB.prepare("UPDATE subscribers SET status='active',confirmed_at=?,unsubscribed_at=NULL,consent_at=?,source='kayit',updated_at=? WHERE id=?").bind(now, now, now, existing.id).run();
  else await env.DB.prepare("INSERT INTO subscribers (email,topics,status,token,source,consent_at,confirmed_at,created_at,updated_at) VALUES (?,?,'active',?,'kayit',?,?,?,?)").bind(email, JSON.stringify(topic ? [topic] : []), randomToken(), now, now, now, now).run();
}

async function subscriberByToken(env: NewsletterEnv, token: string) {
  return token ? env.DB.prepare("SELECT * FROM subscribers WHERE token=?").bind(token).first<SubscriberRow>() : null;
}

function publicSubscriber(row: SubscriberRow) {
  return { email: row.email, status: row.status, topics: parseTopics(row.topics) };
}

/** POST /api/subscribe/manage: confirm, read, update topics or unsubscribe with the personal token. */
export async function handleManage(request: Request, env: NewsletterEnv) {
  const data = await request.json().catch(() => null) as { token?: string; action?: string; topics?: unknown } | null;
  const row = await subscriberByToken(env, String(data?.token || ""));
  if (!row) return jsonError("Bu bağlantı geçersiz veya süresi dolmuş.", 404);
  const now = Date.now();
  switch (data?.action) {
    case "confirm":
      if (row.status !== "active") await env.DB.prepare("UPDATE subscribers SET status='active',confirmed_at=?,unsubscribed_at=NULL,updated_at=? WHERE id=?").bind(now, now, row.id).run();
      break;
    case "topics":
      await env.DB.prepare("UPDATE subscribers SET topics=?,updated_at=? WHERE id=?").bind(JSON.stringify(cleanTopics(data.topics)), now, row.id).run();
      break;
    case "unsubscribe":
      await env.DB.prepare("UPDATE subscribers SET status='unsubscribed',unsubscribed_at=?,updated_at=? WHERE id=?").bind(now, now, row.id).run();
      break;
    case "resubscribe":
      await env.DB.prepare("UPDATE subscribers SET status='active',unsubscribed_at=NULL,consent_at=?,confirmed_at=COALESCE(confirmed_at,?),updated_at=? WHERE id=?").bind(now, now, now, row.id).run();
      break;
    case "read":
      break;
    default:
      return jsonError("Geçersiz işlem.");
  }
  const updated = await subscriberByToken(env, row.token);
  return Response.json({ ok: true, subscriber: publicSubscriber(updated!) });
}

/** POST /api/subscribe/unsubscribe?t=…: the one-click unsubscribe that email clients call (RFC 8058). */
export async function handleOneClickUnsubscribe(request: Request, env: NewsletterEnv) {
  const token = new URL(request.url).searchParams.get("t") || "";
  const row = await subscriberByToken(env, token);
  if (row && row.status !== "unsubscribed") await env.DB.prepare("UPDATE subscribers SET status='unsubscribed',unsubscribed_at=?,updated_at=? WHERE id=?").bind(Date.now(), Date.now(), row.id).run();
  return new Response("Abonelikten çıkıldı.", { status: 200, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

/**
 * Called whenever a training becomes the current one. Schedules a single announcement an hour
 * later; the queue re-reads the training when sending, so corrections made meanwhile are used.
 */
export async function scheduleTrainingAnnouncement(env: NewsletterEnv, trainingId: number, now = Date.now()) {
  const training = await env.DB.prepare("SELECT * FROM trainings WHERE id=?").bind(trainingId).first<TrainingRow>();
  if (!training || !training.open || training.start_date <= istanbulToday(now)) return null;
  const existing = await env.DB.prepare("SELECT id,status FROM campaigns WHERE training_id=?").bind(trainingId).first<{ id: number; status: CampaignStatus }>();
  if (existing) {
    // A cancelled announcement is scheduled again when the training is put back on the agenda.
    if (existing.status !== "cancelled") return existing.id;
    await env.DB.prepare("UPDATE campaigns SET status='scheduled',send_at=?,updated_at=? WHERE id=?").bind(now + ANNOUNCEMENT_DELAY_MS, now, existing.id).run();
    return existing.id;
  }
  await env.DB.prepare("INSERT INTO campaigns (kind,training_id,topic,status,send_at,created_at,updated_at) VALUES ('training',?,?,'scheduled',?,?,?)").bind(trainingId, topicOf(training.program), now + ANNOUNCEMENT_DELAY_MS, now, now).run();
  return (await env.DB.prepare("SELECT id FROM campaigns WHERE training_id=?").bind(trainingId).first<{ id: number }>())?.id ?? null;
}

/** A training taken off the agenda before its announcement went out is not announced. */
export async function cancelPendingTrainingAnnouncements(env: NewsletterEnv, exceptTrainingId: number | null) {
  await env.DB.prepare("UPDATE campaigns SET status='cancelled',updated_at=? WHERE kind='training' AND status='scheduled' AND training_id IS NOT ?").bind(Date.now(), exceptTrainingId).run();
}

function campaignMessage(campaign: CampaignRow, training: TrainingRow | null, token: string) {
  if (campaign.kind === "training" && training) {
    return trainingAnnouncementEmail({ token, training: { title: training.title, dateLabel: formatDateRange(training.start_date, training.end_date), location: training.location, format: training.format, program: training.program, price: training.price } });
  }
  return manualAnnouncementEmail({ subject: campaign.subject || "", heading: campaign.heading || campaign.subject || "", body: campaign.body || "", buttonLabel: campaign.button_label, buttonUrl: campaign.button_url, token });
}

/** Drains due campaigns in batches. Runs every 15 minutes; each subscriber gets each campaign at most once. */
export async function runNewsletterQueue(env: NewsletterEnv, now = Date.now()) {
  const summary = { campaigns: 0, sent: 0, cancelled: 0 };
  const due = (await env.DB.prepare("SELECT * FROM campaigns WHERE status IN ('scheduled','sending') AND send_at<=? ORDER BY send_at").bind(now).all<CampaignRow>()).results;
  let budget = SEND_BATCH_SIZE;
  for (const campaign of due) {
    if (budget <= 0) break;
    let training: TrainingRow | null = null;
    if (campaign.kind === "training") {
      training = await env.DB.prepare("SELECT * FROM trainings WHERE id=?").bind(campaign.training_id).first<TrainingRow>();
      // Never announce a training that is no longer current, closed, or already started.
      if (!training || !training.active || !training.open || training.start_date <= istanbulToday(now)) {
        await env.DB.prepare("UPDATE campaigns SET status='cancelled',updated_at=? WHERE id=?").bind(now, campaign.id).run();
        summary.cancelled += 1;
        continue;
      }
    }
    if (!env.RESEND_API_KEY) break;
    summary.campaigns += 1;
    if (campaign.status === "scheduled") await env.DB.prepare("UPDATE campaigns SET status='sending',updated_at=? WHERE id=?").bind(now, campaign.id).run();
    const pending = (await env.DB.prepare("SELECT * FROM subscribers s WHERE s.status='active' AND NOT EXISTS (SELECT 1 FROM campaign_deliveries d WHERE d.campaign_id=? AND d.subscriber_id=s.id) ORDER BY s.id LIMIT ?").bind(campaign.id, budget + 200).all<SubscriberRow>()).results;
    const skipped = pending.filter((row) => !wantsTopic(parseTopics(row.topics), campaign.topic));
    const recipients = pending.filter((row) => wantsTopic(parseTopics(row.topics), campaign.topic)).slice(0, budget);
    if (skipped.length) await env.DB.batch(skipped.map((row) => env.DB.prepare("INSERT OR IGNORE INTO campaign_deliveries (campaign_id,subscriber_id,result,created_at) VALUES (?,?,'skipped',?)").bind(campaign.id, row.id, now)));
    if (recipients.length) {
      const emails = recipients.map((row) => {
        const message = campaignMessage(campaign, training, row.token);
        return { from: FROM, to: [row.email], reply_to: "info@eenstitu.com", subject: message.subject, html: message.html, text: message.text, headers: unsubscribeHeaders(row.token) };
      });
      const response = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" }, body: JSON.stringify(emails) }).catch(() => null);
      if (!response?.ok) break; // provider limit or outage: retry on the next run
      await env.DB.batch(recipients.map((row) => env.DB.prepare("INSERT OR IGNORE INTO campaign_deliveries (campaign_id,subscriber_id,result,created_at) VALUES (?,?,'sent',?)").bind(campaign.id, row.id, now)));
      budget -= recipients.length;
      summary.sent += recipients.length;
    }
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM subscribers s WHERE s.status='active' AND NOT EXISTS (SELECT 1 FROM campaign_deliveries d WHERE d.campaign_id=? AND d.subscriber_id=s.id)").bind(campaign.id).first<{ n: number }>();
    if (!left?.n) {
      const sent = await env.DB.prepare("SELECT COUNT(*) AS n FROM campaign_deliveries WHERE campaign_id=? AND result='sent'").bind(campaign.id).first<{ n: number }>();
      await env.DB.prepare("UPDATE campaigns SET status='sent',sent_at=?,sent_count=?,updated_at=? WHERE id=?").bind(now, sent?.n ?? 0, now, campaign.id).run();
    }
  }
  if (summary.sent || summary.cancelled) console.log("newsletter-queue", JSON.stringify(summary));
  return summary;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Daily retention clean-up promised in the privacy notice: unconfirmed subscriptions after 30 days,
 * unsubscribe records after 3 years, unpaid or cancelled registrations after 1 year.
 */
export async function runRetentionCleanup(env: NewsletterEnv, now = Date.now()) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM campaign_deliveries WHERE subscriber_id IN (SELECT id FROM subscribers WHERE (status='pending' AND updated_at<?) OR (status='unsubscribed' AND unsubscribed_at<?))").bind(now - 30 * DAY_MS, now - 3 * 365 * DAY_MS),
    env.DB.prepare("DELETE FROM subscribers WHERE (status='pending' AND updated_at<?) OR (status='unsubscribed' AND unsubscribed_at<?)").bind(now - 30 * DAY_MS, now - 3 * 365 * DAY_MS),
    env.DB.prepare("DELETE FROM registrations WHERE status!='paid' AND updated_at<?").bind(now - 365 * DAY_MS),
  ]);
}

/** GET/POST /api/admin/newsletter: subscribers, scheduled/sent announcements, manual announcements. */
export async function handleAdminNewsletter(request: Request, env: NewsletterEnv, adminEmail: string) {
  if (request.method === "GET") {
    const subscribers = (await env.DB.prepare("SELECT id,email,topics,status,source,consent_at,confirmed_at,unsubscribed_at,created_at FROM subscribers ORDER BY created_at DESC").all<SubscriberRow>()).results.map((row) => ({ ...row, topics: parseTopics(row.topics) }));
    const campaigns = (await env.DB.prepare("SELECT c.*, t.title AS training_title, t.start_date, t.end_date, (SELECT COUNT(*) FROM campaign_deliveries d WHERE d.campaign_id=c.id AND d.result='sent') AS delivered FROM campaigns c LEFT JOIN trainings t ON t.id=c.training_id ORDER BY c.created_at DESC LIMIT 50").all<CampaignRow>()).results;
    return Response.json({ ok: true, subscribers, campaigns });
  }
  const data = await request.json().catch(() => null) as Record<string, unknown> | null;
  const now = Date.now();
  const action = String(data?.action || "");
  if (action === "cancel") {
    await env.DB.prepare("UPDATE campaigns SET status='cancelled',updated_at=? WHERE id=? AND status='scheduled'").bind(now, Number(data?.id)).run();
    return Response.json({ ok: true });
  }
  if (action === "delete_subscriber") {
    const id = Number(data?.id);
    await env.DB.batch([env.DB.prepare("DELETE FROM campaign_deliveries WHERE subscriber_id=?").bind(id), env.DB.prepare("DELETE FROM subscribers WHERE id=?").bind(id)]);
    return Response.json({ ok: true });
  }
  if (action === "test" || action === "send") {
    const subject = String(data?.subject || "").trim().slice(0, 150);
    const heading = String(data?.heading || "").trim().slice(0, 150) || subject;
    const body = String(data?.body || "").trim().slice(0, 6000);
    const buttonLabel = String(data?.buttonLabel || "").trim().slice(0, 40) || null;
    const buttonUrl = String(data?.buttonUrl || "").trim().slice(0, 400) || null;
    const topic = TOPIC_KEYS.includes(String(data?.topic) as Topic) ? String(data?.topic) as Topic : null;
    if (!subject || !body) return jsonError("Konu ve metin gerekli.");
    if (buttonUrl && !/^https:\/\//.test(buttonUrl)) return jsonError("Düğme bağlantısı https:// ile başlamalı.");
    if ((buttonLabel && !buttonUrl) || (!buttonLabel && buttonUrl)) return jsonError("Düğme için hem yazı hem bağlantı girin ya da ikisini de boş bırakın.");
    if (action === "test") {
      const ok = await sendOne(env, adminEmail, manualAnnouncementEmail({ subject: `[Deneme] ${subject}`, heading, body, buttonLabel, buttonUrl, token: "deneme" }));
      return ok ? Response.json({ ok: true }) : jsonError("Deneme e-postası gönderilemedi.", 502);
    }
    await env.DB.prepare("INSERT INTO campaigns (kind,subject,heading,body,button_label,button_url,topic,status,send_at,created_by,created_at,updated_at) VALUES ('manual',?,?,?,?,?,?,'scheduled',?,?,?,?)").bind(subject, heading, body, buttonLabel, buttonUrl, topic, now, adminEmail, now, now).run();
    return Response.json({ ok: true });
  }
  return jsonError("Geçersiz işlem.");
}
