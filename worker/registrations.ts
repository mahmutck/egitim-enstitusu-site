/**
 * Training registration API: the current training shown on the site, the public registration
 * form, and the admin endpoints for trainings, bank details and registrations.
 */

import {
  formatDateRange,
  isIban,
  paymentConfirmedEmail,
  PROGRAM_NAMES,
  registrationReceivedEmail,
  registrationReference,
  TERMS_VERSION,
  validateRegistration,
  type BankDetails,
  type PublicTraining,
  type RegistrationStatus,
  type TrainingFormat,
  type TrainingProgram,
} from "../app/registration/shared";
import { startPayment } from "./payments";
import { NEWSLETTER_ENABLED } from "../app/newsletter/shared";
import { cancelPendingTrainingAnnouncements, scheduleTrainingAnnouncement, subscribeFromRegistration } from "./newsletter";

// D1 types are not available to the type checker in this project; keep the surface we use small.
type Statement = { bind(...values: unknown[]): Statement; run(): Promise<unknown>; first<T>(): Promise<T | null>; all<T>(): Promise<{ results: T[] }> };
export type RegistrationEnv = { DB: { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown> }; RESEND_API_KEY?: string };

export const REGISTRATION_TABLES = [
  "CREATE TABLE IF NOT EXISTS trainings (id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, program TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, location TEXT, format TEXT NOT NULL DEFAULT 'classroom', price INTEGER NOT NULL DEFAULT 0, capacity INTEGER, open INTEGER NOT NULL DEFAULT 1, active INTEGER NOT NULL DEFAULT 0, record_slug TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  "CREATE TABLE IF NOT EXISTS registrations (id INTEGER PRIMARY KEY AUTOINCREMENT, training_id INTEGER NOT NULL, reference TEXT UNIQUE, full_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, birth_year INTEGER NOT NULL, profession TEXT, city TEXT, instagram TEXT, media_consent INTEGER NOT NULL DEFAULT 0, marketing_consent INTEGER NOT NULL DEFAULT 0, terms_version TEXT NOT NULL, accepted_at INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'awaiting_payment', payment_method TEXT NOT NULL DEFAULT 'transfer', payment_provider TEXT, payment_reference TEXT, amount INTEGER NOT NULL, paid_at INTEGER, cancelled_at INTEGER, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE (training_id, email))",
  "CREATE INDEX IF NOT EXISTS idx_registrations_training ON registrations(training_id)",
  "CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL)",
];

const SITE_ORIGIN = "https://eenstitu.com";
const PROGRAMS: TrainingProgram[] = ["biosomatik", "hipnosomatik", "uygulayici", "diger"];
const FORMATS: TrainingFormat[] = ["classroom", "online", "hybrid"];
const registerWindows = new Map<string, { count: number; resetAt: number }>();

type TrainingRow = {
  id: number; slug: string; title: string; program: TrainingProgram; start_date: string; end_date: string; location: string | null;
  format: TrainingFormat; price: number; capacity: number | null; open: number; active: number; record_slug: string | null;
};

type RegistrationRow = {
  id: number; training_id: number; reference: string; full_name: string; email: string; phone: string; birth_year: number;
  profession: string | null; city: string | null; instagram: string | null; media_consent: number; marketing_consent: number;
  terms_version: string; accepted_at: number; status: RegistrationStatus; payment_method: string; payment_provider: string | null;
  amount: number; paid_at: number | null; cancelled_at: number | null; created_at: number;
};

function jsonError(message: string, status = 400) { return Response.json({ ok: false, message }, { status }); }

function slugify(value: string) {
  return value.toLocaleLowerCase("tr-TR").replaceAll("ı", "i").replaceAll("ş", "s").replaceAll("ğ", "g").replaceAll("ü", "u").replaceAll("ö", "o").replaceAll("ç", "c")
    .normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 80);
}

function isIsoDate(value: string) { return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)); }

