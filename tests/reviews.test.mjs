import assert from "node:assert/strict";
import test from "node:test";

const { splitParticipantLine, shortName, surnameMatches, programOf, normalizeSerial, reviewInviteEmail } = await import("../app/reviews/shared.ts");

test("an email typed next to a participant is split off the name", () => {
  assert.deepEqual(splitParticipantLine("Ayşe Kaya, ayse@ornek.com"), { name: "Ayşe Kaya", email: "ayse@ornek.com" });
  assert.deepEqual(splitParticipantLine("Banu Acar · Sertifika No: IS-11-025 <Banu@Ornek.com>"), { name: "Banu Acar · Sertifika No: IS-11-025", email: "banu@ornek.com" });
  assert.deepEqual(splitParticipantLine("Hasan Demir"), { name: "Hasan Demir", email: null });
});

test("names are shortened to the surname initial", () => {
  assert.equal(shortName("Ayşe Gül Kaya"), "Ayşe Gül K.");
  assert.equal(shortName("Şengül İnce"), "Şengül İ.");
});

test("surname check tolerates case and Turkish letters", () => {
  assert.ok(surnameMatches("ayse KARAÇADIR", "Eda Karaçadır"));
  assert.ok(surnameMatches("Eda karacadir", "Eda Karaçadır"));
  assert.ok(!surnameMatches("Eda Yılmaz", "Eda Karaçadır"));
});

test("records are mapped to their programme", () => {
  assert.equal(programOf("21. Grup Hipnosomatik Eğitimi · 25–26 Temmuz 2026"), "hipnosomatik");
  assert.equal(programOf("Biosomatik Eğitimi · 10–20 Nisan 2025"), "biosomatik");
  assert.equal(programOf("Hipnoz Uygulayıcı Sertifika Programı 2026"), "uygulayici");
});

test("serial numbers compare without dashes or case", () => {
  assert.equal(normalizeSerial("hs-on 1910"), normalizeSerial("HS-ON-1910"));
});

test("the invite email is personal, links to the form and escapes names", () => {
  const { subject, html, text } = reviewInviteEmail({ name: "Ayşe <b>Kaya</b>", training: "Hipnosomatik Eğitimi", url: "https://eenstitu.com/mezunlar/yorum?davet=abc", origin: "https://eenstitu.com" });
  assert.match(subject, /^Ayşe, eğitim deneyiminizi/);
  assert.match(html, /href="https:\/\/eenstitu\.com\/mezunlar\/yorum\?davet=abc"/);
  assert.match(html, /email-logo\.png/);
  assert.doesNotMatch(html, /<b>Kaya<\/b>/);
  assert.match(text, /davet=abc/);
});

test("automatic invitations wait until three days after the training ends", async () => {
  const { inviteCutoff, inviteDate, trainingFinished, istanbulDate } = await import("../app/reviews/shared.ts");
  const now = Date.parse("2026-12-10T08:00:00Z"); // 11:00 in Istanbul
  assert.equal(istanbulDate(now), "2026-12-10");
  assert.equal(inviteDate("2026-12-07"), "2026-12-10");
  // A training that ended on 7 December is due on the 10th; one ending on the 8th is not yet.
  assert.ok("2026-12-07" <= inviteCutoff(now));
  assert.ok(!("2026-12-08" <= inviteCutoff(now)));
  assert.equal(trainingFinished("2026-12-10", now), false, "last training day is not finished yet");
  assert.equal(trainingFinished("2026-12-09", now), true);
  assert.equal(trainingFinished(null, now), true, "records without dates allow manual invites");
  // Istanbul is UTC+3: 22:30 UTC on the 9th is already the 10th there.
  assert.equal(istanbulDate(Date.parse("2026-12-09T22:30:00Z")), "2026-12-10");
});

test("the reminder email says it is a reminder and promises no further emails", async () => {
  const { reviewInviteEmail } = await import("../app/reviews/shared.ts");
  const first = reviewInviteEmail({ name: "Ayşe Kaya", training: "Hipnosomatik Eğitimi", url: "https://eenstitu.com/mezunlar/yorum?davet=x", origin: "https://eenstitu.com" });
  const reminder = reviewInviteEmail({ name: "Ayşe Kaya", training: "Hipnosomatik Eğitimi", url: "https://eenstitu.com/mezunlar/yorum?davet=x", origin: "https://eenstitu.com", reminder: true });
  assert.doesNotMatch(first.subject, /Hatırlatma/);
  assert.match(reminder.subject, /^Hatırlatma: Ayşe/);
  assert.match(reminder.html, /başka e-posta göndermeyeceğiz/);
  assert.match(reminder.text, /hatırlatma/);
});
