// Аккаунттарды Firebase эмуляторында толық тексеру (нағыз серверге тимейді):
//   bash tools/test_cloud.sh
// Тексеріледі: кірмеген адамды бұру, тіркелу, тегін тест → бұлттағы прогресс пен рейтинг,
// премиумның жабық екені, ережелер (рөл/премиумды өзіне қоя алмайды, мазмұнды оқи алмайды),
// мұғалім: мазмұн жүктеу, премиум беру; оқушы: премиум тест, қайта кіру, қате құпия сөз.
const { chromium, devices } = require(require("child_process").execSync("npm root -g").toString().trim() + "/playwright");
const fs = require("fs"), path = require("path");
const BASE = "http://localhost:8766/";
const PROJECT = "demo-geotanu", FS = "http://127.0.0.1:8088", AUTH = "http://127.0.0.1:9099";
const SHOTS = process.argv[2];
const REPO = path.resolve(__dirname, "..");
const fails = []; const ok = (c, m) => { console.log((c ? "  ✓ " : "  ✗ ") + m); if (!c) fails.push(m); };
const CONFIG = fs.readFileSync(path.join(REPO, "js/config.js"), "utf8") + `
window.GEO_CONFIG.firebase = { apiKey: "demo-key", authDomain: "${PROJECT}.firebaseapp.com", projectId: "${PROJECT}" };
window.GEO_CONFIG.emulator = { host: "127.0.0.1", auth: 9099, firestore: 8088, functions: 5001 };
window.GEO_CONFIG.contact = "https://wa.me/77000000000";
window.GEO_CONFIG.passwordReset = true;`;

const rest = async (method, url, body) => (await fetch(url, { method, headers: { Authorization: "Bearer owner", "Content-Type": "application/json" }, body: body && JSON.stringify(body) })).json();
const docUrl = p => `${FS}/v1/projects/${PROJECT}/databases/(default)/documents/${p}`;