async function activeCount(env: RegistrationEnv, trainingId: number) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations WHERE training_id=? AND status!='cancelled'").bind(trainingId).first<{ n: number }>();
  return row?.n ?? 0;
}

function emailTraining(training: TrainingRow) {
  return { title: training.title, dateLabel: formatDateRange(training.start_date, training.end_date), location: training.location, format: training.format };
}

async function sendEmail(env: RegistrationEnv, to: string, message: { subject: string; html: string; text: string }) {
  if (!env.RESEND_API_KEY) return false;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "Eğitim Enstitüsü <info@eenstitu.com>", to: [to], reply_to: "info@eenstitu.com", subject: message.subject, html: message.html, text: message.text }),
  }).catch(() => null);
  return Boolean(response?.ok);
}

export async function bankDetails(env: RegistrationEnv): Promise<BankDetails | null> {
  const row = await env.DB.prepare("SELECT value FROM site_settings WHERE key='bank'").first<{ value: string }>();
  try {
    const bank = row ? JSON.parse(row.value) as BankDetails : null;
    return bank && bank.iban && bank.accountName ? bank : null;
  } catch {
    return null;
  }
}

async function currentTrainingRow(env: RegistrationEnv) {
  return env.DB.prepare("SELECT * FROM trainings WHERE active=1 ORDER BY start_date LIMIT 1").first<TrainingRow>();
}

async function publicTraining(env: RegistrationEnv, training: TrainingRow): Promise<PublicTraining> {
  const full = training.capacity ? (await activeCount(env, training.id)) >= training.capacity : false;
  return {
    slug: training.slug, title: training.title, program: training.program, startDate: training.start_date, endDate: training.end_date,
    dateLabel: formatDateRange(training.start_date, training.end_date), location: training.location, format: training.format,
    price: training.price, open: Boolean(training.open), full,
  };
}

/** GET /api/training/current: the training the site is promoting, or null. */
export async function handleCurrentTraining(env: RegistrationEnv) {
  const training = await currentTrainingRow(env);
  return Response.json({ ok: true, training: training ? await publicTraining(env, training) : null }, { headers: { "Cache-Control": "public, max-age=60" } });
}

function registerRateLimited(request: Request) {
  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now(); const current = registerWindows.get(key);
  if (!current || current.resetAt <= now) { registerWindows.set(key, { count: 1, resetAt: now + 15 * 60 * 1000 }); return false; }
  current.count += 1; return current.count > 5;
}

