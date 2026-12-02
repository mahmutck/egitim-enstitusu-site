/**
 * Training registration: the "current training" shown across the site, the registration form
 * rules, payment methods and the emails sent to registrants. Shared by the worker, the admin
 * panel and the public pages.
 */

export type TrainingProgram = "biosomatik" | "hipnosomatik" | "uygulayici" | "diger";
export type TrainingFormat = "classroom" | "online" | "hybrid";

export const PROGRAM_NAMES: Record<TrainingProgram, string> = {
  biosomatik: "Biosomatik Eğitimi",
  hipnosomatik: "Hipnosomatik Eğitimi",
  uygulayici: "Hipnoz Uygulayıcı Sertifika Programı",
  diger: "Eğitim",
};

export const FORMAT_LABELS: Record<TrainingFormat, string> = {
  classroom: "Yüz yüze",
  online: "Çevrim içi",
  hybrid: "Yüz yüze ve çevrim içi",
};

/** What the public site knows about the training registrations are open for. */
export type PublicTraining = {
  slug: string;
  title: string;
  program: TrainingProgram;
  startDate: string;
  endDate: string;
  dateLabel: string;
  location: string | null;
  format: TrainingFormat;
  price: number;
  open: boolean;
  full: boolean;
};

export type RegistrationStatus = "awaiting_payment" | "paid" | "cancelled";

export const STATUS_LABELS: Record<RegistrationStatus, string> = {
  awaiting_payment: "Ödeme bekleniyor",
  paid: "Ödendi",
  cancelled: "İptal",
};

/**
 * Payment methods. Only bank transfer is live; a card provider (iyzico, PayTR…) is added by
 * enabling `card` and implementing its checkout + callback in worker/payments.ts. The form,
 * the registrations table and the admin panel already carry the method and provider fields.
 */
export type PaymentMethod = "transfer" | "card";
export const PAYMENT_METHODS: Record<PaymentMethod, { label: string; enabled: boolean; note: string }> = {
  transfer: { label: "Havale / EFT", enabled: true, note: "Kayıttan sonra banka bilgileri ve size özel açıklama kodu gösterilir." },
  card: { label: "Kredi / banka kartı", enabled: false, note: "Yakında" },
};
export const ENABLED_PAYMENT_METHODS = (Object.keys(PAYMENT_METHODS) as PaymentMethod[]).filter((key) => PAYMENT_METHODS[key].enabled);

/** Version of the participation agreement and privacy notice the registrant accepted. Bump when the texts change. */
export const TERMS_VERSION = "2026-12-v1";

export type BankDetails = { bankName: string; accountName: string; iban: string };

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

/** "2027-01-10" + "2027-01-12" -> "10–12 Ocak 2027" */
export function formatDateRange(start: string, end: string) {
  const [sy, sm, sd] = start.split("-").map(Number);
  const [ey, em, ed] = end.split("-").map(Number);
  if (!sy || !ey) return "";
  if (start === end) return `${sd} ${MONTHS[sm - 1]} ${sy}`;
  if (sy === ey && sm === em) return `${sd}–${ed} ${MONTHS[em - 1]} ${ey}`;
  if (sy === ey) return `${sd} ${MONTHS[sm - 1]} – ${ed} ${MONTHS[em - 1]} ${ey}`;
  return `${sd} ${MONTHS[sm - 1]} ${sy} – ${ed} ${MONTHS[em - 1]} ${ey}`;
}

export function formatPrice(amount: number) {
  return `${amount.toLocaleString("tr-TR")} TL`;
}

/** "TR12 0006 4000 …" with spaces every four characters. */
export function formatIban(iban: string) {
  return iban.replace(/\s+/g, "").toUpperCase().replace(/(.{4})/g, "$1 ").trim();
}

export function isIban(value: string) {
  return /^TR\d{24}$/.test(value.replace(/\s+/g, "").toUpperCase());
}

/** Short code the registrant writes in the transfer description, e.g. "HS-0042". */
export function registrationReference(program: TrainingProgram, id: number) {
  const prefix = { biosomatik: "BS", hipnosomatik: "HS", uygulayici: "HU", diger: "EE" }[program];
  return `${prefix}-${String(id).padStart(4, "0")}`;
}

/** Browser key that hides the registration prompts once someone has registered for this training. */
export function registeredKey(slug: string) {
  return `eenstitu-kayit:${slug}`;
}

export type RegistrationInput = {
  fullName: string;
  email: string;
  phone: string;
  birthYear: number;
  profession: string | null;
  city: string | null;
  instagram: string | null;
  paymentMethod: PaymentMethod;
  mediaConsent: boolean;
  marketingConsent: boolean;
};

