import assert from "node:assert/strict";
import test from "node:test";

const { default: worker } = await import("../dist/server/index.js");
const { NEWSLETTER_ENABLED } = await import("../app/newsletter/shared.ts");
const env = {
  ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
  DB: {
    prepare(sql) {
      assert.match(sql, /^(CREATE (TABLE|INDEX) IF NOT EXISTS |ALTER TABLE graduate_contacts ADD COLUMN |INSERT OR IGNORE INTO verification_records )/, "Unauthenticated requests must not query protected records");
      return { bind() { return { async run() { return {}; } }; } };
    },
    async batch() { return []; },
  },
};
const context = { waitUntil() {}, passThroughOnException() {} };
const request = (path, hostname = "eenstitu.com") => worker.fetch(
  new Request(`https://${hostname}${path}`, { headers: { accept: "text/html" } }), env, context,
);

test("renders the current institute homepage and faculty", async () => {
  const response = await request("/");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  const html = await response.text();
  assert.match(html, /Psikolojik Araştırmalar Enstitüsü/);
  assert.match(html, /Biosomatik/);
  assert.match(html, /Hipnosomatik/);
  assert.match(html, /images\/faculty\/ahmet-demir\.jpg/);
  assert.doesNotMatch(html, /Your site is taking shape|codex-preview/);
});

test("redirects www to the canonical domain while retaining the URL", async () => {
  const response = await request("/programlar?lang=en", "www.eenstitu.com");
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"), "https://eenstitu.com/programlar?lang=en");
});

test("protects administrator records and rejects form GET requests", async () => {
  const response = await request("/api/admin/records");
  assert.equal(response.status, 401);
  const contact = await worker.fetch(new Request("https://eenstitu.com/api/admin/graduate-contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: "x", name: "y", email: "z@ornek.com" }) }), env, context);
  assert.equal(contact.status, 401);
  assert.match(response.headers.get("x-robots-tag"), /noindex/);
  const form = await request("/api/contact");
  assert.equal(form.status, 405);
  assert.equal(form.headers.get("allow"), "POST");
});

test("first password setup, login, session and reset token reuse", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const testEnv = { ...env, SESSION_SECRET: "test-only-not-a-production-secret", DB: {
    prepare(sql) { let values=[]; return { bind(...args) { values=args; return this; }, async run() { return db.prepare(sql).run(...values); }, async first() { return db.prepare(sql).get(...values) ?? null; }, async all() { return { results: db.prepare(sql).all(...values) }; }, sql() { return [sql,values]; } }; },
    async batch(statements) { return statements.map(s => { const [sql,args]=s.sql(); return db.prepare(sql).run(...args); }); },
  } };
  const call = (path, body, cookie) => worker.fetch(new Request(`https://eenstitu.com${path}`, { method: body ? "POST" : "GET", headers: { "Content-Type":"application/json", Origin:"https://eenstitu.com", ...(cookie ? {Cookie:cookie} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}) }),testEnv,context);
  await call("/api/admin/session");
  const token="isolated-test-reset-token";
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))).toString("base64url");
  db.prepare("INSERT INTO password_reset_tokens VALUES (?,?,?,NULL)").run(hash,"info@eenstitu.com",Date.now()+60000);
  const proof="A".repeat(43);
  assert.equal((await call("/api/admin/reset-password",{token,passwordProof:proof})).status,200);
  assert.equal(db.prepare("SELECT count(*) AS n FROM admin_credentials").get().n,1);
  const login=await call("/api/admin/login",{email:"info@eenstitu.com",passwordProof:proof});
  assert.equal(login.status,200);
  const cookie=login.headers.get("set-cookie");
  assert.match(cookie,/HttpOnly; Secure; SameSite=Strict/);
  assert.equal((await (await call("/api/admin/session",null,cookie)).json()).email,"info@eenstitu.com");
  assert.equal((await call("/api/admin/records",null,cookie)).status,200);
  assert.equal((await call("/api/admin/records",null,cookie.replace("eenstitu_admin=","eenstitu_admin=forged"))).status,401);
  assert.equal((await call("/api/admin/reset-password",{token,passwordProof:proof})).status,400);
  db.close();
});

