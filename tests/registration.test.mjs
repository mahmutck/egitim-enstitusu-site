import assert from "node:assert/strict";
import test from "node:test";

const { validateRegistration, registrationReference, formatDateRange, isIban, formatIban, registrationReceivedEmail } = await import("../app/registration/shared.ts");

const valid = { fullName: "Ayşe Kaya", email: "Ayse@Ornek.com", phone: "0532 111 22 33", birthYear: 1990, termsAccepted: true, privacyRead: true, declaration: true };
const now = Date.parse("2026-12-03T10:00:00Z");

test("a complete form is accepted and cleaned", () => {
  const result = validateRegistration({ ...valid, instagram: "@ayse.k", mediaConsent: true }, now);
  assert.equal(result.ok, true);
  assert.equal(result.value.email, "ayse@ornek.com");
  assert.equal(result.value.phone, "+905321112233");
  assert.equal(result.value.instagram, "ayse.k");
  assert.equal(result.value.mediaConsent, true);
  assert.equal(result.value.marketingConsent, false, "optional consents default to no");
});

test("phone numbers are stored with the country code", () => {
  assert.equal(validateRegistration({ ...valid, phone: "532 111 22 33" }, now).value.phone, "+905321112233");
  assert.equal(validateRegistration({ ...valid, phone: "+49 151 1234 5678" }, now).value.phone, "+4915112345678");
});

test("required consents, age and contact details are enforced", () => {
  assert.match(validateRegistration({ ...valid, termsAccepted: false }, now).message, /katılım sözleşmesini/);
  assert.match(validateRegistration({ ...valid, privacyRead: false }, now).message, /aydınlatma metnini/);
  assert.match(validateRegistration({ ...valid, declaration: false }, now).message, /beyan/);
  assert.match(validateRegistration({ ...valid, birthYear: 2010 }, now).message, /18 yaşını/);
  assert.match(validateRegistration({ ...valid, fullName: "Ayşe" }, now).message, /soyadınızı/);
  assert.match(validateRegistration({ ...valid, email: "ayse@" }, now).message, /E-posta/);
  assert.match(validateRegistration({ ...valid, phone: "123" }, now).message, /telefon/);
  assert.match(validateRegistration({ ...valid, paymentMethod: "card" }, now).message, /ödeme yöntemi/, "card payments are not live yet");
});

test("references, dates and IBANs are formatted for people", () => {
  assert.equal(registrationReference("hipnosomatik", 42), "HS-0042");
  assert.equal(formatDateRange("2027-01-10", "2027-01-12"), "10–12 Ocak 2027");
  assert.equal(formatDateRange("2027-01-30", "2027-02-02"), "30 Ocak – 2 Şubat 2027");
  assert.ok(isIban("TR33 0006 1005 1978 6457 8413 26"));
  assert.ok(!isIban("TR12 3456"));
  assert.equal(formatIban("tr330006100519786457841326"), "TR33 0006 1005 1978 6457 8413 26");
});

test("the registration email carries the transfer details and escapes names", () => {
  const email = registrationReceivedEmail({ name: "Ayşe <b>Kaya</b>", reference: "HS-0042", amount: 12500, training: { title: "Hipnosomatik Eğitimi", dateLabel: "10–12 Ocak 2027", location: null, format: "classroom" }, bank: { bankName: "Örnek Bank", accountName: "Eğitim Enstitüsü Ltd. Şti.", iban: "TR330006100519786457841326" }, origin: "https://eenstitu.com" });
  assert.match(email.html, /TR33 0006 1005 1978 6457 8413 26/);
  assert.match(email.html, /HS-0042/);
  assert.match(email.html, /12\.500 TL/);
  assert.doesNotMatch(email.html, /<b>Kaya<\/b>/);
});

const newsletter = await import("../app/newsletter/shared.ts");

test("newsletter topics: empty means everything, general news reaches everyone", () => {
  assert.deepEqual(newsletter.cleanTopics(["hipnosomatik", "x", "hipnosomatik"]), ["hipnosomatik"]);
  assert.equal(newsletter.wantsTopic([], "biosomatik"), true);
  assert.equal(newsletter.wantsTopic(["hipnosomatik"], "biosomatik"), false);
  assert.equal(newsletter.wantsTopic(["hipnosomatik"], null), true);
});

test("every newsletter email carries an unsubscribe link and one-click headers", () => {
  const training = { title: "22. Grup Hipnosomatik", dateLabel: "10–12 Ocak 2027", location: "Kağıthane", format: "classroom", program: "hipnosomatik", price: 12500 };
  const announcement = newsletter.trainingAnnouncementEmail({ training, token: "tok123" });
  assert.match(announcement.subject, /Kayıtlar açıldı: 22\. Grup Hipnosomatik/);
  assert.match(announcement.html, /abonelik\?cik=tok123/);
  assert.match(announcement.html, /\/kayit/);
  const manual = newsletter.manualAnnouncementEmail({ subject: "Duyuru", heading: "Başlık", body: "Birinci <paragraf>\n\nİkinci", token: "tok123" });
  assert.match(manual.html, /abonelik\?cik=tok123/);
  assert.doesNotMatch(manual.html, /<paragraf>/);
  const headers = newsletter.unsubscribeHeaders("tok123");
  assert.match(headers["List-Unsubscribe"], /api\/subscribe\/unsubscribe\?t=tok123/);
  assert.equal(headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
});