/** Checks the public form; returns the cleaned values or the first problem in plain Turkish. */
export function validateRegistration(raw: Record<string, unknown>, now = Date.now()): { ok: true; value: RegistrationInput } | { ok: false; message: string } {
  const text = (key: string, max: number) => String(raw[key] ?? "").trim().replace(/\s+/g, " ").slice(0, max);
  const fullName = text("fullName", 120);
  const email = text("email", 254).toLowerCase();
  const phone = text("phone", 30);
  const birthYear = Number(raw.birthYear);
  const year = new Date(now).getUTCFullYear();
  if (fullName.split(" ").filter(Boolean).length < 2) return { ok: false, message: "Lütfen adınızı ve soyadınızı yazın." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: "E-posta adresiniz geçerli görünmüyor." };
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 10 || digits.length > 15) return { ok: false, message: "Lütfen cep telefonu numaranızı ülke koduyla birlikte yazın (ör. +90 5xx xxx xx xx)." };
  if (!Number.isInteger(birthYear) || birthYear < year - 100 || birthYear > year) return { ok: false, message: "Lütfen doğum yılınızı dört haneli yazın." };
  if (year - birthYear < 18) return { ok: false, message: "Eğitimlerimize 18 yaşını doldurmuş kişiler katılabilir." };
  if (raw.termsAccepted !== true) return { ok: false, message: "Kayıt için katılım sözleşmesini kabul etmeniz gerekiyor." };
  if (raw.privacyRead !== true) return { ok: false, message: "Kayıt için aydınlatma metnini okuduğunuzu onaylamanız gerekiyor." };
  if (raw.declaration !== true) return { ok: false, message: "Kayıt için yaş ve katılım beyanını onaylamanız gerekiyor." };
  const paymentMethod = String(raw.paymentMethod || "transfer") as PaymentMethod;
  if (!PAYMENT_METHODS[paymentMethod]?.enabled) return { ok: false, message: "Seçilen ödeme yöntemi şu anda kullanılamıyor." };
  const optional = (key: string, max: number) => text(key, max) || null;
  const instagram = optional("instagram", 60)?.replace(/^@+/, "") || null;
  return {
    ok: true,
    value: {
      fullName,
      email,
      phone: phone.startsWith("+") ? `+${digits}` : digits.startsWith("0") ? `+9${digits}` : digits.length === 10 ? `+90${digits}` : `+${digits}`,
      birthYear,
      profession: optional("profession", 80),
      city: optional("city", 60),
      instagram,
      paymentMethod,
      mediaConsent: raw.mediaConsent === true,
      marketingConsent: raw.marketingConsent === true,
    },
  };
}

export function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#039;");
}

export type EmailTraining = { title: string; dateLabel: string; location: string | null; format: TrainingFormat };

/** Branded email layout shared by registration and newsletter emails. `footerNote` is raw HTML (e.g. the unsubscribe link). */
export function emailShell({ origin, preheader, heading, body, footerNote = "" }: { origin: string; preheader: string; heading: string; body: string; footerNote?: string }) {
  const sans = "'Helvetica Neue', Arial, sans-serif";
  const serif = "Georgia, 'Times New Roman', serif";
  return `<!doctype html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(heading)}</title></head>
<body style="margin:0;padding:0;background:#efe9dc;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#efe9dc;padding:32px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fffdf8;border:1px solid #e2d8c3;">
<tr><td style="height:6px;background:#c8a45d;font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td align="center" style="padding:36px 40px 4px;"><img src="${origin}/images/email-logo.png" width="76" alt="Eğitim Enstitüsü" style="display:block;border:0;width:76px;height:auto;"></td></tr>
<tr><td style="padding:24px 44px 8px;font-family:${sans};font-size:15px;line-height:1.7;color:#3d4a5c;">
<h1 style="margin:0 0 16px;font-family:${serif};font-size:27px;line-height:1.25;font-weight:normal;color:#0b1d33;">${escapeHtml(heading)}</h1>
${body}
</td></tr>
<tr><td style="background:#0b1d33;padding:24px 40px;text-align:center;font-family:${sans};font-size:12px;line-height:1.8;color:#c9d2de;">
<strong style="color:#e8d5a9;font-family:${serif};font-size:15px;font-weight:normal;">Eğitim Enstitüsü</strong><br>
<a href="https://eenstitu.com" style="color:#c9d2de;text-decoration:none;">eenstitu.com</a> · +90 505 505 34 20 · info@eenstitu.com${footerNote ? `<br><span style="color:#9aa6b6;">${footerNote}</span>` : ""}
</td></tr>
</table></td></tr></table></body></html>`;
}

export function trainingBox(training: EmailTraining) {
  const rows = [
    ["Eğitim", training.title],
    ["Tarih", training.dateLabel],
    ["Katılım", FORMAT_LABELS[training.format]],
    ...(training.location ? [["Yer", training.location]] : []),
  ];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;border:1px solid #e9e1cf;background:#faf6ec;">${rows.map(([label, value]) => `<tr><td style="padding:9px 14px;width:110px;font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#8a6a2b;">${label}</td><td style="padding:9px 14px;color:#0b1d33;font-weight:bold;">${escapeHtml(value)}</td></tr>`).join("")}</table>`;
}