test("invalid forms and cross-origin requests never send mail", async () => {
  const original=globalThis.fetch; let sent=0;
  globalThis.fetch=async()=>{sent++;throw new Error("Mail must not be sent");};
  try {
    const call=(body,origin="https://eenstitu.com")=>worker.fetch(new Request("https://eenstitu.com/api/contact",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json"},body}),{...env,RESEND_API_KEY:"test-only"},context);
    for (const body of ["null","[]","{}","invalid json"]) assert.equal((await call(body)).status,400);
    assert.equal((await call("{}","https://other.example")).status,403);
    assert.equal(sent,0);
  } finally {globalThis.fetch=original;}
});

test("redirects HTTP to HTTPS before serving content", async () => {
 const response=await worker.fetch(new Request("http://eenstitu.com/iletisim?program=biosomatik"),env,context);
 assert.equal(response.status,301);
 assert.equal(response.headers.get("location"),"https://eenstitu.com/iletisim?program=biosomatik");
});

test("form emails use info sender, correct reply addresses and escaped content", async () => {
 const original=globalThis.fetch; const sent=[];
 globalThis.fetch=async(url,options)=>{ assert.equal(url,"https://api.resend.com/emails");sent.push(JSON.parse(options.body));return Response.json({id:"test-mail"});};
 try {
  const response=await worker.fetch(new Request("https://eenstitu.com/api/contact",{method:"POST",headers:{Origin:"https://eenstitu.com","Content-Type":"application/json","CF-Connecting-IP":"192.0.2.123"},body:JSON.stringify({name:"<script>test</script>",email:"applicant@example.com",message:"<img src=x>",language:"en"})}),{...env,RESEND_API_KEY:"test-only"},context);
  assert.equal(response.status,200);assert.equal(sent.length,2);
  assert.ok(sent.every(mail=>mail.from==="Eğitim Enstitüsü <info@eenstitu.com>"));
  assert.equal(sent[0].reply_to,"applicant@example.com");assert.equal(sent[1].reply_to,"info@eenstitu.com");
  assert.doesNotMatch(sent[0].html,/<script>|<img/);assert.match(sent[0].html,/&lt;script&gt;/);
 } finally {globalThis.fetch=original;}
});

test("training date range: saved with the record, formatted for certificates", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const testEnv = { ...env, SESSION_SECRET: "test-only-not-a-production-secret", DB: {
    prepare(sql) { let values=[]; return { bind(...args) { values=args; return this; }, async run() { return db.prepare(sql).run(...values); }, async first() { return db.prepare(sql).get(...values) ?? null; }, async all() { return { results: db.prepare(sql).all(...values) }; }, sql() { return [sql,values]; } }; },
    async batch(statements) { return statements.map(s => { const [sql,args]=s.sql(); return db.prepare(sql).run(...args); }); },
  } };
  const send = (path, init = {}) => worker.fetch(new Request(`https://eenstitu.com${path}`, { ...init, headers: { Origin: "https://eenstitu.com", ...(init.headers || {}) } }), testEnv, context);
  const json = (body, cookie) => ({ method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  await send("/api/admin/session");
  const token = "range-test-token";
  db.prepare("INSERT INTO password_reset_tokens VALUES (?,?,?,NULL)").run(Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))).toString("base64url"), "info@eenstitu.com", Date.now() + 60000);
  const proof = "D".repeat(43);
  await send("/api/admin/reset-password", json({ token, passwordProof: proof }));
  const cookie = (await send("/api/admin/login", json({ email: "info@eenstitu.com", passwordProof: proof }))).headers.get("set-cookie").split(";")[0];

  const save = (trainingStart, trainingEnd) => send("/api/admin/records", json({ record: { slug: "tarih-testi", title: "Tarih testi", graduates: ["Ali Veli"], trainingStart, trainingEnd } }, cookie));
  const range = async () => (await (await send("/api/verification?slug=tarih-testi")).json()).record.training_range;

  assert.equal((await save("2026-05-15", "2026-05-22")).status, 200);
  assert.deepEqual(await range(), { tr: "15-22 Mayıs 2026", en: "15–22 May 2026" });
  const records = await (await send("/api/admin/records", { headers: { Cookie: cookie } })).json();
  const saved = records.records.find(r => r.slug === "tarih-testi");
  assert.equal(saved.training_start, "2026-05-15"); assert.equal(saved.training_end, "2026-05-22");
  assert.deepEqual(saved.training_range, { tr: "15-22 Mayıs 2026", en: "15–22 May 2026" });

  await save("2026-04-28", "2026-05-03");
  assert.deepEqual(await range(), { tr: "28 Nisan - 3 Mayıs 2026", en: "28 April – 3 May 2026" });
  await save("2025-12-29", "2026-01-02");
  assert.deepEqual(await range(), { tr: "29 Aralık 2025 - 2 Ocak 2026", en: "29 December 2025 – 2 January 2026" });
  await save("2026-07-12", "2026-07-12");
  assert.deepEqual(await range(), { tr: "12 Temmuz 2026", en: "12 July 2026" });
  await save("2026-07-26", "2026-07-25");
  assert.deepEqual(await range(), { tr: "25-26 Temmuz 2026", en: "25–26 July 2026" }, "reversed input is swapped");
  assert.equal((await save("2026-02-30", "2026-03-01")).status, 400, "invalid dates are rejected");
  assert.deepEqual(await range(), { tr: "25-26 Temmuz 2026", en: "25–26 July 2026" });
  await save("", "");
  assert.equal(await range(), null, "clearing removes the range");
  db.close();
});