/** POST /api/registrations: the public registration form. */
export async function handleRegister(request: Request, env: RegistrationEnv) {
  if (registerRateLimited(request)) return jsonError("Çok fazla deneme yapıldı. Lütfen biraz sonra tekrar deneyin.", 429);
  const raw = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!raw || typeof raw !== "object") return jsonError("Form bilgileri okunamadı.");
  if (String(raw.website || "")) return Response.json({ ok: true, reference: null }); // honeypot
  const training = await currentTrainingRow(env);
  if (!training || training.slug !== String(raw.training || "")) return jsonError("Bu eğitimin kaydı artık açık değil. Sayfayı yenileyip tekrar deneyin.", 409);
  if (!training.open) return jsonError("Bu eğitimin kayıtları kapandı. Bilgi için WhatsApp hattımıza yazabilirsiniz.", 409);
  const checked = validateRegistration(raw);
  if (!checked.ok) return jsonError(checked.message);
  const input = checked.value;
  const bank = await bankDetails(env);

  const existing = await env.DB.prepare("SELECT * FROM registrations WHERE training_id=? AND email=?").bind(training.id, input.email).first<RegistrationRow>();
  if (existing && existing.status !== "cancelled") {
    await sendEmail(env, existing.email, registrationReceivedEmail({ name: existing.full_name, reference: existing.reference, amount: existing.amount, training: emailTraining(training), bank, origin: SITE_ORIGIN }));
    return Response.json({ ok: true, duplicate: true, message: "Bu e-posta adresiyle bu eğitime zaten kaydınız var. Ödeme bilgilerini e-postanıza yeniden gönderdik." });
  }
  if (training.capacity && (await activeCount(env, training.id)) >= training.capacity) return jsonError("Bu eğitimin kontenjanı doldu. Bir sonraki dönem için WhatsApp hattımıza yazabilirsiniz.", 409);

  const now = Date.now();
  const values = [input.fullName, input.phone, input.birthYear, input.profession, input.city, input.instagram, input.mediaConsent ? 1 : 0, input.marketingConsent ? 1 : 0, TERMS_VERSION, now, input.paymentMethod, training.price, now];
  let id: number;
  if (existing) {
    // A cancelled registration with the same email is reopened rather than duplicated.
    await env.DB.prepare("UPDATE registrations SET full_name=?,phone=?,birth_year=?,profession=?,city=?,instagram=?,media_consent=?,marketing_consent=?,terms_version=?,accepted_at=?,payment_method=?,amount=?,updated_at=?,status='awaiting_payment',cancelled_at=NULL,paid_at=NULL WHERE id=?").bind(...values, existing.id).run();
    id = existing.id;
  } else {
    await env.DB.prepare("INSERT INTO registrations (full_name,phone,birth_year,profession,city,instagram,media_consent,marketing_consent,terms_version,accepted_at,payment_method,amount,updated_at,training_id,email,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(...values, training.id, input.email, now).run();
    const row = await env.DB.prepare("SELECT id FROM registrations WHERE training_id=? AND email=?").bind(training.id, input.email).first<{ id: number }>();
    id = row!.id;
  }
  const reference = existing?.reference || registrationReference(training.program, id);
  if (!existing) await env.DB.prepare("UPDATE registrations SET reference=? WHERE id=?").bind(reference, id).run();

  if (NEWSLETTER_ENABLED && input.marketingConsent) await subscribeFromRegistration(env, input.email, training.program);
  const payment = await startPayment(input.paymentMethod, { id, reference, amount: training.price, email: input.email, fullName: input.fullName });
  const sent = await sendEmail(env, input.email, registrationReceivedEmail({ name: input.fullName, reference, amount: training.price, training: emailTraining(training), bank, origin: SITE_ORIGIN }));
  await sendEmail(env, "info@eenstitu.com", {
    subject: `Yeni kayıt · ${training.title} · ${input.fullName}`,
    html: `<h2>Yeni eğitim kaydı</h2><p><b>${escape(input.fullName)}</b> · ${escape(input.email)} · ${escape(input.phone)}</p><p>${escape(training.title)} · Kayıt kodu ${escape(reference)}</p><p><a href="${SITE_ORIGIN}/admin#kayitlar">Yönetim panelinde aç</a></p>`,
    text: `Yeni kayıt: ${input.fullName} (${input.email}, ${input.phone}) · ${training.title} · ${reference}`,
  });

  return Response.json({
    ok: true,
    reference,
    amount: training.price,
    emailSent: sent,
    payment: payment.kind === "redirect" ? { kind: "redirect", url: payment.url } : { kind: "transfer", bank },
  });
}