/** Sent right after registering: what was received and how to pay by bank transfer. */
export function registrationReceivedEmail({ name, reference, amount, training, bank, origin }: { name: string; reference: string; amount: number; training: EmailTraining; bank: BankDetails | null; origin: string }) {
  const first = name.trim().split(/\s+/)[0] || name;
  const subject = `Kaydınız alındı · ${training.title}`;
  const payment = bank
    ? `<p style="margin:0 0 8px;">Kaydınızın kesinleşmesi için eğitim ücretini aşağıdaki hesaba havale veya EFT ile gönderin. <strong>Açıklama kısmına mutlaka kayıt kodunuzu yazın.</strong></p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:14px 0;border:2px solid #0b1d33;">
<tr><td style="padding:10px 14px;font-size:12px;color:#5b6676;">Tutar</td><td style="padding:10px 14px;font-size:17px;font-weight:bold;color:#0b1d33;">${formatPrice(amount)}</td></tr>
<tr><td style="padding:10px 14px;font-size:12px;color:#5b6676;">Alıcı</td><td style="padding:10px 14px;color:#0b1d33;">${escapeHtml(bank.accountName)}</td></tr>
<tr><td style="padding:10px 14px;font-size:12px;color:#5b6676;">Banka</td><td style="padding:10px 14px;color:#0b1d33;">${escapeHtml(bank.bankName)}</td></tr>
<tr><td style="padding:10px 14px;font-size:12px;color:#5b6676;">IBAN</td><td style="padding:10px 14px;font-family:monospace;font-size:15px;color:#0b1d33;">${escapeHtml(formatIban(bank.iban))}</td></tr>
<tr><td style="padding:10px 14px;font-size:12px;color:#5b6676;">Açıklama</td><td style="padding:10px 14px;font-size:17px;font-weight:bold;color:#8a4b0f;">${escapeHtml(reference)} ${escapeHtml(name)}</td></tr>
</table>
<p style="margin:0;">Ödemeniz bize ulaştığında kaydınızın kesinleştiğini ayrıca e-postayla bildireceğiz.</p>`
    : `<p style="margin:0;">Ödeme bilgileri ekibimiz tarafından size kısa süre içinde iletilecek. Kayıt kodunuz: <strong>${escapeHtml(reference)}</strong></p>`;
  const html = emailShell({
    origin,
    preheader: `Kayıt kodunuz ${reference}. Ödeme bilgileri bu e-postada.`,
    heading: `Teşekkürler ${first}, kaydınız alındı.`,
    body: `${trainingBox(training)}${payment}
<p style="margin:18px 0 0;font-size:13px;color:#7a8594;">Sorularınız için bu e-postayı yanıtlayabilir veya WhatsApp hattımıza (+90 505 505 34 20) yazabilirsiniz.</p>`,
  });
  const text = [
    `Merhaba ${first},`,
    "",
    `${training.title} (${training.dateLabel}) için kaydınız alındı. Kayıt kodunuz: ${reference}`,
    "",
    ...(bank
      ? [`Kaydınızın kesinleşmesi için ${formatPrice(amount)} tutarını aşağıdaki hesaba gönderin ve açıklamaya "${reference} ${name}" yazın:`, `Alıcı: ${bank.accountName}`, `Banka: ${bank.bankName}`, `IBAN: ${formatIban(bank.iban)}`]
      : ["Ödeme bilgileri size kısa süre içinde iletilecek."]),
    "",
    "Eğitim Enstitüsü · eenstitu.com · +90 505 505 34 20",
  ].join("\n");
  return { subject, html, text };
}

/** Sent when the team marks the payment as received. */
export function paymentConfirmedEmail({ name, reference, training, origin }: { name: string; reference: string; training: EmailTraining; origin: string }) {
  const first = name.trim().split(/\s+/)[0] || name;
  const subject = `Kaydınız kesinleşti · ${training.title}`;
  const html = emailShell({
    origin,
    preheader: "Ödemeniz ulaştı, eğitimde görüşmek üzere.",
    heading: `${first}, kaydınız kesinleşti.`,
    body: `<p style="margin:0;">Ödemeniz bize ulaştı. Kayıt kodunuz <strong>${escapeHtml(reference)}</strong>.</p>${trainingBox(training)}
<p style="margin:0;">Eğitimden önce program ve katılım bilgilerini ayrıca paylaşacağız. Eğitimde görüşmek üzere.</p>`,
  });
  const text = `Merhaba ${first},\n\nÖdemeniz bize ulaştı; ${training.title} (${training.dateLabel}) kaydınız kesinleşti. Kayıt kodunuz: ${reference}\n\nEğitim Enstitüsü · eenstitu.com · +90 505 505 34 20`;
  return { subject, html, text };
}