async function adminTestEnv(ip) {
  const { DatabaseSync } = await import("node:sqlite");
  const { readFile } = await import("node:fs/promises");
  const db = new DatabaseSync(":memory:");
  const testEnv = { ...env, SESSION_SECRET: "test-only-not-a-production-secret",
    ASSETS: { fetch: async (req) => { try { return new Response(await readFile(new URL(`../dist/client${new URL(req.url).pathname}`, import.meta.url))); } catch { return new Response("Not found", { status: 404 }); } } },
    DB: {
      prepare(sql) { let values=[]; return { bind(...args) { values=args; return this; }, async run() { return db.prepare(sql).run(...values); }, async first() { return db.prepare(sql).get(...values) ?? null; }, async all() { return { results: db.prepare(sql).all(...values) }; }, sql() { return [sql,values]; } }; },
      async batch(statements) { return statements.map(s => { const [sql,args]=s.sql(); return db.prepare(sql).run(...args); }); },
    } };
  const send = (path, init = {}) => worker.fetch(new Request(`https://eenstitu.com${path}`, { ...init, headers: { Origin: "https://eenstitu.com", accept: "text/html", "CF-Connecting-IP": ip, ...(init.headers || {}) } }), testEnv, context);
  const json = (body, cookie) => ({ method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  await send("/api/admin/session");
  const token = `reset-${ip}`;
  db.prepare("INSERT INTO password_reset_tokens VALUES (?,?,?,NULL)").run(Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))).toString("base64url"), "info@eenstitu.com", Date.now() + 60000);
  const proof = "F".repeat(43);
  await send("/api/admin/reset-password", json({ token, passwordProof: proof }));
  const cookie = (await send("/api/admin/login", json({ email: "info@eenstitu.com", passwordProof: proof }))).headers.get("set-cookie").split(";")[0];
  return { db, send, json, cookie, asAdmin: { headers: { Cookie: cookie } } };
}

const pdfText = (value) => "FEFF" + [...value].map((c) => c.charCodeAt(0).toString(16).padStart(4, "0").toUpperCase()).join("");

test("certificate settings: validation, serials and name overrides", async () => {
  const { db, send, json, cookie, asAdmin } = await adminTestEnv("192.0.2.209");
  const slug = "hipnosomatik-00019";
  const settings = { tr: ["{tarih} tarihinde gerçekleştirilen", "  ", "ikinci   satır"], en: ["Line one", "Line two", "Line three", "Line four"], date: "", serialPrefix: "HS-ON-", nextSerial: 1919, serials: { "Zeynep Kabaklı": "HS-ON-1910", "Listede Yok": "X-1" }, names: { "Zeynep Kabaklı": "Zeynep  Kabaklı Yılmaz", "Listede Yok": "X" } };
  assert.equal((await send("/api/admin/certificate-settings", json({ slug, settings }))).status, 401);
  assert.equal((await send("/api/admin/certificate-settings", json({ slug: "olmayan-kayit", settings }, cookie))).status, 404);
  assert.equal((await send("/api/admin/certificate-settings", json({ slug, settings: { ...settings, tr: [] } }, cookie))).status, 400);
  const saved = (await (await send("/api/admin/certificate-settings", json({ slug, settings }, cookie))).json()).settings;
  assert.deepEqual(saved.tr, ["{tarih} tarihinde gerçekleştirilen", "ikinci satır"]);
  assert.equal(saved.en.length, 3, "at most three lines");
  assert.equal(saved.serials["Zeynep Kabaklı"], "HS-ON-1910", "manual number kept");
  assert.equal("Listede Yok" in saved.serials, false, "unknown participants are dropped");
  assert.equal(Object.keys(saved.serials).length, 18, "everyone else gets a number on save");
  assert.equal(saved.serials["Alev İlhan Göçmezoğlu"], "HS-ON-1919", "continuing from the next number");
  assert.deepEqual(saved.names, { "Zeynep Kabaklı": "Zeynep Kabaklı Yılmaz" });
  assert.equal("enabled" in saved, false);

  const record = (await (await send("/api/admin/records", asAdmin)).json()).records.find(r => r.slug === slug);
  assert.equal(record.certificate_settings.serials["Zeynep Kabaklı"], "HS-ON-1910");
  assert.equal(Object.keys(record.certificate_links).length, 18, "every participant has a permanent link");

  const visitor = (await (await send(`/api/verification?slug=${slug}`)).json()).record;
  assert.deepEqual(visitor.certificates, {}, "visitors never receive certificate links");
  assert.equal(JSON.parse(visitor.graduates_json).length, 18, "visitors still see the participant list");
  const admin = (await (await send(`/api/verification?slug=${slug}`, asAdmin)).json()).record;
  assert.equal(admin.certificates["Zeynep Kabaklı"].url, `/sertifika/${record.certificate_links["Zeynep Kabaklı"]}`);
  db.close();
});