async function newPage(b, mobile) {
  const ctx = await b.newContext(mobile ? { ...devices["iPhone 13"] } : { viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage(); p.setDefaultTimeout(15000);
  p.errs = []; p.on("pageerror", e => p.errs.push(e.message));
  p.on("console", m => { if (m.type() === "error" && !/permission|PERMISSION|status of 40[03]/.test(m.text())) p.errs.push(m.text()); });
  await p.route("**/js/config.js*", r => r.fulfill({ contentType: "application/javascript", body: CONFIG }));
  return p;
}
async function register(p, name, phone, pass) {
  await p.goto(BASE + "#/register"); await p.waitForSelector("[data-form=register]");
  await p.fill("[name=name]", name); await p.type("[name=phone]", phone);
  await p.fill("[name=password]", pass); await p.fill("[name=password2]", pass);
  await p.click("button[type=submit]"); await p.waitForSelector(".acc");
  // Тіркелгеннен кейінгі бағыттау аяқталсын (әйтпесе келесі goto-мен жарысады)
  await p.waitForFunction(() => !sessionStorage.getItem("geo_after_login") && /^#?\/?$/.test(location.hash)); await p.waitForTimeout(300);
}
async function login(p, phone, pass) {
  await p.goto(BASE + "#/login"); await p.waitForSelector("[data-form=login]");
  await p.type("[name=phone]", phone); await p.fill("[name=password]", pass); await p.click("button[type=submit]");
  await p.waitForFunction(() => !location.hash.startsWith("#/login") || document.getElementById("auth-err").textContent.length > 0).catch(() => {});
  await p.waitForTimeout(300);
}
async function answerAll(p, qs) {
  for (let i = 0; i < qs.length; i++) {
    if (i) await p.click(`.q-grid button >> nth=${i}`);
    const q = qs[i];
    if (q.type === "match") { for (let k = 0; k < q.items.length; k++) await p.click(`[data-act=pick-match][data-k="${k}"][data-j="${q.items[k].answer}"]`); }
    else for (const j of q.correct) await p.click(`.opt[data-j="${j}"]`);
  }
  p.once("dialog", d => d.accept());
  await p.click(".test-top [data-act=finish]"); await p.waitForSelector(".result-hero .big");
  return (await p.textContent(".result-hero .big")).trim();
}
const qsOf = (p, kind, id) => p.evaluate(([k, id]) => (k === "mock" ? window.GEO_MOCKS.find(x => x.id === id) : window.GEO_MINI.flatMap(t => t.tasks).find(x => x.id === id)).questions, [kind, id]);
// Беттің ішінен Firebase SDK арқылы тыйым салынған әрекетті жасап көру
const tryInPage = (p, fn) => p.evaluate(async fn => {
  const F = await import("https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js");
  const A = await import("https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js");
  const db = F.getFirestore(), uid = A.getAuth().currentUser.uid;
  try { await new Function("F", "db", "uid", "return (async () => {" + fn + "})()")(F, db, uid); return "allowed"; }
  catch (e) { return e.code || String(e); }
}, fn);

(async () => {
  const b = await chromium.launch();
  const S = { name: "Айгерім Тест", phone: "7011112233", pass: "Geo12345!" };
  const T = { name: "Мұғалім Тест", phone: "7019998877", pass: "Teach123!" };

  console.log("1. Кірмеген адам");
  const g = await newPage(b);
  await g.goto(BASE + "#/mocks"); await g.waitForSelector("[data-form=login]");
  ok(g.url().endsWith("#/login"), "#/mocks → #/login бұрылды");
  await g.goto(BASE + "#/"); await g.waitForSelector(".hero");
  ok(await g.$("a[href='#/register']") !== null, "басты бетте тіркелу батырмасы");
  ok(!/Цессия/.test(await g.content()), "сұрақтар кірмеген адамға көрсетілмейді");

  console.log("2. Оқушы тіркеледі, тегін тест");
  const s = await newPage(b, true);
  await register(s, S.name, S.phone, S.pass);
  ok(true, "тіркелді");
  const uid = await s.evaluate(() => window.GEO_CLOUD.user.uid);
  await s.goto(BASE + "#/test/mock/ailyq-1/0"); await s.waitForSelector(".q-card");
  const r1 = await answerAll(s, await qsOf(s, "mock", "ailyq-1"));
  ok(r1 === "50/50", `ailyq-1 тегін тест: ${r1}`);
  await s.waitForTimeout(800);
  const udoc = await rest("GET", docUrl(`users/${uid}`));
  const nres = (((udoc.fields || {}).progress || {}).mapValue || {}).fields;
  ok(nres && nres.results.arrayValue.values.length === 1, "нәтиже Firestore-да сақталды");
  const month = new Date().toISOString().slice(0, 7);
  const rdoc = await rest("GET", docUrl(`rating/${month}/users/${uid}`));
  ok(rdoc.fields && rdoc.fields.score.integerValue === "50", `рейтинг: ${rdoc.fields && rdoc.fields.score.integerValue}`);
  ok(udoc.fields.phone.stringValue === "77011112233", "телефон 7… форматында сақталды");

  console.log("3. Премиум жабық, ережелер");
  await s.goto(BASE + "#/test/topic/g7-1-2"); await s.waitForSelector(".locked");
  ok(true, "7 сынып премиум тақырыбы жабық");
  await s.goto(BASE + "#/start/ailyq-2"); await s.waitForSelector(".locked");
  ok(true, "ailyq-2 — премиум карточкасы");
  if (SHOTS) await s.screenshot({ path: SHOTS + "/locked.png" });
  await s.goto(BASE + "#/slides/g7-s02"); await s.waitForSelector(".card.locked");
  ok(!(await s.$(".slide img")), "премиум слайд жабық (премиумсыз)");
  ok(await tryInPage(s, `await F.getDoc(F.doc(db, "content", "slides-g7-s02-1"));`) === "permission-denied", "слайд бөлігін тікелей оқи алмайды");
  await s.goto(BASE + "#/slides/g7-s01"); await s.waitForSelector(".slide img");
  ok(true, "1-презентация тегін ашылады");
  ok(await tryInPage(s, `await F.getDocs(F.collection(db, "content"));`) === "permission-denied", "мазмұнды оқи алмайды");
  ok(await tryInPage(s, `await F.updateDoc(F.doc(db, "users", uid), { role: "teacher" });`) === "permission-denied", "өзіне мұғалім рөлін қоя алмайды");
  ok(await tryInPage(s, `await F.updateDoc(F.doc(db, "users", uid), { premiumUntil: F.Timestamp.fromMillis(Date.now() + 9e9) });`) === "permission-denied", "өзіне премиум қоя алмайды");
  ok(await tryInPage(s, `await F.getDocs(F.collection(db, "users"));`) === "permission-denied", "басқалардың профилін оқи алмайды");
  ok(await tryInPage(s, `await F.setDoc(F.doc(db, "rating", "${month}", "users", "someone-else"), { name: "x", score: 1 });`) === "permission-denied", "басқаның рейтингін жаза алмайды");

  console.log("4. Мұғалім");
  const t = await newPage(b);
  await register(t, T.name, T.phone, T.pass);
  const tuid = await t.evaluate(() => window.GEO_CLOUD.user.uid);
  await rest("PATCH", docUrl(`users/${tuid}`) + "?updateMask.fieldPaths=role", { fields: { role: { stringValue: "teacher" } } });
  await t.reload(); await t.waitForSelector(".acc");
  await t.goto(BASE + "#/teacher/content"); await t.waitForSelector("#content-file");
  await t.setInputFiles("#content-file", path.join(REPO, "content/premium.json"));
  await t.click("[data-act=upload]"); await t.waitForFunction(() => /Дайын/.test(document.getElementById("upload-msg").textContent));
  ok(true, (await t.textContent("#upload-msg")).trim());
  await t.goto(BASE + "#/teacher"); await t.waitForSelector("#st-list .row");
  ok(/Айгерім/.test(await t.textContent("#st-list")), "оқушы тізімде");
  await t.click(`a[href='#/teacher/s/${uid}']`); await t.waitForSelector("[data-act=prem]");
  if (SHOTS) await t.screenshot({ path: SHOTS + "/teacher-student.png", fullPage: true });
  await t.click("[data-act=prem][data-days='30']"); await t.waitForSelector(".chip.prem");
  ok(true, "премиум 30 күнге берілді");
  await t.goto(BASE + "#/teacher/stats"); await t.waitForSelector(".tabs");
  if (SHOTS) await t.screenshot({ path: SHOTS + "/teacher-stats.png", fullPage: true });
  await t.goto(BASE + "#/teacher"); await t.waitForSelector("#st-list");
  if (SHOTS) await t.screenshot({ path: SHOTS + "/teacher.png", fullPage: true });

  console.log("5. Оқушы — премиум");
  await s.reload(); await s.waitForSelector(".acc");
  await s.goto(BASE + "#/test/mock/ailyq-2/0"); await s.waitForSelector(".q-card");
  const r2 = await answerAll(s, await qsOf(s, "mock", "ailyq-2"));
  ok(r2 === "50/50", `ailyq-2 премиум: ${r2}`);
  await s.goto(BASE + "#/test/mini/atm-3"); await s.waitForSelector(".q-card");
  const qs3 = await qsOf(s, "mini", "atm-3"); const r3 = await answerAll(s, qs3);
  ok(/^(\d+)\/\1$/.test(r3), `atm-3 премиум мини: ${r3}`);
  await s.goto(BASE + "#/test/topic/g7-5-5"); await s.waitForSelector(".q-card");
  const qs5 = await s.evaluate(() => window.GEO_TOPICS[0].sections[4].tests[4].questions); const r5 = await answerAll(s, qs5);
  ok(/^(\d+)\/\1$/.test(r5), `7 сынып, 5-бөлім, теңіз ағыстары (премиум тақырыптық): ${r5}`);
  for (const sid of ["g7-s02", "g7-s08"]) {
    const want = await s.evaluate(id => window.GEO_SLIDES.g7.find(x => x.id === id).pages, sid);
    await s.goto(BASE + `#/slides/${sid}`); await s.waitForSelector(".slide img", { timeout: 30000 });
    await s.$$eval(".slide img", xs => xs.forEach(i => { i.loading = "eager"; }));
    await s.waitForFunction(() => [...document.querySelectorAll(".slide img")].every(i => i.complete));
    const got = await s.$$eval(".slide img", xs => xs.filter(i => i.naturalWidth > 0).length);
    ok(got === want, `премиум слайд ${sid}: ${got}/${want} бет Firestore-дан`);
  }
  if (SHOTS) await s.screenshot({ path: SHOTS + "/slides-prem.png" });
  await s.goto(BASE + "#/rating"); await s.waitForSelector(".row.me");
  ok(/Айгерім/.test(await s.textContent(".row.me")), "рейтингте өзі белгіленген");
  if (SHOTS) await s.screenshot({ path: SHOTS + "/rating.png", fullPage: true });

  console.log("6. Шығу, қате құпия сөз, қайта кіру");
  await s.goto(BASE + "#/me"); await s.click("[data-act=logout]"); await s.waitForSelector(".hero");
  await login(s, S.phone, "wrong-pass"); await s.waitForFunction(() => document.getElementById("auth-err").textContent.length > 0);
  ok(/қате/.test(await s.textContent("#auth-err")), "қате құпия сөз хабары: " + (await s.textContent("#auth-err")));
  await login(s, S.phone, S.pass); await s.waitForSelector(".acc");
  await s.goto(BASE + "#/mocks"); await s.waitForSelector(".list");
  ok((await s.$$eval(".chip.ok", x => x.length)) >= 2, "қайта кіргенде нәтижелер сақталған");
  if (SHOTS) await s.screenshot({ path: SHOTS + "/mocks.png", fullPage: true });
  const dup = await newPage(b); await dup.goto(BASE + "#/register"); await dup.waitForSelector("[data-form=register]");
  await dup.fill("[name=name]", "Қайталау"); await dup.type("[name=phone]", S.phone); await dup.fill("[name=password]", "Abc12345"); await dup.fill("[name=password2]", "Abc12345");
  await dup.click("button[type=submit]"); await dup.waitForFunction(() => document.getElementById("auth-err").textContent.length > 0);
  ok(/тіркелген/.test(await dup.textContent("#auth-err")), "бір нөмірмен екі рет тіркелу мүмкін емес");

  console.log("7. Құпия сөзді қалпына келтіру");
  ok(await s.evaluate(async uid => { try { await window.GEO_CLOUD.resetPassword(uid); return "allowed"; } catch (e) { return e.code; } }, tuid) === "functions/permission-denied", "оқушы басқаның құпия сөзін өзгерте алмайды");
  await t.goto(BASE + `#/teacher/s/${uid}`); await t.waitForSelector("[data-act=reset-pw]");
  t.once("dialog", d => d.accept());
  await t.click("[data-act=reset-pw]"); await t.waitForSelector(".pw-box .pw");
  const temp = (await t.textContent(".pw-box .pw")).trim();
  ok(/^geo\d{6}$/.test(temp), "уақытша құпия сөз: " + temp);
  ok(/wa\.me\/77011112233\?text=/.test(await t.getAttribute(".pw-box a.btn", "href")), "WhatsApp сілтемесі оқушының нөміріне");
  if (SHOTS) await t.screenshot({ path: SHOTS + "/reset.png", fullPage: true });
  const s2 = await newPage(b, true);
  await login(s2, S.phone, S.pass); await s2.waitForFunction(() => document.getElementById("auth-err").textContent.length > 0);
  ok(true, "ескі құпия сөз енді жұмыс істемейді");
  await login(s2, S.phone, temp); await s2.waitForSelector(".acc");
  ok(true, "уақытша құпия сөзбен кірді");
  await s2.goto(BASE + "#/me"); await s2.waitForSelector("[data-form=passwd]");
  await s2.fill("[name=current]", temp); await s2.fill("[data-form=passwd] [name=password]", "NewPass99"); await s2.fill("[name=password2]", "NewPass99");
  await s2.click("[data-form=passwd] button[type=submit]"); await s2.waitForFunction(() => /өзгертілді/.test(document.getElementById("pw-ok").textContent));
  ok(true, "профильде өз құпия сөзін қойды");
  if (SHOTS) await s2.screenshot({ path: SHOTS + "/me.png", fullPage: true });
  await s2.click("[data-act=logout]"); await s2.waitForSelector(".hero");
  await login(s2, S.phone, "NewPass99"); await s2.waitForSelector(".acc");
  await s2.goto(BASE + "#/mocks"); await s2.waitForSelector(".list");
  ok((await s2.$$eval(".chip.ok", x => x.length)) >= 2, "жаңа құпия сөзбен кірді, нәтижелер сақталған");

  console.log("8. Бір аккаунт — бір құрылғы");
  // s2 (телефон) кірген; енді сол оқушы басқа құрылғыдан (s3) кіреді → s2 шығарылуы керек
  const s3 = await newPage(b);
  await login(s3, S.phone, "NewPass99"); await s3.waitForSelector(".acc");
  await s2.waitForSelector("[data-form=login]", { timeout: 15000 });
  ok(/басқа құрылғыдан/.test(await s2.textContent("#auth-err")), "ескі құрылғы шығарылды: " + (await s2.textContent("#auth-err")).slice(0, 60));
  if (SHOTS) await s2.screenshot({ path: SHOTS + "/kicked.png", fullPage: true });
  await s2.reload(); await s2.waitForSelector("[data-form=login]");
  ok(true, "қайта жүктегенде де ескі құрылғы кірмеген");
  await s3.goto(BASE + "#/mocks"); await s3.waitForSelector(".list");
  ok(await s3.$(".acc") !== null, "жаңа құрылғы жұмыс істеп тұр");
  // Мұғалім екі құрылғыда қатар
  const t2 = await newPage(b, true);
  await login(t2, T.phone, T.pass); await t2.waitForSelector(".acc");
  await t.goto(BASE + "#/teacher"); await t.waitForSelector("#st-list");
  await t2.goto(BASE + "#/teacher"); await t2.waitForSelector("#st-list");
  ok(true, "мұғалім компьютер мен телефоннан қатар кіре алады");
  if (SHOTS) await t2.screenshot({ path: SHOTS + "/teacher-phone.png" });
  ok(await tryInPage(s3, `await F.updateDoc(F.doc(db, "users", uid), { session: { id: "x", at: F.serverTimestamp(), role: "teacher" } });`) === "permission-denied", "сессия өрісіне артық дерек жазуға болмайды");

  console.log("9. Оқушыны өшіру");
  await t.goto(BASE + `#/teacher/s/${uid}`); await t.waitForSelector("[data-act=del-st]");
  if (SHOTS) await t.screenshot({ path: SHOTS + "/student-card.png", fullPage: true });
  t.once("dialog", d => d.accept());
  await t.click("[data-act=del-st]"); await t.waitForFunction(() => location.hash === "#/teacher");
  await t.waitForSelector("#st-list", { state: "attached" });
  ok(!/Айгерім/.test(await t.textContent("#st-list")), "оқушы тізімнен жойылды");
  await s3.waitForSelector("[data-form=login]", { timeout: 15000 });
  ok(/өшірілді/.test(await s3.textContent("#auth-err")), "онлайн отырған оқушы шығарылды: " + (await s3.textContent("#auth-err")).slice(0, 50));
  await login(s3, S.phone, "NewPass99"); await s3.waitForFunction(() => /өшірілген/.test(document.getElementById("auth-err").textContent)).catch(() => {});
  ok(/өшірілген/.test(await s3.textContent("#auth-err")), "кіруге тырысса — «аккаунтың өшірілген»: " + (await s3.textContent("#auth-err")).slice(0, 70));
  ok((await rest("GET", docUrl(`users/${uid}`))).error !== undefined, "профилі базадан өшті");
  await register(s3, "Айгерім Жаңа", S.phone, "NewPass99");
  await s3.goto(BASE + "#/mocks"); await s3.waitForSelector(".list");
  const nOk = await s3.$$eval(".chip.ok", x => x.length), nPrem = await s3.$$eval(".chip.prem", x => x.length);
  const prof = await s3.evaluate(() => window.GEO_CLOUD.profile && { name: window.GEO_CLOUD.profile.name, prem: !!window.GEO_CLOUD.profile.premiumUntil });
  ok(nOk === 0 && nPrem > 0 && prof && prof.name === "Айгерім Жаңа" && !prof.prem, `сол нөмір+құпия сөзбен қайта тіркелді: таза аккаунт, премиумсыз (ok=${nOk}, prem=${nPrem}, ${JSON.stringify(prof)})`);
  const other = await newPage(b);
  await other.goto(BASE + "#/register"); await other.waitForSelector("[data-form=register]");
  await other.fill("[name=name]", "Бөтен"); await other.type("[name=phone]", S.phone); await other.fill("[name=password]", "Wrong999"); await other.fill("[name=password2]", "Wrong999");
  await other.click("button[type=submit]"); await other.waitForFunction(() => document.getElementById("auth-err").textContent.length > 0);
  ok(/тіркелген/.test(await other.textContent("#auth-err")), "бөтен адам басқа құпия сөзбен ол нөмірді ала алмайды");

  console.log("10. Қолданба ішіндегі браузер");
  const mk = async ua => { const c = await b.newContext({ ...devices["Pixel 7"], userAgent: ua });
    await c.route("**/js/config.js*", r => r.fulfill({ contentType: "application/javascript", body: CONFIG }));
    const p = await c.newPage(); await p.goto(BASE + "#/"); await p.waitForSelector(".hero"); return p; };
  const ig = await mk("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0 Mobile Safari/537.36 Instagram 312.0.0.34.111 Android");
  ok(/intent:\/\/.*package=com\.android\.chrome/.test(await ig.getAttribute(".inapp a.btn", "href") || ""), "Instagram (Android): «Chrome-да ашу»");
  if (SHOTS) await ig.screenshot({ path: SHOTS + "/inapp.png" });
  await ig.click("[data-act=inapp-close]"); ok(!(await ig.$(".inapp")), "кеңесті жабуға болады");
  const ios = await mk("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/450.0]");
  ok(/көшіру/.test(await ios.textContent(".inapp")), "Facebook (iPhone): «Сілтемені көшіру»");
  const wa = await mk("Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36 WhatsApp/2.24");
  ok(!(await wa.$(".inapp")), "WhatsApp — кеңес жоқ");

  const errs = [g, s, t, dup, s2, s3, t2, other].flatMap(p => p.errs);
  ok(!errs.length, "беттерде JS қатесі жоқ " + (errs.length ? JSON.stringify(errs.slice(0, 3)) : ""));
  console.log(fails.length ? "FAIL\n" + fails.join("\n") : "ALL OK");
  await b.close(); process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