function escape(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

/** Marks a registration as paid and emails the confirmation. Used by the admin panel and, later, by card payment callbacks. */
export async function markRegistrationPaid(env: RegistrationEnv, id: number, provider: string | null) {
  const registration = await env.DB.prepare("SELECT * FROM registrations WHERE id=?").bind(id).first<RegistrationRow>();
  if (!registration) return { ok: false as const, message: "Kayıt bulunamadı." };
  if (registration.status === "paid") return { ok: true as const, emailSent: false };
  await env.DB.prepare("UPDATE registrations SET status='paid',paid_at=?,cancelled_at=NULL,payment_provider=?,updated_at=? WHERE id=?").bind(Date.now(), provider, Date.now(), id).run();
  const training = await env.DB.prepare("SELECT * FROM trainings WHERE id=?").bind(registration.training_id).first<TrainingRow>();
  const emailSent = training ? await sendEmail(env, registration.email, paymentConfirmedEmail({ name: registration.full_name, reference: registration.reference, training: emailTraining(training), origin: SITE_ORIGIN })) : false;
  return { ok: true as const, emailSent };
}

/** GET/POST /api/admin/trainings: list, create/edit, choose the current training, bank details. */
export async function handleAdminTrainings(request: Request, env: RegistrationEnv) {
  if (request.method === "GET") {
    const trainings = (await env.DB.prepare("SELECT t.*, (SELECT COUNT(*) FROM registrations r WHERE r.training_id=t.id AND r.status!='cancelled') AS registered, (SELECT COUNT(*) FROM registrations r WHERE r.training_id=t.id AND r.status='paid') AS paid FROM trainings t ORDER BY t.start_date DESC").all<TrainingRow & { registered: number; paid: number }>()).results;
    return Response.json({ ok: true, trainings, bank: await bankDetails(env) });
  }
  const data = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = String(data?.action || "");
  const now = Date.now();

  if (action === "bank") {
    const bank = { bankName: String(data?.bankName || "").trim().slice(0, 80), accountName: String(data?.accountName || "").trim().slice(0, 120), iban: String(data?.iban || "").replace(/\s+/g, "").toUpperCase() };
    if (!bank.accountName || !bank.bankName) return jsonError("Banka adını ve alıcı adını yazın.");
    if (!isIban(bank.iban)) return jsonError("IBAN geçerli görünmüyor. TR ile başlayan 26 karakterli IBAN'ı yazın.");
    await env.DB.prepare("INSERT INTO site_settings (key,value,updated_at) VALUES ('bank',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(JSON.stringify(bank), now).run();
    return Response.json({ ok: true });
  }

  if (action === "activate") {
    const id = Number(data?.id);
    await env.DB.batch([
      env.DB.prepare("UPDATE trainings SET active=0,updated_at=? WHERE active=1").bind(now),
      ...(id ? [env.DB.prepare("UPDATE trainings SET active=1,updated_at=? WHERE id=?").bind(now, id)] : []),
    ]);
    // Announce the new current training to subscribers (automatically, an hour from now).
    if (NEWSLETTER_ENABLED) await cancelPendingTrainingAnnouncements(env, id || null);
    const announcement = NEWSLETTER_ENABLED && id ? await scheduleTrainingAnnouncement(env, id, now) : null;
    return Response.json({ ok: true, announcement });
  }

  if (action === "delete") {
    const id = Number(data?.id);
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM registrations WHERE training_id=?").bind(id).first<{ n: number }>();
    if (count?.n) return jsonError("Bu eğitimde kayıtlar var; silinemez. Kayıtları kapatmak için \"Kayıt açık\" işaretini kaldırın.");
    await env.DB.prepare("DELETE FROM trainings WHERE id=?").bind(id).run();
    return Response.json({ ok: true });
  }

  if (action !== "save") return jsonError("Geçersiz işlem.");
  const program = String(data?.program || "") as TrainingProgram;
  const format = String(data?.format || "classroom") as TrainingFormat;
  const start = String(data?.startDate || ""); const end = String(data?.endDate || start);
  const title = String(data?.title || "").trim().slice(0, 140) || PROGRAM_NAMES[program];
  const price = Math.round(Number(data?.price));
  const capacity = data?.capacity === "" || data?.capacity == null ? null : Math.round(Number(data.capacity));
  if (!PROGRAMS.includes(program)) return jsonError("Eğitim türünü seçin.");
  if (!FORMATS.includes(format)) return jsonError("Katılım şeklini seçin.");
  if (!isIsoDate(start) || !isIsoDate(end) || end < start) return jsonError("Eğitim tarihlerini seçin.");
  if (!Number.isFinite(price) || price < 0) return jsonError("Ücreti TL olarak yazın.");
  if (capacity !== null && (!Number.isFinite(capacity) || capacity < 1)) return jsonError("Kontenjan boş bırakılabilir ya da 1'den büyük olmalı.");
  const location = String(data?.location || "").trim().slice(0, 160) || null;
  const open = data?.open === false ? 0 : 1;
  const id = Number(data?.id) || 0;
  if (id) {
    await env.DB.prepare("UPDATE trainings SET title=?,program=?,start_date=?,end_date=?,location=?,format=?,price=?,capacity=?,open=?,updated_at=? WHERE id=?").bind(title, program, start, end, location, format, price, capacity, open, now, id).run();
    return Response.json({ ok: true, id });
  }
  let slug = slugify(`${title}-${start}`);
  if (await env.DB.prepare("SELECT 1 FROM trainings WHERE slug=?").bind(slug).first()) slug = `${slug}-${now.toString(36).slice(-4)}`;
  const hasActive = await env.DB.prepare("SELECT 1 FROM trainings WHERE active=1").first();
  await env.DB.prepare("INSERT INTO trainings (slug,title,program,start_date,end_date,location,format,price,capacity,open,active,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(slug, title, program, start, end, location, format, price, capacity, open, hasActive ? 0 : 1, now, now).run();
  const created = await env.DB.prepare("SELECT id FROM trainings WHERE slug=?").bind(slug).first<{ id: number }>();
  const announcement = NEWSLETTER_ENABLED && !hasActive && created ? await scheduleTrainingAnnouncement(env, created.id, now) : null;
  return Response.json({ ok: true, id: created?.id, activated: !hasActive, announcement });
}

/** GET/POST /api/admin/registrations: list one training's registrations and update their status. */
export async function handleAdminRegistrations(request: Request, env: RegistrationEnv) {
  if (request.method === "GET") {
    const trainingId = Number(new URL(request.url).searchParams.get("training"));
    const registrations = (await env.DB.prepare("SELECT * FROM registrations WHERE training_id=? ORDER BY created_at DESC").bind(trainingId).all<RegistrationRow>()).results;
    return Response.json({ ok: true, registrations });
  }
  const data = await request.json().catch(() => null) as { id?: number; action?: string } | null;
  const id = Number(data?.id);
  const now = Date.now();
  switch (data?.action) {
    case "paid": {
      const result = await markRegistrationPaid(env, id, "transfer");
      return result.ok ? Response.json(result) : jsonError(result.message, 404);
    }
    case "unpaid":
      await env.DB.prepare("UPDATE registrations SET status='awaiting_payment',paid_at=NULL,updated_at=? WHERE id=?").bind(now, id).run();
      return Response.json({ ok: true });
    case "cancel":
      await env.DB.prepare("UPDATE registrations SET status='cancelled',cancelled_at=?,updated_at=? WHERE id=?").bind(now, now, id).run();
      return Response.json({ ok: true });
    case "restore":
      await env.DB.prepare("UPDATE registrations SET status=CASE WHEN paid_at IS NULL THEN 'awaiting_payment' ELSE 'paid' END,cancelled_at=NULL,updated_at=? WHERE id=?").bind(now, id).run();
      return Response.json({ ok: true });
    case "delete":
      await env.DB.prepare("DELETE FROM registrations WHERE id=?").bind(id).run();
      return Response.json({ ok: true });
    default:
      return jsonError("Geçersiz işlem.");
  }
}

/** Paid participants of a training as "Ad Soyad, eposta" lines for the certificate record. */
export async function paidParticipants(env: RegistrationEnv, trainingId: number) {
  const training = await env.DB.prepare("SELECT * FROM trainings WHERE id=?").bind(trainingId).first<TrainingRow>();
  const rows = (await env.DB.prepare("SELECT full_name,email FROM registrations WHERE training_id=? AND status='paid' ORDER BY full_name").bind(trainingId).all<{ full_name: string; email: string }>()).results;
  return { training, participants: rows };
}

export async function setTrainingRecord(env: RegistrationEnv, trainingId: number, recordSlug: string) {
  await env.DB.prepare("UPDATE trainings SET record_slug=?,updated_at=? WHERE id=?").bind(recordSlug, Date.now(), trainingId).run();
}