test("serial numbers: automatic, group number + list position, never change", async () => {
  const { db, send, json, cookie, asAdmin } = await adminTestEnv("192.0.2.211");
  const records = async () => (await (await send("/api/admin/records", asAdmin)).json()).records;
  const serialsOf = async (slug) => (await records()).find(r => r.slug === slug).certificate_settings.serials;

  const group19 = await serialsOf("hipnosomatik-00019");
  assert.equal(group19["Alev İlhan Göçmezoğlu"], "HS-ON-1901", "first participant of group 19");
  assert.equal(group19["Zeynep Kabaklı"], "HS-ON-1910", "matches the issued certificate (10th in the list)");
  assert.equal(Object.keys(group19).length, 18);
  assert.equal((await records()).find(r => r.slug === "hipnosomatik-00019").certificate_settings.nextSerial, 1919);
  assert.deepEqual(await serialsOf("biosomatik11"), {}, "numbers written in the list are used as they are");
  assert.equal((await serialsOf("21-grup-hipnosomatik"))["Alev İlhan"], "HS-ON-2101");

  // Reordering, adding and removing participants never changes a number that was given.
  const list19 = JSON.parse((await records()).find(r => r.slug === "hipnosomatik-00019").graduates_json);
  const save19 = (graduates) => send("/api/admin/records", json({ record: { slug: "hipnosomatik-00019", title: "Hipnosomatik Teorik Eğitimi · 15–22 Mayıs 2026", graduates, trainingStart: "2026-05-15", trainingEnd: "2026-05-22" } }, cookie));
  await save19(["Yeni Katılımcı", ...list19.filter(name => name !== "Zeynep Kabaklı").reverse()]);
  let after = await serialsOf("hipnosomatik-00019");
  assert.equal(after["Yeni Katılımcı"], "HS-ON-1919", "new participants continue the count");
  assert.equal(after["Alev İlhan Göçmezoğlu"], "HS-ON-1901");
  await save19([...list19, "Yeni Katılımcı"]);
  after = await serialsOf("hipnosomatik-00019");
  assert.equal(after["Zeynep Kabaklı"], "HS-ON-1910", "re-added participant gets the same number back");
  assert.equal(after["Yeni Katılımcı"], "HS-ON-1919");

  // A cleared number is replaced by the next one; a manual number is kept.
  const current = (await records()).find(r => r.slug === "hipnosomatik-00019").certificate_settings;
  const serials = { ...current.serials, "Berna Kartal": "ÖZEL-7" }; delete serials["Ayşe Özdemir"];
  const saved = (await (await send("/api/admin/certificate-settings", json({ slug: "hipnosomatik-00019", settings: { ...current, serials } }, cookie))).json()).settings;
  assert.equal(saved.serials["Berna Kartal"], "ÖZEL-7");
  assert.equal(saved.serials["Ayşe Özdemir"], "HS-ON-1920");

  // New record: group number from the title.
  await send("/api/admin/records", json({ record: { slug: "yeni-grup", title: "Hipnosomatik 24. Grup", graduates: ["Ali Veli", "Ayşe Fatma"] } }, cookie));
  assert.deepEqual(await serialsOf("yeni-grup"), { "Ali Veli": "HS-ON-2401", "Ayşe Fatma": "HS-ON-2402" });
  db.close();
});

test("certificate PDF: QR link opens the PDF, stays the same and follows edits", async () => {
  const { db, send, json, cookie, asAdmin } = await adminTestEnv("192.0.2.210");
  const links = async () => (await (await send("/api/admin/records", asAdmin)).json()).records.find(r => r.slug === "link-testi").certificate_links;
  await send("/api/admin/records", json({ record: { slug: "link-testi", title: "Link testi", graduates: ["Ayşe Yılmaz", "Mehmet Öz"], trainingStart: "2026-05-15", trainingEnd: "2026-05-22" } }, cookie));
  const first = await links();
  for (const value of Object.values(first)) assert.match(value, /^[A-Za-z0-9_-]{16}$/);
  assert.notEqual(first["Ayşe Yılmaz"], first["Mehmet Öz"], "every certificate has its own link");
  assert.deepEqual(await links(), first, "links do not change between requests");
  const ayse = first["Ayşe Yılmaz"];
  const url = `https://eenstitu.com/sertifika/${ayse}`;

  const response = await send(`/sertifika/${ayse}`);
  assert.equal(response.status, 200, "works without settings, using the default text");
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.match(response.headers.get("content-disposition"), /^inline; filename="Ayse Yilmaz - Sertifika\.pdf"/);
  assert.match(response.headers.get("x-robots-tag"), /noindex/);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const pdf = Buffer.from(await response.arrayBuffer());
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.match(pdf.subarray(-6).toString(), /%%EOF\n$/);
  const tail = pdf.subarray(-20000).toString("latin1");
  assert.match(tail, /\/Prev \d+/, "incremental update on top of the base PDF");
  assert.ok(tail.includes(pdfText(url)), "the QR code / metadata carry the certificate's own link");
  assert.ok(tail.includes(pdfText("Ayşe Yılmaz - Sertifika")));
  assert.equal(Number(response.headers.get("content-length")), pdf.length);
  assert.match((await send(`/sertifika/${ayse}?indir=1`)).headers.get("content-disposition"), /^attachment;/);
  assert.equal((await send(`/sertifika/${ayse}`, { method: "HEAD" })).status, 200);

  await send("/api/admin/certificate-settings", json({ slug: "link-testi", settings: { tr: ["{tarih} tarihinde"], en: ["between {date}"], date: "", serialPrefix: "HS-", nextSerial: 3, serials: { "Ayşe Yılmaz": "HS-1" }, names: { "Ayşe Yılmaz": "Ayşe Yılmaz Kaya" } } }, cookie));
  const edited = Buffer.from(await (await send(`/sertifika/${ayse}`)).arrayBuffer()).subarray(-20000).toString("latin1");
  assert.ok(edited.includes(pdfText("Ayşe Yılmaz Kaya - Sertifika")), "name fix changes the certificate");
  assert.ok(edited.includes(pdfText(url)), "…but not its link");
  assert.equal((await links())["Ayşe Yılmaz"], ayse);

  await send("/api/admin/records", json({ record: { slug: "link-testi", title: "Link testi", graduates: ["Mehmet Öz"] } }, cookie));
  assert.equal((await send(`/sertifika/${ayse}`)).status, 404, "a removed participant's link stops working");
  await send("/api/admin/records", json({ record: { slug: "link-testi", title: "Link testi", graduates: ["Mehmet Öz", "Ayşe Yılmaz"] } }, cookie));
  assert.equal((await links())["Ayşe Yılmaz"], ayse, "re-adding the participant restores the same link");
  assert.equal((await send(`/sertifika/${ayse}`)).status, 200);

  assert.equal((await send("/sertifika/AAAAAAAAAAAAAAAA")).status, 404);
  assert.equal((await send(`/sertifika/${ayse}`, { method: "POST" })).status, 405);
  db.close();
});

test("daily job: invites three days after the training, one reminder a week later, nothing for reviewers", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const sent = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.resend.com/")) { const body = JSON.parse(init.body); sent.push({ to: body.to[0], subject: body.subject }); return new Response("{}", { status: 200 }); }
    return originalFetch(url, init);
  };
  const testEnv = { ...env, RESEND_API_KEY: "test-only", DB: {
    prepare(sql) { let values=[]; return { bind(...args) { values=args; return this; }, async run() { return db.prepare(sql).run(...values); }, async first() { return db.prepare(sql).get(...values) ?? null; }, async all() { return { results: db.prepare(sql).all(...values) }; }, sql() { return [sql,values]; } }; },
    async batch(statements) { return statements.map(s => { const [sql,args]=s.sql(); return db.prepare(sql).run(...args); }); },
  } };
  const DAY = 86400000;
  const now = Date.now();
  const day = (offset) => new Date(now + 3 * 3600000 + offset * DAY).toISOString().slice(0, 10);
  try {
    await worker.fetch(new Request("https://eenstitu.com/api/admin/session"), testEnv, context);
    const record = (slug, end, people) => {
      db.prepare("INSERT INTO verification_records (slug,title,graduates_json,created_at,updated_at) VALUES (?,?,?,?,?)").run(slug, "Hipnosomatik Eğitimi", JSON.stringify(people.map((p) => p[0])), now, now);
      if (end) db.prepare("INSERT INTO training_dates VALUES (?,?,?,?)").run(slug, end, end, now);
      people.forEach(([name, email, invitedAt, key]) => db.prepare("INSERT INTO graduate_contacts (slug,name_key,email,review_token,invited_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run(slug, key, email, `t-${key}`, invitedAt, now, now));
    };
    record("ended-4-days-ago", day(-4), [["Ayşe Kaya", "ayse@ornek.com", null, "ayse-kaya"]]);
    record("ended-2-days-ago", day(-2), [["Banu Acar", "banu@ornek.com", null, "banu-acar"]]);
    record("no-dates", null, [["Cem Er", "cem@ornek.com", null, "cem-er"]]);
    record("invited-long-ago", day(-30), [["Deniz Su", "deniz@ornek.com", now - 8 * DAY, "deniz-su"], ["Ece Ak", "ece@ornek.com", now - 8 * DAY, "ece-ak"], ["Fatih Ok", "fatih@ornek.com", now - 3 * DAY, "fatih-ok"]]);
    db.prepare("INSERT INTO graduate_reviews (slug,name_key,full_name,program,training,body,consent_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)").run("invited-long-ago", "ece-ak", "Ece Ak", "hipnosomatik", "Hipnosomatik Eğitimi", "x".repeat(50), now, now, now);

    let job;
    await worker.scheduled({}, testEnv, { waitUntil(promise) { job = promise; } });
    await job;
    assert.deepEqual(sent.map((m) => m.to).sort(), ["ayse@ornek.com", "deniz@ornek.com"]);
    assert.match(sent.find((m) => m.to === "deniz@ornek.com").subject, /^Hatırlatma/);
    assert.doesNotMatch(sent.find((m) => m.to === "ayse@ornek.com").subject, /Hatırlatma/);

    // Running again the same day sends nothing new: one invitation and one reminder per person.
    sent.length = 0;
    await worker.scheduled({}, testEnv, { waitUntil(promise) { job = promise; } });
    await job;
    assert.deepEqual(sent, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("registration: current training, form, duplicate, capacity, payment and certificate export", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const sent = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.resend.com/")) { const body = JSON.parse(init.body); sent.push({ to: body.to[0], subject: body.subject, html: body.html }); return new Response("{}", { status: 200 }); }
    return originalFetch(url, init);
  };
  const secret = "test-only-not-a-production-secret";
  const testEnv = { ...env, RESEND_API_KEY: "test-only", SESSION_SECRET: secret, DB: {
    prepare(sql) { let values=[]; return { bind(...args) { values=args; return this; }, async run() { return db.prepare(sql).run(...values); }, async first() { return db.prepare(sql).get(...values) ?? null; }, async all() { return { results: db.prepare(sql).all(...values) }; }, sql() { return [sql,values]; } }; },
    async batch(statements) { return statements.map(s => { const [sql,args]=s.sql(); return db.prepare(sql).run(...args); }); },
  } };
  const sessionId = "registration-test-session";
  const signature = Buffer.from(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), new TextEncoder().encode(sessionId))).toString("base64url");
  const cookie = `eenstitu_admin=${sessionId}.${signature}`;
  const call = async (path, body, admin = false) => {
    const response = await worker.fetch(new Request(`https://eenstitu.com${path}`, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Origin: "https://eenstitu.com", "CF-Connecting-IP": `10.0.0.${Math.floor(Math.random() * 250)}`, ...(admin ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), testEnv, context);
    return { status: response.status, data: await response.json() };
  };
  try {
    assert.deepEqual((await call("/api/training/current")).data, { ok: true, training: null });
    db.prepare("INSERT INTO admin_sessions VALUES (?,?,?)").run(sessionId, "info@eenstitu.com", Date.now() + 60000);
    assert.equal((await call("/api/admin/trainings", { action: "save", program: "hipnosomatik", startDate: "2027-01-10", endDate: "2027-01-12", price: 12500 })).status, 401, "only admins can create trainings");
    assert.equal((await call("/api/admin/trainings", { action: "save", program: "hipnosomatik", startDate: "2027-01-10", endDate: "2027-01-12", price: 12500 }, true)).status, 200);
    const created = (await call("/api/admin/trainings", null, true)).data.trainings;
    // The first call above had no cookie and was rejected; only one training exists.
    assert.equal(created.length, 1);
    assert.equal(created[0].active, 1, "the first training becomes the current one automatically");
    await call("/api/admin/trainings", { action: "save", id: created[0].id, program: "hipnosomatik", title: "22. Grup Hipnosomatik", startDate: "2027-01-10", endDate: "2027-01-12", price: 12500, capacity: 2, location: "Kağıthane" }, true);
    await call("/api/admin/trainings", { action: "bank", bankName: "Örnek Bank", accountName: "Eğitim Enstitüsü Ltd. Şti.", iban: "TR33 0006 1005 1978 6457 8413 26" }, true);

    const current = (await call("/api/training/current")).data.training;
    assert.equal(current.title, "22. Grup Hipnosomatik");
    assert.equal(current.dateLabel, "10–12 Ocak 2027");
    assert.equal(current.open, true);

    const form = { training: current.slug, fullName: "Ayşe Kaya", email: "ayse@ornek.com", phone: "0532 111 22 33", birthYear: 1990, termsAccepted: true, privacyRead: true, declaration: true, mediaConsent: true };
    const first = await call("/api/registrations", form);
    assert.equal(first.status, 200);
    assert.equal(first.data.reference, "HS-0001");
    assert.equal(first.data.payment.bank.iban, "TR330006100519786457841326");
    assert.ok(sent.some((m) => m.to === "ayse@ornek.com" && m.html.includes("HS-0001")), "registrant gets the transfer details");
    assert.ok(sent.some((m) => m.to === "info@eenstitu.com" && /Yeni kayıt/.test(m.subject)), "the institute is notified");

    const again = await call("/api/registrations", { ...form, fullName: "Ayşe Kaya Yılmaz" });
    assert.equal(again.data.duplicate, true, "the same email does not create a second registration");
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM registrations").get().n, 1);

    assert.equal((await call("/api/registrations", { ...form, termsAccepted: false, email: "x@ornek.com" })).status, 400);
    assert.equal((await call("/api/registrations", { ...form, training: "eski-egitim", email: "x@ornek.com" })).status, 409);
    assert.equal((await call("/api/registrations", { ...form, fullName: "Banu Acar", email: "banu@ornek.com" })).status, 200);
    const full = await call("/api/registrations", { ...form, fullName: "Cem Er", email: "cem@ornek.com" });
    assert.equal(full.status, 409, "capacity of two is enforced");
    assert.equal((await call("/api/training/current")).data.training.full, true);

    const list = (await call(`/api/admin/registrations?training=${created[0].id}`, null, true)).data.registrations;
    assert.equal(list.length, 2);
    const ayse = list.find((r) => r.email === "ayse@ornek.com");
    assert.equal(ayse.media_consent, 1);
    assert.match(ayse.terms_version, /^2026-12-v\d+$/);
    assert.equal((await call("/api/admin/registrations/export", { trainingId: created[0].id }, true)).status, 400, "nothing to export before payments");

    sent.length = 0;
    const paid = await call("/api/admin/registrations", { id: ayse.id, action: "paid" }, true);
    assert.equal(paid.data.emailSent, true);
    assert.ok(sent.some((m) => m.to === "ayse@ornek.com" && /kesinleşti/.test(m.subject)));

    const exported = await call("/api/admin/registrations/export", { trainingId: created[0].id }, true);
    assert.equal(exported.status, 200);
    assert.equal(exported.data.added, 1);
    const record = db.prepare("SELECT * FROM verification_records WHERE slug=?").get(exported.data.slug);
    assert.deepEqual(JSON.parse(record.graduates_json), ["Ayşe Kaya"]);
    assert.equal(db.prepare("SELECT end_date FROM training_dates WHERE slug=?").get(exported.data.slug).end_date, "2027-01-12");
    assert.equal(db.prepare("SELECT email FROM graduate_contacts WHERE slug=?").get(exported.data.slug).email, "ayse@ornek.com", "email is ready for the automatic review invitation");

    // Exporting again after another payment adds only the new person to the same record.
    const banu = list.find((r) => r.email === "banu@ornek.com");
    await call("/api/admin/registrations", { id: banu.id, action: "paid" }, true);
    const second = await call("/api/admin/registrations/export", { trainingId: created[0].id }, true);
    assert.equal(second.data.slug, exported.data.slug);
    assert.equal(second.data.added, 1);
    assert.equal(second.data.total, 2);

    assert.equal((await call("/api/admin/registrations", null)).status, 401, "registrations are private");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("newsletter: double opt-in, automatic announcement after an hour, topics, unsubscribe", { skip: !NEWSLETTER_ENABLED && "newsletter is switched off (NEWSLETTER_ENABLED)" }, async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const single = []; const batches = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url) === "https://api.resend.com/emails/batch") { batches.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); }
    if (String(url).startsWith("https://api.resend.com/")) { single.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); }
    return originalFetch(url, init);
  };
  const secret = "test-only-not-a-production-secret";
  const testEnv = { ...env, RESEND_API_KEY: "test-only", SESSION_SECRET: secret, DB: {
    prepare(sql) { let values=[]; return { bind(...args) { values=args; return this; }, async run() { return db.prepare(sql).run(...values); }, async first() { return db.prepare(sql).get(...values) ?? null; }, async all() { return { results: db.prepare(sql).all(...values) }; }, sql() { return [sql,values]; } }; },
    async batch(statements) { return statements.map(s => { const [sql,args]=s.sql(); return db.prepare(sql).run(...args); }); },
  } };
  const sessionId = "newsletter-test-session";
  const signature = Buffer.from(await crypto.subtle.sign("HMAC", await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]), new TextEncoder().encode(sessionId))).toString("base64url");
  let ip = 0;
  const call = async (path, body, admin = false) => {
    const response = await worker.fetch(new Request(`https://eenstitu.com${path}`, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", Origin: "https://eenstitu.com", "CF-Connecting-IP": `10.1.0.${ip++}`, ...(admin ? { Cookie: `eenstitu_admin=${sessionId}.${signature}` } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), testEnv, context);
    return { status: response.status, data: await response.json().catch(() => null) };
  };
  const queue = async () => { let job; await worker.scheduled({ cron: "*/15 * * * *" }, testEnv, { waitUntil(p) { job = p; } }); await job; };
  try {
    await call("/api/training/current");
    db.prepare("INSERT INTO admin_sessions VALUES (?,?,?)").run(sessionId, "info@eenstitu.com", Date.now() + 60000);

    // Subscribing needs consent and a confirmation click.
    assert.equal((await call("/api/subscribe", { email: "ayse@ornek.com", topics: ["hipnosomatik"] })).status, 400, "consent is required");
    assert.equal((await call("/api/subscribe", { email: "ayse@ornek.com", topics: ["hipnosomatik"], consent: true, source: "anasayfa" })).status, 200);
    assert.equal(db.prepare("SELECT status FROM subscribers WHERE email='ayse@ornek.com'").get().status, "pending");
    const confirmMail = single.find((m) => m.to[0] === "ayse@ornek.com");
    assert.match(confirmMail.subject, /onaylayın/);
    const token = confirmMail.html.match(/abonelik\?onay=([^"&]+)/)[1];
    assert.equal((await call("/api/subscribe/manage", { token, action: "confirm" })).data.subscriber.status, "active");
    await call("/api/subscribe", { email: "bio@ornek.com", topics: ["biosomatik"], consent: true });
    db.prepare("UPDATE subscribers SET status='active' WHERE email='bio@ornek.com'").run();
    await call("/api/subscribe", { email: "hepsi@ornek.com", consent: true });
    db.prepare("UPDATE subscribers SET status='active' WHERE email='hepsi@ornek.com'").run();
    await call("/api/subscribe", { email: "bekleyen@ornek.com", consent: true }); // never confirms

    // Adding the first training puts it on the agenda and schedules the announcement an hour later.
    const created = await call("/api/admin/trainings", { action: "save", program: "hipnosomatik", title: "22. Grup Hipnosomatik", startDate: "2099-01-10", endDate: "2099-01-12", price: 12500 }, true);
    assert.ok(created.data.announcement, "announcement scheduled");
    const campaign = db.prepare("SELECT * FROM campaigns").get();
    assert.equal(campaign.status, "scheduled");
    assert.ok(campaign.send_at - Date.now() > 55 * 60 * 1000, "waits about an hour");
    await queue();
    assert.equal(batches.length, 0, "nothing is sent before the hour has passed");

    // Re-activating the same training does not schedule a second announcement.
    await call("/api/admin/trainings", { action: "activate", id: created.data.id }, true);
    assert.equal(db.prepare("SELECT COUNT(*) AS n FROM campaigns").get().n, 1);

    db.prepare("UPDATE campaigns SET send_at=?").run(Date.now() - 1000);
    await queue();
    const recipients = batches.flat().map((m) => m.to[0]).sort();
    assert.deepEqual(recipients, ["ayse@ornek.com", "hepsi@ornek.com"], "only confirmed subscribers interested in Hipnosomatik (or everything)");
    assert.match(batches[0][0].subject, /Kayıtlar açıldı: 22\. Grup Hipnosomatik/);
    assert.ok(batches[0][0].headers["List-Unsubscribe"]);
    assert.equal(db.prepare("SELECT status, sent_count FROM campaigns").get().status, "sent");
    await queue();
    assert.equal(batches.length, 1, "each subscriber gets the announcement once");

    // One-click unsubscribe from the email header.
    const unsub = await worker.fetch(new Request(`https://eenstitu.com/api/subscribe/unsubscribe?t=${token}`, { method: "POST", body: "List-Unsubscribe=One-Click" }), testEnv, context);
    assert.equal(unsub.status, 200);
    assert.equal(db.prepare("SELECT status FROM subscribers WHERE email='ayse@ornek.com'").get().status, "unsubscribed");

    // A manual announcement to everyone skips the unsubscribed and unconfirmed addresses.
    assert.equal((await call("/api/admin/newsletter", { action: "send", subject: "Atölye programı", body: "Merhaba\n\nYeni atölyeler." }, true)).status, 200);
    await queue();
    assert.deepEqual(batches[1].map((m) => m.to[0]).sort(), ["bio@ornek.com", "hepsi@ornek.com"]);

    // A training taken off the agenda before the hour passes is not announced.
    const second = await call("/api/admin/trainings", { action: "save", program: "biosomatik", startDate: "2099-03-01", endDate: "2099-03-02", price: 9000 }, true);
    await call("/api/admin/trainings", { action: "activate", id: second.data.id }, true);
    await call("/api/admin/trainings", { action: "activate", id: 0 }, true);
    db.prepare("UPDATE campaigns SET send_at=? WHERE training_id=?").run(Date.now() - 1000, second.data.id);
    await queue();
    assert.equal(batches.length, 2);
    assert.equal(db.prepare("SELECT status FROM campaigns WHERE training_id=?").get(second.data.id).status, "cancelled");

    // Ticking the announcements box on the registration form subscribes directly.
    await call("/api/admin/trainings", { action: "activate", id: created.data.id }, true);
    const current = (await call("/api/training/current")).data.training;
    await call("/api/registrations", { training: current.slug, fullName: "Kayıt Olan", email: "kayit@ornek.com", phone: "05321112233", birthYear: 1990, termsAccepted: true, privacyRead: true, declaration: true, marketingConsent: true });
    const fromRegistration = db.prepare("SELECT status, source, topics FROM subscribers WHERE email='kayit@ornek.com'").get();
    assert.equal(fromRegistration.status, "active");
    assert.equal(fromRegistration.source, "kayit");
    assert.equal((await call("/api/admin/newsletter", null)).status, 401, "subscriber list is private");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("daily clean-up removes old unconfirmed subscriptions and unpaid registrations only", async () => {
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  const testEnv = { ...env, DB: {
    prepare(sql) { let values=[]; return { bind(...args) { values=args; return this; }, async run() { return db.prepare(sql).run(...values); }, async first() { return db.prepare(sql).get(...values) ?? null; }, async all() { return { results: db.prepare(sql).all(...values) }; }, sql() { return [sql,values]; } }; },
    async batch(statements) { return statements.map(s => { const [sql,args]=s.sql(); return db.prepare(sql).run(...args); }); },
  } };
  await worker.fetch(new Request("https://eenstitu.com/api/training/current"), testEnv, context);
  const DAY = 86400000; const now = Date.now();
  const sub = (email, status, updated, unsub = null) => db.prepare("INSERT INTO subscribers (email,status,token,consent_at,unsubscribed_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?)").run(email, status, `t-${email}`, updated, unsub, updated, updated);
  sub("eski-bekleyen@x.com", "pending", now - 31 * DAY);
  sub("yeni-bekleyen@x.com", "pending", now - 2 * DAY);
  sub("aktif@x.com", "active", now - 900 * DAY);
  sub("eski-ayrilan@x.com", "unsubscribed", now - 1200 * DAY, now - 1100 * DAY);
  sub("yeni-ayrilan@x.com", "unsubscribed", now - 10 * DAY, now - 10 * DAY);
  const reg = (email, status, updated) => db.prepare("INSERT INTO registrations (training_id,full_name,email,phone,birth_year,terms_version,accepted_at,status,amount,created_at,updated_at) VALUES (1,'A B',?,'+90',1990,'v',?,?,0,?,?)").run(email, updated, status, updated, updated);
  reg("odenmemis-eski@x.com", "awaiting_payment", now - 400 * DAY);
  reg("iptal-eski@x.com", "cancelled", now - 400 * DAY);
  reg("odenmis-eski@x.com", "paid", now - 400 * DAY);
  reg("odenmemis-yeni@x.com", "awaiting_payment", now - 5 * DAY);
  let job;
  // A 15-minute run outside the morning slot does not clean up; the 07:00 UTC run does.
  await worker.scheduled({ cron: "*/15 * * * *", scheduledTime: Date.UTC(2026, 11, 3, 12, 30) }, testEnv, { waitUntil(p) { job = p; } });
  await job;
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM subscribers").get().n, 5);
  await worker.scheduled({ cron: "*/15 * * * *", scheduledTime: Date.UTC(2026, 11, 3, 7, 0) }, testEnv, { waitUntil(p) { job = p; } });
  await job;
  assert.deepEqual(db.prepare("SELECT email FROM subscribers ORDER BY email").all().map((r) => r.email), ["aktif@x.com", "yeni-ayrilan@x.com", "yeni-bekleyen@x.com"]);
  assert.deepEqual(db.prepare("SELECT email FROM registrations ORDER BY email").all().map((r) => r.email), ["odenmemis-yeni@x.com", "odenmis-eski@x.com"]);
});
