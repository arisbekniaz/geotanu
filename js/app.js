/* GEO tanu — ҰБТ-ға дайындық. Таза JS, фреймворксіз.
   Аккаунт (Firebase, js/cloud.js) болса — прогресс бұлтта; жоқ болса — браузерде (localStorage). */
(function () {
  "use strict";

  const TOPICS = window.GEO_TOPICS || [];
  const MOCKS = window.GEO_MOCKS || [];
  const MAPS = window.GEO_MAPS || [];
  const MINI = window.GEO_MINI || [];
  const SLIDES = window.GEO_SLIDES || {};   // { g7: [{id, dir, title, pages}] }
  const findSlides = id => Object.values(SLIDES).flat().find(x => x.id === id);
  const slidesOpen = () => authed() && cloud.isPremium();   // премиум слайдтар тек Firestore арқылы
  const L = "ABCDEFGH";
  const STORE = "geotanu_v1";
  const $app = document.getElementById("app");

  // ---------- Деректер ----------
  // Тақырыптық тесттер: сынып → бөлімдер → тесттер (немесе тақырып → тесттер)
  // «Сынып бойынша материалдар» — сыныптар (бөлімдері бар); «Тақырыптық тесттер» — қалғандары (бөлек мазмұн)
  const isGrade = t => !!t.sections;
  const topicTests = t => (t.sections ? t.sections.flatMap(s => s.tests) : t.tests || []);
  // Әр сұраққа тұрақты id: <testId>-q<N> (қатемен жұмыс осы id арқылы)
  function prep(test) {
    (test.questions || []).forEach((q, i) => { if (!q.id) q.id = `${test.id}-q${i + 1}`; });
    return test;
  }
  TOPICS.forEach(t => topicTests(t).forEach(prep));
  MINI.forEach(t => t.tasks.forEach(prep));
  MOCKS.forEach(prep);
  const QBYID = {};
  function indexQuestions() {
    TOPICS.forEach(t => topicTests(t).forEach(x => (x.questions || []).forEach(q => (QBYID[q.id] = q))));
    MOCKS.forEach(x => (x.questions || []).forEach(q => (QBYID[q.id] = q)));
    MINI.forEach(t => t.tasks.forEach(x => (x.questions || []).forEach(q => (QBYID[q.id] = q))));
  }
  indexQuestions();
  // Премиум тапсырма «қабық» болса (locked) — сұрақ саны мен балл қабықта
  const qCount = x => (x.locked ? x.qn : x.questions.length);
  const maxOf = x => (x.locked ? x.max : x.questions.reduce((s, q) => s + maxPoints(q), 0));
  // Firestore-дан келген премиум мазмұнды қабықтардың орнына қою
  function mergePremium(items) {
    const byId = {}; items.forEach(it => (byId[it.id] = it));
    const fill = x => { const it = byId[x.id]; if (it && x.locked) { x.questions = it.questions; delete x.locked; prep(x); } };
    MOCKS.forEach(fill); MINI.forEach(t => t.tasks.forEach(fill)); TOPICS.forEach(t => topicTests(t).forEach(fill));
    indexQuestions();
  }

  const findTopic = id => TOPICS.find(t => t.id === id);
  const findTopicTest = id => { for (const t of TOPICS) { const x = topicTests(t).find(x => x.id === id); if (x) return x; } };
  const topicOf = x => TOPICS.find(t => topicTests(t).includes(x));
  const findMock = id => MOCKS.find(x => x.id === id);
  const findMap = id => MAPS.find(x => x.id === id);
  const findMini = id => MINI.find(t => t.id === id);
  const findMiniTask = id => { for (const t of MINI) { const x = t.tasks.find(x => x.id === id); if (x) return [t, x]; } return []; };

  // ---------- Сақтау ----------
  const EMPTY = () => ({ results: [], mistakes: {}, maps: {} });
  let storeKey = STORE;
  function load() {
    try { return Object.assign(EMPTY(), JSON.parse(localStorage.getItem(storeKey)) || {}); }
    catch (e) { return EMPTY(); }
  }
  let db = load();
  let cloud = { enabled: false };   // window.GEO_CLOUD (js/cloud.js)
  const authed = () => cloud.enabled && cloud.user && cloud.profile;
  // Айлық рейтинг: осы айдағы әр тапсырманың үздік балының қосындысы
  function monthRating() {
    const m = new Date().toISOString().slice(0, 7), best = {};
    db.results.forEach(r => { if (new Date(r.date).toISOString().slice(0, 7) === m) best[r.id] = Math.max(best[r.id] || 0, r.score); });
    return { month: m, score: Object.values(best).reduce((a, b) => a + b, 0), tests: Object.keys(best).length };
  }
  function save() {
    if (db.results.length > 300) db.results = db.results.slice(-300);
    try { localStorage.setItem(storeKey, JSON.stringify(db)); } catch (e) { /* жеке режим */ }
    if (authed()) cloud.saveProgress(JSON.parse(JSON.stringify(db)), monthRating());
  }
  // Кірген оқушының прогресі — бұлттан (құрылғы кэші: geotanu_v1_<uid>)
  function useAccount() {
    if (authed()) {
      storeKey = STORE + "_" + cloud.user.uid;
      db = Object.assign(EMPTY(), cloud.profile.progress || {});
      // Бұрын аккаунтсыз тапсырғандарды бірінші кіргенде аккаунтқа көшіреміз
      const legacy = (() => { try { return JSON.parse(localStorage.getItem(STORE)); } catch (e) { return null; } })();
      if (legacy && legacy.results && legacy.results.length && !db.results.length) {
        db = Object.assign(EMPTY(), legacy); localStorage.removeItem(STORE); save();
      }
    } else { storeKey = STORE; db = cloud.enabled ? EMPTY() : load(); }
  }

  // ---------- Балл (ҰБТ ережесі) ----------
  // single/context — 1 балл; multi — 2 балл (қатесіз 2, бір қате не жетіспеу 1, әйтпесе 0);
  // match — әр жұпқа 1 балл.
  function maxPoints(q) { return q.type === "multi" ? 2 : q.type === "match" ? q.items.length : 1; }
  function scorePoints(q, a) {
    if (q.type === "match") return q.items.reduce((s, it, k) => s + (a && a[k] === it.answer ? 1 : 0), 0);
    const sel = Array.isArray(a) ? a : [];
    if (q.type === "multi") {
      const wrong = sel.filter(i => !q.correct.includes(i)).length;
      const miss = q.correct.filter(i => !sel.includes(i)).length;
      const err = wrong + miss;
      return err === 0 ? 2 : err === 1 ? 1 : 0;
    }
    return sel.length === 1 && q.correct.includes(sel[0]) ? 1 : 0;
  }
  function answered(q, a) {
    if (q.type === "match") return !!a && q.items.every((_, k) => a[k] != null);
    return Array.isArray(a) && a.length > 0;
  }

  // ---------- Көмекшілер ----------
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const plural = (n, w) => `${n} ${w}`;
  const fmtTime = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), r = s % 60; return `${m}:${String(r).padStart(2, "0")}`; };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  function shuffle(arr) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function bestResult(id) {
    const r = db.results.filter(x => x.id === id);
    return r.length ? r.reduce((b, x) => (x.score / x.max > b.score / b.max ? x : b)) : null;
  }
  const premiumChip = `<span class="chip prem">★ Премиум</span>`;
  function badge(id, x) {
    if (x && x.locked) return premiumChip;
    const b = bestResult(id);
    if (!b) return `<span class="chip none">Тапсырылмаған</span>`;
    const p = pct(b.score, b.max);
    return `<span class="chip ${p >= 80 ? "ok" : p >= 50 ? "mid" : "bad"}">Үздік: ${b.score}/${b.max}</span>`;
  }
  const logo = `<a class="logo" href="#/"><span class="logo-mark">GEO</span><span class="logo-word">tanu</span></a>`;
  function shell(inner, back) {
    const acc = !cloud.enabled ? "" : authed()
      ? `<a class="acc" href="#/me" title="Профиль">${esc((cloud.profile.name || "?").trim().charAt(0).toUpperCase())}</a>`
      : `<a class="btn sm" href="#/login">Кіру</a>`;
    const nav = cloud.enabled && !authed() ? "" : `<nav class="nav"><a href="#/grades">Сынып бойынша</a><a href="#/topics">Тақырыптық</a><a href="#/mocks">Айлық тесттер</a><a href="#/mini">Мини тапсырмалар</a><a href="#/maps">Карта</a><a href="#/mistakes">Қателер</a>${cloud.enabled ? `<a href="#/rating">Рейтинг</a>` : ""}${cloud.enabled && cloud.isTeacher() ? `<a href="#/teacher">Кабинет</a>` : ""}</nav>`;
    const cur = "#/" + (location.hash.replace(/^#\/?/, "").split("/")[0] || "");
    const navOn = nav.replace(/href="(#\/[a-z]+)"/g, (m, h) => (cur.startsWith(h) || (cur === "#/topic" && h === (location.hash.includes("/topic/g") && /\/topic\/g\d/.test(location.hash) ? "#/grades" : "#/topics")) || (h === "#/mocks" && cur === "#/start") || (h === "#/grades" && cur === "#/slides") ? `${m} class="on"` : m));
    return `${inAppBanner()}<header class="top">${back ? `<a class="back" href="${back}" aria-label="Артқа">←</a>` : ""}${logo}
      ${acc}${navOn}</header>
      <main class="wrap">${inner}</main>`;
  }
  // Instagram / TikTok / Facebook ішкі браузері: кіру сақталмауы мүмкін → Chrome/Safari-де ашуға кеңес.
  // WhatsApp пен Telegram — телефон қайда жіберсе, сонда ашыла береді (мұғалімнің шешімі).
  function inAppBanner() {
    const ua = navigator.userAgent || "";
    if (!/Instagram|FBAN|FBAV|FB_IAB|FBIOS|TikTok|musical_ly|BytedanceWebview|trill_/i.test(ua) || /WhatsApp|Telegram/i.test(ua)) return "";
    if (sessionStorage.getItem("geo_inapp_hide")) return "";
    const url = location.href, android = /Android/i.test(ua);
    const open = android
      ? `<a class="btn sm" href="intent://${location.host}${location.pathname}${location.search}${location.hash}#Intent;scheme=https;package=com.android.chrome;end">Chrome-да ашу</a>`
      : `<button class="btn sm" data-act="copy" data-text="${esc(url)}">Сілтемені көшіру</button>`;
    return `<div class="inapp"><p><b>Сайт қолданба ішінде ашылды.</b> Кіруің сақталуы үшін ${android ? "Chrome-да" : "Safari-де (⋯ → «Safari-де ашу»)"} аш.</p>
      <div class="seg">${open}<button class="btn sm ghost" data-act="inapp-close" aria-label="Жабу">✕</button></div></div>`;
  }
  const h1 = (a, b) => `<h1 class="title">${a} <em>${b || ""}</em></h1>`;

  // ---------- Беттер ----------
  function viewHome() {
    const done = db.results.length, mist = Object.keys(db.mistakes).length;
    const qCount = Object.keys(QBYID).length;
    return shell(`
      <section class="hero">
        <p class="kicker">Географиядан ҰБТ-ға дайындық</p>
        <h1 class="hero-title">Географияны тануды —<br><em>бізбен баста</em></h1>
        <p class="lead">ҰБТ-ға жүйелі дайындалуы үшін: сынама тесттері, тақырыптық тесттер, картамен жұмыс, тапсырмалар және қатемен жұмыс бөлімдері бар.</p>
        <div class="hero-cta"><a class="btn" href="#/mocks">Сынама тестті бастау</a></div>
      </section>
      <section class="grid4">
        <a class="tile" href="#/grades"><span class="tile-ic">🎒</span><b>Сынып бойынша материалдар</b><small>${TOPICS.filter(isGrade).map(t => t.title).join(", ") || "жақында"} · ${TOPICS.filter(isGrade).reduce((s, t) => s + topicTests(t).length, 0)} тест</small></a>
        <a class="tile" href="#/topics"><span class="tile-ic">📚</span><b>Тақырыптық тест</b><small>${TOPICS.filter(t => !isGrade(t)).length ? TOPICS.filter(t => !isGrade(t)).reduce((s, t) => s + topicTests(t).length, 0) + " тест" : "жақында"}</small></a>
        <a class="tile" href="#/mocks"><span class="tile-ic">📝</span><b>Айлық тесттер</b><small>${MOCKS.length} нұсқа · ҰБТ форматы</small></a>
        <a class="tile" href="#/mini"><span class="tile-ic">🧩</span><b>Мини тапсырмалар</b><small>${MINI.length} тақырып · ${MINI.reduce((s, t) => s + t.tasks.length, 0)} тапсырма</small></a>
        <a class="tile" href="#/maps"><span class="tile-ic">🗺️</span><b>Картамен жұмыс</b><small>${MAPS.length} карта</small></a>
        <a class="tile" href="#/mistakes"><span class="tile-ic">🎯</span><b>Қатемен жұмыс</b><small>${mist} сұрақ</small></a>
      </section>
      <section class="stats">
        <div><b>${qCount}</b><span>сұрақ базада</span></div>
        <div><b>${done}</b><span>тапсырылған тест</span></div>
        <div><a href="#/progress">Нәтижелер тарихы →</a></div>
      </section>`);
  }

  function viewTopics(grades) {
    const list = TOPICS.filter(t => isGrade(t) === !!grades);
    const head = grades ? h1("Сынып бойынша", "материалдар") : h1("Тақырыптық", "тесттер");
    if (!list.length) return shell(`${head}
      <div class="card"><p>${grades ? "Сынып бойынша материалдар" : "Тақырыптық тесттер"} жақында қосылады.</p>${grades ? "" : `<a class="btn" href="#/grades">Сынып бойынша материалдар</a>`}</div>`, "#/");
    return shell(`${head}
      <div class="list">${list.map(t => `
        <a class="row" href="#/topic/${t.id}"><span class="row-ic">${t.icon || "📘"}</span>
          <span class="row-main"><b>${esc(t.title)}</b><small>${t.sections ? plural(t.sections.length, "бөлім") + " · " : ""}${plural(topicTests(t).length, "тест")} · ${topicTests(t).filter(x => bestResult(x.id)).length} орындалды</small></span><span class="row-go">›</span></a>`).join("")}
      </div>`, "#/");
  }

  // Сынып ішіндегі папкалар: «Тест» (бөлімдер мен тесттер), «Слайдтар» (мұғалімнің презентациялары, бар болса).
  const gradeFolders = t => [{ id: "test", title: "Тест", icon: "📝", sub: `${plural(t.sections.length, "бөлім")} · ${plural(topicTests(t).length, "тест")}` }]
    .concat((SLIDES[t.id] || []).length ? [{ id: "slides", title: "Слайдтар", icon: "🖼️", sub: `${plural(SLIDES[t.id].length, "презентация")} · ${SLIDES[t.id].reduce((s, x) => s + x.pages, 0)} слайд` }] : []);
  // Сынып тесттерінің «артқа» сілтемесі
  const topicHome = t => (isGrade(t) ? `#/topic/${t.id}/test` : `#/topic/${t.id}`);

  function viewTopic(id, folder) {
    const t = findTopic(id); if (!t) return viewNotFound();
    if (isGrade(t) && !folder) {
      return shell(`${h1(esc(t.title))}
        <div class="list">${gradeFolders(t).map(f => `<a class="row" href="#/topic/${t.id}/${f.id}"><span class="row-ic">${f.icon}</span>
          <span class="row-main"><b>${esc(f.title)}</b><small>${f.sub}</small></span><span class="row-go">›</span></a>`).join("")}</div>`, "#/grades");
    }
    if (isGrade(t) && !gradeFolders(t).some(f => f.id === folder)) return viewNotFound();
    if (folder === "slides") {
      return shell(`${h1(esc(t.title), "· Слайдтар")}
        <div class="slide-grid">${SLIDES[t.id].map((x, i) => `<a class="slide-card" href="#/slides/${x.id}">
          <img src="${x.cover}" alt="" loading="lazy" width="480" height="270">
          <span><b>${i + 1}. ${esc(x.title)}</b><small>${x.pages} слайд</small>${x.locked && !slidesOpen() ? premiumChip : ""}</span></a>`).join("")}</div>`, `#/topic/${t.id}`);
    }
    const row = x => `<a class="row" href="#/test/topic/${x.id}"><span class="row-main"><b>${esc(x.title)}</b>
          <small>${plural(qCount(x), "сұрақ")} · ${maxOf(x)} балл</small></span>${badge(x.id, x)}<span class="row-go">›</span></a>`;
    const groups = t.sections || [{ title: "", tests: t.tests }];
    return shell(`${h1(esc(t.title), isGrade(t) ? "· Тест" : "")}
      ${groups.map(g => `${g.title ? `<h2 class="sub">${esc(g.title)}</h2>` : ""}<div class="list">${g.tests.map(row).join("")}</div>`).join("")}`, isGrade(t) ? `#/topic/${t.id}` : "#/topics");
  }

  function viewSlides(id) {
    const x = findSlides(id); if (!x) return viewNotFound();
    const g = Object.keys(SLIDES).find(k => SLIDES[k].includes(x));
    const list = SLIDES[g], i = list.indexOf(x), prev = list[i - 1], next = list[i + 1];
    const nav = `<div class="slide-nav">${prev ? `<a class="btn ghost" href="#/slides/${prev.id}">← ${i}-презентация</a>` : "<span></span>"}
      ${next ? `<a class="btn" href="#/slides/${next.id}">${i + 2}-презентация →</a>` : ""}</div>`;
    const back = `#/topic/${g}/slides`;
    let srcs;
    if (!x.locked) srcs = Array.from({ length: x.pages }, (_, k) => `${x.dir}/${String(k + 1).padStart(2, "0")}.webp`);
    else if (!slidesOpen()) return shell(`${h1(esc(x.title))}
      <div class="card locked"><img class="lock-cover" src="${x.cover}" alt=""><p class="lock-ic">★</p><p><b>Бұл — премиум презентация.</b></p>
        <p class="muted">${x.pages} слайд. Премиумды мұғалім ашады — жазып, қолжетімділік сұра.</p>
        <div class="seg">${contactBtn("Мұғалімге жазу")}<a class="btn ghost" href="${back}">Артқа</a></div></div>`, back);
    else {
      const c = fetchOnce("slides:" + x.id, () => cloud.loadSlides(x.id, x.chunks));
      if (!c.data) return shell(`${h1(esc(x.title))}${loadingCard(c)}`, back);
      srcs = c.data;
    }
    const pages = srcs.map((src, k) => `<figure class="slide"><img src="${src}"
      alt="${k + 1}-слайд" ${k > 1 ? 'loading="lazy"' : ""} width="1280" height="720"><figcaption>${k + 1} / ${x.pages}</figcaption></figure>`).join("");
    return shell(`${h1(esc(x.title))}<p class="muted">${x.pages} слайд · үлкейту үшін екі саусақпен созыңыз</p>
      <div class="slides">${pages}</div>${nav}`, back);
  }

  function viewMocks() {
    return shell(`${h1("Айлық", "тесттер")}
      <p class="muted">ҰБТ форматы: 40 тапсырма, 50 балл — 25 бір жауапты, 5 контекстік, 5 сәйкестендіру, 5 көп жауапты.</p>
      <div class="list">${MOCKS.map(x => `
        <a class="row" href="#/start/${x.id}"><span class="row-main"><b>${esc(x.title)}${x.demo ? ' <span class="chip demo">демо</span>' : ""}</b>
          <small>${plural(qCount(x), "тапсырма")} · ${maxOf(x)} балл</small></span>${badge(x.id, x)}<span class="row-go">›</span></a>`).join("")}
      </div>`, "#/");
  }

  function viewStart(id) {
    const x = findMock(id); if (!x) return viewNotFound();
    if (x.locked) return viewLocked(x, "#/mocks");
    const opts = [[0, "Уақытсыз"], [30, "30 мин"], [60, "60 мин"], [80, "80 мин"]];
    return shell(`${h1(esc(x.title))}
      <div class="card"><p>${plural(qCount(x), "тапсырма")} · ${maxOf(x)} балл</p>
        <p class="muted">Уақытты таңда. Уақыт біткенде тест өзі аяқталады.</p>
        <div class="seg">${opts.map(([m, l]) => `<a class="btn ${m ? "ghost" : ""}" href="#/test/mock/${x.id}/${m}">${l}</a>`).join("")}</div></div>`, "#/mocks");
  }

  function viewMistakes() {
    const ids = Object.keys(db.mistakes).filter(id => QBYID[id]);
    return shell(`${h1("Қатемен", "жұмыс")}
      <div class="card">${ids.length
        ? `<p>Қате жауап берген <b>${ids.length}</b> сұрақ жиналды. Дұрыс жауап берсең — тізімнен өшеді.</p>
           <a class="btn" href="#/test/mistakes/all">Қателерді қайта шешу</a>`
        : `<p>Қате сұрақ жоқ. Тест тапсырғанда қателер осында жиналады.</p><a class="btn ghost" href="#/topics">Тест тапсыру</a>`}
      </div>`, "#/");
  }

  function viewProgress() {
    const rows = db.results.slice().reverse().slice(0, 50);
    return shell(`${h1("Нәтижелер", "тарихы")}
      ${rows.length ? `<div class="list">${rows.map(r => `<div class="row"><span class="row-main"><b>${esc(r.title)}</b>
        <small>${new Date(r.date).toLocaleString("kk-KZ")}</small></span><span class="chip ${pct(r.score, r.max) >= 80 ? "ok" : pct(r.score, r.max) >= 50 ? "mid" : "bad"}">${r.score}/${r.max}</span></div>`).join("")}</div>
        <p><button class="btn ghost" data-act="reset">Тарихты тазалау</button></p>`
      : `<div class="card"><p>Әзірге нәтиже жоқ.</p></div>`}`, "#/");
  }

  function viewMinis() {
    return shell(`${h1("Мини", "тапсырмалар")}
      <p class="muted">Тақырып бойынша қысқа тапсырмалар: сәйкестендіру, шындық/жалған, бір және бірнеше жауап. Бірден тексеріледі.</p>
      <div class="list">${MINI.map(t => {
        const done = t.tasks.filter(x => bestResult(x.id)).length;
        return `<a class="row" href="#/mini/${t.id}"><span class="row-ic">${t.icon || "🧩"}</span>
          <span class="row-main"><b>${esc(t.title)}</b><small>${t.week ? esc(t.week) + " · " : ""}${done}/${t.tasks.length} тапсырма орындалды</small></span><span class="row-go">›</span></a>`; }).join("")}
      </div>`, "#/");
  }

  function viewMini(id) {
    const t = findMini(id); if (!t) return viewNotFound();
    return shell(`${h1(esc(t.title))}${t.week ? `<p class="muted">${esc(t.week)}</p>` : ""}
      <div class="list">${t.tasks.map((x, i) => `
        <a class="row" href="#/test/mini/${x.id}"><span class="q-no">${i + 1}</span><span class="row-main"><b>${esc(x.title)}</b>
          <small>${plural(qCount(x), "сұрақ")} · ${maxOf(x)} балл</small></span>${badge(x.id, x)}<span class="row-go">›</span></a>`).join("")}
      </div>`, "#/mini");
  }

  function viewMaps() {
    return shell(`${h1("Картамен", "жұмыс")}
      <div class="list">${MAPS.map(m => `
        <a class="row" href="#/map/${m.id}"><span class="row-ic">🗺️</span><span class="row-main"><b>${esc(m.title)}${m.demo ? ' <span class="chip demo">демо</span>' : ""}</b>
          <small>${plural(m.zones.length, "нысан")}</small></span>${db.maps[m.id] != null ? `<span class="chip ${db.maps[m.id] === m.zones.length ? "ok" : "mid"}">Үздік: ${db.maps[m.id]}/${m.zones.length}</span>` : ""}<span class="row-go">›</span></a>`).join("")}
      </div>`, "#/");
  }

  function viewNotFound() { return shell(`<div class="card"><p>Бет табылмады.</p><a class="btn" href="#/">Басты бет</a></div>`, "#/"); }

  // ---------- Тест жүргізу ----------
  let run = null;   // { kind, id, title, questions, answers, idx, limit, started, timer, done, back }

  function startRun(kind, id, minutes) {
    let src, title, back;
    if (kind === "topic") { src = findTopicTest(id); back = "#/topics"; if (src) { const t = topicOf(src); back = topicHome(t); title = `${t.title} — ${src.title}`; } }
    else if (kind === "mini") { const [t, x] = findMiniTask(id); src = x; if (x) { back = `#/mini/${t.id}`; title = `${t.title} — ${x.title}`; } }
    else if (kind === "mock") { src = findMock(id); back = "#/mocks"; title = src && src.title; }
    else if (kind === "mistakes") {
      const qs = Object.keys(db.mistakes).map(k => QBYID[k]).filter(Boolean);
      if (!qs.length) return false;
      src = { id: "mistakes", questions: shuffle(qs) }; title = "Қатемен жұмыс"; back = "#/mistakes";
    }
    if (!src) return false;
    if (src.locked) return "locked";
    stopTimer();
    run = { kind, id: src.id, title, back, questions: src.questions, answers: src.questions.map(() => null), idx: 0,
      limit: (+minutes || 0) * 60, started: Date.now(), done: false };
    if (run.limit) run.timer = setInterval(tick, 1000);
    return true;
  }
  function stopTimer() { if (run && run.timer) { clearInterval(run.timer); run.timer = null; } }
  function left() { return run.limit - (Date.now() - run.started) / 1000; }
  function tick() {
    if (!run || run.done) return stopTimer();
    const el = document.getElementById("timer");
    if (left() <= 0) { finish(); return; }
    if (el) { el.textContent = fmtTime(left()); el.classList.toggle("warn", left() < 300); }
  }

  function viewRun() {
    const q = run.questions[run.idx], a = run.answers[run.idx], n = run.questions.length;
    const grid = run.questions.map((qq, i) => `<button class="${i === run.idx ? "cur" : ""} ${answered(qq, run.answers[i]) ? "ans" : ""}" data-act="goto" data-i="${i}">${i + 1}</button>`).join("");
    return `<header class="top test-top"><button class="back" data-act="quit" aria-label="Шығу">✕</button>
        <span class="tt">${esc(run.title)}</span>${run.limit ? `<span id="timer" class="timer">${fmtTime(left())}</span>` : ""}
        <button class="btn sm" data-act="finish">Аяқтау</button></header>
      <main class="wrap test">
        <nav class="q-grid">${grid}</nav>
        ${renderQuestion(q, a, run.idx, false)}
        <div class="q-nav"><button class="btn ghost" data-act="prev" ${run.idx ? "" : "disabled"}>← Алдыңғы</button>
          <span class="muted">${run.idx + 1} / ${n}</span>
          ${run.idx < n - 1 ? `<button class="btn" data-act="next">Келесі →</button>` : `<button class="btn" data-act="finish">Аяқтау</button>`}</div>
      </main>`;
  }

  const typeName = { single: "Бір дұрыс жауап", context: "Контекстік тапсырма", multi: "Бір немесе бірнеше дұрыс жауап", match: "Сәйкестендіру" };

  // review=true — нәтижеден кейінгі талдау (дұрыс/қате белгіленеді)
  function renderQuestion(q, a, i, review) {
    const cimg = q.contextImg ? [].concat(q.contextImg).map(s => `<img class="q-img" src="${s}" alt="" loading="lazy">`).join("") : "";
    const ctx = q.context || cimg ? `<div class="ctx">${q.contextTitle ? `<b>${esc(q.contextTitle)}</b>` : ""}${q.context ? `<p>${q.context}</p>` : ""}${cimg}</div>` : "";
    const img = q.img ? [].concat(q.img).map(s => `<a class="q-zoom" href="${s}" target="_blank" rel="noopener" title="Үлкейту"><img class="q-img" src="${s}" alt="" loading="lazy"></a>`).join("") : "";
    let body = "";
    if (q.type === "match") {
      const lab = j => (q.tf ? esc(q.options[j]) : L[j]);
      body = `${q.tf ? "" : `<ol class="mo-list">${q.options.map((o, j) => `<li><b>${L[j]}</b> ${o}</li>`).join("")}</ol>`}
        <div class="match ${q.tf ? "tf" : ""}">${q.items.map((it, k) => {
          const sel = a ? a[k] : null;
          return `<div class="mi"><span class="mi-text">${q.plain ? "" : k + 1 + ". "}${it.text}</span><span class="mi-opts">${q.options.map((_, j) => {
            let cls = sel === j ? "on" : "";
            if (review) cls += j === it.answer ? " right" : sel === j ? " wrong" : "";
            return `<button class="${cls}" ${review ? "disabled" : ""} data-act="pick-match" data-k="${k}" data-j="${j}">${lab(j)}</button>`;
          }).join("")}</span></div>`; }).join("")}</div>`;
    } else {
      const multi = q.type === "multi", sel = a || [];
      body = `<div class="opts">${q.options.map((o, j) => {
        let cls = sel.includes(j) ? "on" : "";
        if (review) cls += q.correct.includes(j) ? " right" : sel.includes(j) ? " wrong" : "";
        return `<button class="opt ${multi ? "multi" : ""} ${cls}" ${review ? "disabled" : ""} data-act="pick" data-j="${j}"><span class="ol">${L[j]}</span><span>${o}</span></button>`;
      }).join("")}</div>`;
    }
    const pts = review ? `<span class="chip ${scorePoints(q, a) === maxPoints(q) ? "ok" : scorePoints(q, a) ? "mid" : "bad"}">${scorePoints(q, a)}/${maxPoints(q)} балл</span>` : "";
    return `<article class="q-card"><div class="q-head"><span class="q-no">${i + 1}</span><span class="muted">${q.tf ? "Шындық / жалған" : typeName[q.type] || ""}</span>${pts}</div>
      ${ctx}<div class="q-text">${q.q}</div>${img}${body}</article>`;
  }

  function finish() {
    if (!run || run.done) return;
    stopTimer();
    run.done = true;
    let score = 0, max = 0; const wrong = [];
    run.questions.forEach((q, i) => {
      const p = scorePoints(q, run.answers[i]), m = maxPoints(q);
      score += p; max += m;
      if (p < m) { wrong.push(q.id); db.mistakes[q.id] = 1; } else delete db.mistakes[q.id];
    });
    run.score = score; run.max = max; run.time = (Date.now() - run.started) / 1000;
    if (run.kind !== "mistakes") db.results.push({ id: run.id, kind: run.kind, title: run.title, score, max, date: Date.now(), wrong });
    save();
    if (authed()) cloud.flush().catch(e => console.error("save", e));
    location.hash = "#/result";
  }

  function viewResult() {
    if (!run || !run.done) return viewNotFound();
    const p = pct(run.score, run.max);
    const msg = p >= 85 ? "Керемет нәтиже!" : p >= 60 ? "Жақсы! Қателерді қайталап шық." : "Қатемен жұмысқа көңіл бөл.";
    return shell(`<section class="result-hero ${p >= 80 ? "ok" : p >= 50 ? "mid" : "bad"}">
        <div class="big">${run.score}/${run.max}</div><p>${msg}</p><small class="muted">${p}% · ${fmtTime(run.time)}</small>
        <div class="hero-cta"><a class="btn" href="${run.back}">Тізімге оралу</a>${Object.keys(db.mistakes).length ? `<a class="btn ghost" href="#/mistakes">Қатемен жұмыс</a>` : ""}</div>
      </section>
      <h2 class="sub">Талдау</h2>
      ${run.questions.map((q, i) => renderQuestion(q, run.answers[i], i, true)).join("")}`, run.back);
  }

  // ---------- Картамен жұмыс ----------
  let mapRun = null;  // { id, picks: [], opts: [], done }
  function viewMap(id) {
    const m = findMap(id); if (!m) return viewNotFound();
    if (!mapRun || mapRun.id !== id) mapRun = { id, picks: m.zones.map(() => ""), opts: shuffle(m.zones.map(z => z.answer).concat(m.extra || [])), done: false };
    const r = mapRun;
    const score = r.done ? m.zones.filter((z, k) => r.picks[k] === z.answer).length : 0;
    const marks = m.zones.map((z, k) => {
      const st = r.done ? (r.picks[k] === z.answer ? "right" : "wrong") : r.picks[k] ? "on" : "";
      return `<span class="mk ${st}" style="left:${z.x}%;top:${z.y}%">${k + 1}</span>`;
    }).join("");
    const rows = m.zones.map((z, k) => `<label class="mrow ${r.done ? (r.picks[k] === z.answer ? "right" : "wrong") : ""}"><span class="mk-n">${k + 1}</span>
      <select data-act="map-pick" data-k="${k}" ${r.done ? "disabled" : ""}><option value="">— таңда —</option>${r.opts.map(o => `<option ${r.picks[k] === o ? "selected" : ""}>${esc(o)}</option>`).join("")}</select>
      ${r.done && r.picks[k] !== z.answer ? `<small class="fix">✓ ${esc(z.answer)}</small>` : ""}</label>`).join("");
    return shell(`${h1(esc(m.title))}<p class="muted">${esc(m.q || "")}</p>
      <div class="map"><img src="${m.img}" alt="${esc(m.title)} картасы">${marks}</div>
      ${r.done ? `<div class="result-hero ${score === m.zones.length ? "ok" : "mid"}"><div class="big">${score}/${m.zones.length}</div></div>` : ""}
      <div class="mlist">${rows}</div>
      <div class="q-nav">${r.done ? `<button class="btn" data-act="map-again">Қайта бастау</button>` : `<button class="btn" data-act="map-check">Тексеру</button>`}</div>`, "#/maps");
  }

  // ---------- Аккаунт ----------
  let ready = false;
  const CFG = window.GEO_CONFIG || {};
  const fmtPhone = d => { d = String(d || "").replace(/\D/g, ""); if (d.length !== 11) return d;
    return `+${d[0]} ${d.slice(1, 4)} ${d.slice(4, 7)} ${d.slice(7, 9)} ${d.slice(9)}`; };
  const contactBtn = (label) => CFG.contact ? `<a class="btn" href="${esc(CFG.contact)}" target="_blank" rel="noopener">${label}</a>` : "";
  const premUntil = () => { const t = cloud.profile && cloud.profile.premiumUntil; return t ? t.toDate() : null; };

  function viewLanding() {
    return shell(`
      <section class="hero">
        <p class="kicker">Географиядан ҰБТ-ға дайындық</p>
        <h1 class="hero-title">Географияны тануды —<br><em>бізбен баста</em></h1>
        <p class="lead">ҰБТ-ға жүйелі дайындалуы үшін: сынама тесттері, тақырыптық тесттер, картамен жұмыс, тапсырмалар және қатемен жұмыс бөлімдері бар.</p>
        <div class="hero-cta"><a class="btn" href="#/register">Тіркелу</a><a class="btn ghost" href="#/login">Кіру</a></div>
      </section>
      <section class="grid4">
        <div class="tile"><span class="tile-ic">📝</span><b>Айлық тесттер</b><small>${MOCKS.length} нұсқа · ҰБТ форматы</small></div>
        <div class="tile"><span class="tile-ic">🧩</span><b>Мини тапсырмалар</b><small>${MINI.reduce((s, t) => s + t.tasks.length, 0)} тапсырма</small></div>
        <div class="tile"><span class="tile-ic">🗺️</span><b>Картамен жұмыс</b><small>Нөмірлі карталар</small></div>
        <div class="tile"><span class="tile-ic">🏆</span><b>Рейтинг</b><small>Айдың үздіктері</small></div>
      </section>`);
  }

  const phoneInput = `<label class="fld"><span>Телефон нөмірі</span><input name="phone" type="tel" inputmode="tel" autocomplete="username" placeholder="+7 7XX XXX XX XX" required></label>`;
  function viewLogin() {
    return shell(`${h1("Кіру")}
      <form class="card form" data-form="login">
        ${phoneInput}
        <label class="fld"><span>Құпия сөз</span><input name="password" type="password" autocomplete="current-password" required></label>
        <p class="err" id="auth-err">${authErr ? esc(authErr) : kickedMsg === "deleted" ? "Аккаунтың мұғалім тарапынан өшірілді. Қайта тіркелу үшін «Тіркел» бетін аш." : kickedMsg ? "Аккаунтыңа басқа құрылғыдан кірді, сондықтан осы жерден шығарылдың. Бір аккаунт бір уақытта бір құрылғыда ғана жұмыс істейді." : ""}</p>
        <button class="btn" type="submit">Кіру</button>
        <p class="muted">Аккаунтың жоқ па? <a href="#/register">Тіркел</a>.</p>
        ${CFG.contact ? `<p class="muted"><a href="${esc(CFG.contact.split("?")[0] + "?text=" + encodeURIComponent("Сәлеметсіз бе! GEO tanu сайтында құпия сөзімді ұмытып қалдым. Нөмірім: "))}" target="_blank" rel="noopener">Құпия сөзді ұмыттым</a> — мұғалімге жаз, ол уақытша құпия сөз береді.</p>` : `<p class="muted">Құпия сөзді ұмытсаң — мұғалімге жаз.</p>`}
      </form>`, "#/");
  }
  function viewRegister() {
    return shell(`${h1("Тіркелу")}
      <form class="card form" data-form="register">
        <label class="fld"><span>Аты-жөні</span><input name="name" autocomplete="name" maxlength="60" placeholder="Мысалы: Айгерім Сейтқали" required></label>
        ${phoneInput}
        <label class="fld"><span>Құпия сөз (кемінде 6 таңба)</span><input name="password" type="password" autocomplete="new-password" minlength="6" required></label>
        <label class="fld"><span>Құпия сөзді қайтала</span><input name="password2" type="password" autocomplete="new-password" minlength="6" required></label>
        <p class="err" id="auth-err"></p>
        <button class="btn" type="submit">Тіркелу</button>
        <p class="muted">Аккаунтың бар ма? <a href="#/login">Кір</a>. Аты-жөнің рейтингте көрінеді, телефон нөмірің тек мұғалімге көрінеді.</p>
      </form>`, "#/");
  }

  function viewMe() {
    const p = cloud.profile, until = premUntil();
    const prem = cloud.isTeacher() ? `<span class="chip ok">Мұғалім</span>`
      : until && until > new Date() ? `<span class="chip prem">★ Премиум · ${until.toLocaleDateString("kk-KZ")} дейін</span>`
      : `<span class="chip">Тегін аккаунт</span>`;
    const r = monthRating();
    return shell(`${h1("Профиль")}
      <div class="card"><p><b>${esc(p.name)}</b></p><p class="muted">${fmtPhone(p.phone)}</p><p>${prem}</p>
        <p class="muted">Осы айда: ${r.score} балл · ${r.tests} тапсырма</p>
        <div class="seg">${!cloud.isPremium() ? contactBtn("Премиум алу") : ""}<a class="btn ghost" href="#/progress">Нәтижелер тарихы</a><button class="btn ghost" data-act="logout">Шығу</button></div></div>
      <h2 class="sub">Құпия сөзді өзгерту</h2>
      <form class="card form" data-form="passwd">
        <label class="fld"><span>Қазіргі құпия сөз (мұғалім берген уақытша сөз болуы мүмкін)</span><input name="current" type="password" autocomplete="current-password" required></label>
        <label class="fld"><span>Жаңа құпия сөз (кемінде 6 таңба)</span><input name="password" type="password" autocomplete="new-password" minlength="6" required></label>
        <label class="fld"><span>Жаңа құпия сөзді қайтала</span><input name="password2" type="password" autocomplete="new-password" minlength="6" required></label>
        <p class="err" id="auth-err"></p><p class="ok-msg" id="pw-ok"></p>
        <button class="btn" type="submit">Өзгерту</button>
      </form>`, "#/");
  }

  function viewLocked(x, back) {
    return shell(`${h1(esc(x.title || ""))}
      <div class="card locked"><p class="lock-ic">★</p><p><b>Бұл — премиум тапсырма.</b></p>
        <p class="muted">${plural(qCount(x), "сұрақ")} · ${maxOf(x)} балл. Премиумды мұғалім ашады — жазып, қолжетімділік сұра.</p>
        <div class="seg">${contactBtn("Мұғалімге жазу")}<a class="btn ghost" href="${back}">Артқа</a></div></div>`, back);
  }

  // Асинхронды деректер (рейтинг, оқушылар тізімі): бір рет жүктеп, қайта сызамыз
  const cache = {};
  function fetchOnce(key, loader) {
    const c = cache[key];
    if (c) return c;
    cache[key] = { loading: true };
    loader().then(data => { cache[key] = { data }; rerender(); })
      .catch(e => { cache[key] = { error: cloud.errText ? cloud.errText(e) : String(e) }; rerender(); });
    return cache[key];
  }
  const loadingCard = c => c.error ? `<div class="card"><p class="err">${esc(c.error)}</p></div>` : `<div class="loading">Жүктелуде…</div>`;

  function viewRating() {
    const m = new Date().toISOString().slice(0, 7);
    const c = fetchOnce("rating:" + m, () => cloud.ratingTop(m, 50));
    if (!c.data) return shell(`${h1("Айдың", "рейтингі")}${loadingCard(c)}`, "#/");
    const me = cloud.user.uid;
    const rows = c.data.filter(r => r.score > 0);
    return shell(`${h1("Айдың", "рейтингі")}
      <p class="muted">${["Қаңтар","Ақпан","Наурыз","Сәуір","Мамыр","Маусым","Шілде","Тамыз","Қыркүйек","Қазан","Қараша","Желтоқсан"][new Date().getMonth()]} ${new Date().getFullYear()}: әр тапсырманың осы айдағы үздік балы қосылады.</p>
      ${rows.length ? `<div class="list">${rows.map((r, i) => `<div class="row ${r.uid === me ? "me" : ""}"><span class="q-no">${i + 1}</span>
        <span class="row-main"><b>${esc(r.name)}</b><small>${r.tests || 0} тапсырма</small></span><span class="chip ok">${r.score} балл</span></div>`).join("")}</div>`
      : `<div class="card"><p>Бұл айда әзірге ешкім тапсырмаған. Бірінші бол!</p></div>`}
      <p><button class="btn ghost" data-act="refresh" data-key="rating:${m}">Жаңарту</button></p>`, "#/");
  }

  // ---------- Мұғалім кабинеті ----------
  function studentStats(u) {
    const res = (u.progress && u.progress.results) || [];
    const best = {};
    res.forEach(r => { const b = best[r.id]; if (!b || r.score / r.max > b.score / b.max) best[r.id] = r; });
    const vals = Object.values(best);
    const avg = vals.length ? Math.round(vals.reduce((s, r) => s + r.score / r.max, 0) / vals.length * 100) : null;
    const last = res.length ? Math.max(...res.map(r => r.date)) : null;
    return { res, best, avg, last, mist: Object.keys((u.progress && u.progress.mistakes) || {}).length };
  }
  const premOf = u => (u.premiumUntil && u.premiumUntil.toMillis() > Date.now() ? u.premiumUntil.toDate() : null);
  function teacherTabs(cur) {
    return `<div class="tabs"><a class="${cur === "" ? "on" : ""}" href="#/teacher">Оқушылар</a><a class="${cur === "stats" ? "on" : ""}" href="#/teacher/stats">Әлсіз тұстар</a><a class="${cur === "content" ? "on" : ""}" href="#/teacher/content">Премиум мазмұн</a></div>`;
  }
  function viewTeacher(sub, arg) {
    if (sub === "content") return shell(`${h1("Мұғалім", "кабинеті")}${teacherTabs("content")}
      <div class="card"><p>Премиум тапсырмаларды Firestore-ға жүктеу: <code>node tools/build_public.js</code> жасаған <code>content/premium.json</code> файлын таңда.</p>
        <input type="file" id="content-file" accept=".json,application/json">
        <p><button class="btn" data-act="upload">Жүктеу</button></p><p class="muted" id="upload-msg"></p></div>`, "#/");
    const c = fetchOnce("students", () => cloud.listStudents());
    if (!c.data) return shell(`${h1("Мұғалім", "кабинеті")}${teacherTabs(sub || "")}${loadingCard(c)}`, "#/");
    const students = c.data.filter(u => u.role !== "teacher");
    if (sub === "s") {
      const u = c.data.find(x => x.uid === arg); if (!u) return viewNotFound();
      const st = studentStats(u);
      const rows = Object.values(st.best).sort((a, b) => a.title.localeCompare(b.title, "kk"));
      return shell(`${h1(esc(u.name))}${teacherTabs("")}
        <div class="card"><p class="muted">${fmtPhone(u.phone)} · тіркелген: ${u.createdAt ? u.createdAt.toDate().toLocaleDateString("kk-KZ") : "—"}</p>
          <p>Тапсырма: <b>${rows.length}</b> · орташа: <b>${st.avg == null ? "—" : st.avg + "%"}</b> · қате сұрақ: <b>${st.mist}</b></p>
          <p>${premOf(u) ? `<span class="chip prem">★ Премиум · ${premOf(u).toLocaleDateString("kk-KZ")} дейін</span>` : `<span class="chip">Тегін</span>`}</p>
          <div class="seg"><button class="btn sm" data-act="prem" data-uid="${u.uid}" data-days="30">+30 күн</button><button class="btn sm ghost" data-act="prem" data-uid="${u.uid}" data-days="365">+1 жыл</button>${premOf(u) ? `<button class="btn sm ghost" data-act="prem" data-uid="${u.uid}" data-days="0">Премиумды өшіру</button>` : ""}</div>
          <div class="seg"><button class="btn sm danger" data-act="del-st" data-uid="${u.uid}">Оқушыны өшіру</button></div>
          ${CFG.passwordReset ? `<div class="seg"><button class="btn sm ghost" data-act="reset-pw" data-uid="${u.uid}">Құпия сөзді қалпына келтіру</button></div>` : ""}
          <div id="pw-result"></div></div>
        <h2 class="sub">Тапсырмалар (үздік нәтиже)</h2>
        ${rows.length ? `<div class="list">${rows.map(r => `<div class="row"><span class="row-main"><b>${esc(r.title)}</b><small>${st.res.filter(x => x.id === r.id).length} рет тапсырды</small></span>
          <span class="chip ${pct(r.score, r.max) >= 80 ? "ok" : pct(r.score, r.max) >= 50 ? "mid" : "bad"}">${r.score}/${r.max}</span></div>`).join("")}</div>` : `<div class="card"><p>Әзірге тапсырмаған.</p></div>`}`, "#/teacher");
    }
    if (sub === "stats") {
      const per = {}, wrong = {};
      students.forEach(u => { const st = studentStats(u);
        Object.values(st.best).forEach(r => { (per[r.id] = per[r.id] || { title: r.title, v: [] }).v.push(r.score / r.max); });
        st.res.forEach(r => (r.wrong || []).forEach(q => (wrong[q] = (wrong[q] || 0) + 1))); });
      const tests = Object.values(per).map(t => ({ ...t, avg: Math.round(t.v.reduce((a, b) => a + b, 0) / t.v.length * 100) })).sort((a, b) => a.avg - b.avg);
      const qs = Object.entries(wrong).sort((a, b) => b[1] - a[1]).slice(0, 20);
      return shell(`${h1("Мұғалім", "кабинеті")}${teacherTabs("stats")}
        <h2 class="sub">Тапсырмалар (орташа үздік нәтиже, ең әлсізі жоғарыда)</h2>
        ${tests.length ? `<div class="list">${tests.map(t => `<div class="row"><span class="row-main"><b>${esc(t.title)}</b><small>${t.v.length} оқушы</small></span><span class="chip ${t.avg >= 80 ? "ok" : t.avg >= 50 ? "mid" : "bad"}">${t.avg}%</span></div>`).join("")}</div>` : `<div class="card"><p>Деректер әлі жоқ.</p></div>`}
        <h2 class="sub">Жиі қате жіберілетін сұрақтар</h2>
        ${qs.length ? `<div class="list">${qs.map(([id, n]) => `<div class="row"><span class="row-main"><b>${QBYID[id] ? esc(String(QBYID[id].q).replace(/<[^>]+>/g, "").slice(0, 110)) : esc(id)}</b><small>${esc(id)}</small></span><span class="chip bad">${n} рет</span></div>`).join("")}</div>` : `<div class="card"><p>Деректер әлі жоқ.</p></div>`}`, "#/");
    }
    const list = students.map(u => ({ u, st: studentStats(u) })).sort((a, b) => (b.st.last || 0) - (a.st.last || 0));
    return shell(`${h1("Мұғалім", "кабинеті")}${teacherTabs("")}
      <p class="muted">Барлығы: ${students.length} оқушы · премиум: ${students.filter(premOf).length}</p>
      <input class="search" id="st-search" placeholder="Аты немесе нөмір бойынша іздеу" value="${esc(teacherQuery)}">
      <div class="list" id="st-list">${list.filter(({ u }) => !teacherQuery || (u.name + " " + u.phone).toLowerCase().includes(teacherQuery.toLowerCase().replace(/\D/g, "") || teacherQuery.toLowerCase())).map(({ u, st }) => `
        <a class="row" href="#/teacher/s/${u.uid}"><span class="row-main"><b>${esc(u.name)} ${premOf(u) ? '<span class="chip prem">★</span>' : ""}</b>
          <small>${fmtPhone(u.phone)} · ${Object.keys(st.best).length} тапсырма${st.last ? " · соңғы: " + new Date(st.last).toLocaleDateString("kk-KZ") : ""}</small></span>
          <span class="chip ${st.avg == null ? "" : st.avg >= 80 ? "ok" : st.avg >= 50 ? "mid" : "bad"}">${st.avg == null ? "—" : st.avg + "%"}</span><span class="row-go">›</span></a>`).join("")}</div>
      <p><button class="btn ghost" data-act="refresh" data-key="students">Жаңарту</button></p>`, "#/");
  }
  let teacherQuery = "";

  // Кіру/шығу өзгергенде: прогресті ауыстыру, премиум мазмұнды жүктеу
  let kickedMsg = false, premiumLoaded = false, authErr = "";
  async function afterAuth() {
    Object.keys(cache).forEach(k => delete cache[k]);
    const why = cloud.enabled && cloud.takeKicked && cloud.takeKicked();
    if (why) { kickedMsg = why; run = null; if (!/^#\/(login|register)?$/.test(location.hash)) location.hash = "#/login"; }
    useAccount();
    // Премиум мазмұн жадта қалған, ал қазіргі аккаунт премиум емес (шығу / басқа аккаунт) — бетті таза күйде қайта ашамыз
    if (premiumLoaded && !(authed() && cloud.isPremium())) {
      if (why) sessionStorage.setItem("geo_kicked", why);   // хабар қайта жүктелгеннен кейін де көрінсін
      if (!authed()) location.hash = why ? "#/login" : "#/";
      location.reload(); return new Promise(() => {});
    }
    if (authed() && cloud.isPremium()) {
      try { mergePremium(await cloud.loadPremium()); premiumLoaded = true; } catch (e) { console.error("premium", e); }
    }
  }

  // ---------- Маршрутизатор ----------
  function render() {
    if (!ready) { $app.innerHTML = `<main class="wrap"><div class="loading">Жүктелуде…</div></main>`; return; }
    const parts = location.hash.replace(/^#\/?/, "").split("/");
    const [p0, p1, p2, p3] = parts;
    let html;
    // Аккаунт режимі: кірмеген адамға тек басты бет, кіру және тіркелу
    if (cloud.enabled && !authed() && !["", undefined, "login", "register"].includes(p0)) {
      sessionStorage.setItem("geo_after_login", location.hash); location.hash = "#/login"; return;
    }
    if (cloud.enabled && authed() && (p0 === "login" || p0 === "register")) { location.hash = "#/"; return; }
    if (p0 === "teacher" && !(authed() && cloud.isTeacher())) { location.hash = "#/"; return; }
    if (p0 === "test") {
      // #/test/<kind>/<id>[/<минут>] — жаңа тест; ағымдағы тест болса, соны жалғастырамыз
      if (!(run && !run.done && run.kind === p1 && (run.id === p2 || p1 === "mistakes"))) {
        const ok = startRun(p1, p2, p3);
        if (ok === "locked") {
          const x = p1 === "mock" ? findMock(p2) : p1 === "topic" ? findTopicTest(p2) : findMiniTask(p2)[1];
          const back = p1 === "mock" ? "#/mocks" : p1 === "topic" ? topicHome(topicOf(x)) : `#/mini/${findMiniTask(p2)[0].id}`;
          $app.innerHTML = viewLocked(x, back); return; }
        if (!ok) { $app.innerHTML = viewNotFound(); return; }
      }
      html = viewRun();
    } else {
      if (run && !run.done && p0 !== "result") { stopTimer(); run = null; }
      if (p0 !== "map") mapRun = null;
      html = p0 === "" || p0 === undefined ? (cloud.enabled && !authed() ? viewLanding() : viewHome())
        : p0 === "login" ? viewLogin() : p0 === "register" ? viewRegister()
        : p0 === "me" ? viewMe() : p0 === "rating" ? viewRating()
        : p0 === "teacher" ? viewTeacher(p1, p2)
        : p0 === "topics" ? viewTopics(false) : p0 === "grades" ? viewTopics(true) : p0 === "topic" ? viewTopic(p1, p2) : p0 === "slides" ? viewSlides(p1)
        : p0 === "mocks" ? viewMocks() : p0 === "start" ? viewStart(p1)
        : p0 === "mistakes" ? viewMistakes() : p0 === "progress" ? viewProgress()
        : p0 === "mini" ? (p1 ? viewMini(p1) : viewMinis())
        : p0 === "maps" ? viewMaps() : p0 === "map" ? viewMap(p1)
        : p0 === "result" ? viewResult() : viewNotFound();
    }
    $app.innerHTML = html;
    document.title = "GEO tanu — географиядан ҰБТ";
  }
  function rerender() { const y = window.scrollY; render(); window.scrollTo(0, y); }

  // ---------- Оқиғалар ----------
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act]"); if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === "goto") { run.idx = +b.dataset.i; render(); window.scrollTo(0, 0); }
    else if (act === "next") { run.idx++; render(); window.scrollTo(0, 0); }
    else if (act === "prev") { run.idx--; render(); window.scrollTo(0, 0); }
    else if (act === "pick") {
      const q = run.questions[run.idx], j = +b.dataset.j;
      let a = run.answers[run.idx] || [];
      if (q.type === "multi") a = a.includes(j) ? a.filter(x => x !== j) : a.concat(j).sort();
      else a = [j];
      run.answers[run.idx] = a; rerender();
    } else if (act === "pick-match") {
      const a = run.answers[run.idx] || {}; a[+b.dataset.k] = +b.dataset.j; run.answers[run.idx] = a; rerender();
    } else if (act === "finish") {
      const left = run.questions.filter((q, i) => !answered(q, run.answers[i])).length;
      if (!left || confirm(`${left} сұраққа жауап берілмеген. Тестті аяқтау керек пе?`)) finish();
    } else if (act === "quit") {
      if (confirm("Тесттен шығасың ба? Жауаптар сақталмайды.")) { const back = run.back; stopTimer(); run = null; location.hash = back; }
    } else if (act === "map-check") { mapRun.done = true; const m = findMap(mapRun.id);
      const s = m.zones.filter((z, k) => mapRun.picks[k] === z.answer).length;
      db.maps[m.id] = Math.max(db.maps[m.id] || 0, s); save(); rerender();
    } else if (act === "map-again") { mapRun = null; render(); }
    else if (act === "reset-pw") {
      const u = (cache.students && cache.students.data || []).find(x => x.uid === b.dataset.uid);
      if (!u || !confirm(`${u.name} үшін жаңа уақытша құпия сөз жасалады. Ескі құпия сөзі жұмыс істемей қалады. Жалғастырамыз ба?`)) return;
      b.disabled = true; const box = document.getElementById("pw-result"); box.innerHTML = `<p class="muted">Жасалуда…</p>`;
      cloud.resetPassword(u.uid).then(r => {
        const msg = `Сәлем, ${r.name}! GEO tanu сайтына уақытша құпия сөзің: ${r.password}\nКіргеннен кейін Профиль → «Құпия сөзді өзгерту» бөлімінде өз құпия сөзіңді қой.\nhttps://geotanu.kz`;
        box.innerHTML = `<div class="pw-box"><p>Уақытша құпия сөз:</p><p class="pw">${esc(r.password)}</p>
          <div class="seg"><a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/${esc(r.phone)}?text=${encodeURIComponent(msg)}">WhatsApp-пен жіберу</a>
          <button class="btn sm ghost" data-act="copy" data-text="${esc(r.password)}">Көшіру</button></div>
          <p class="muted">Бұл сөз тек осы жерде бір рет көрсетіледі.</p></div>`;
        b.disabled = false;
      }).catch(e => { box.innerHTML = `<p class="err">${esc(cloud.errText(e))}</p>`; b.disabled = false; });
    }
    else if (act === "del-st") {
      const u = (cache.students && cache.students.data || []).find(x => x.uid === b.dataset.uid); if (!u) return;
      if (!confirm(`${u.name} (${fmtPhone(u.phone)}) өшіріледі: профилі, нәтижелері, премиумы және рейтингтегі орны.\nБұл әрекетті қайтару мүмкін емес. Өшіреміз бе?`)) return;
      b.disabled = true;
      cloud.deleteStudent(u.uid).then(() => { cache.students.data = cache.students.data.filter(x => x.uid !== u.uid); location.hash = "#/teacher"; })
        .catch(e => { alert(cloud.errText(e)); b.disabled = false; });
    }
    else if (act === "inapp-close") { sessionStorage.setItem("geo_inapp_hide", "1"); document.querySelector(".inapp")?.remove(); }
    else if (act === "copy") { navigator.clipboard && navigator.clipboard.writeText(b.dataset.text).then(() => { b.textContent = "Көшірілді ✓"; }); }
    else if (act === "logout") { cloud.logout().then(() => { location.hash = "#/"; }); }
    else if (act === "refresh") { delete cache[b.dataset.key]; rerender(); }
    else if (act === "prem") {
      const days = +b.dataset.days; b.disabled = true;
      cloud.setPremium(b.dataset.uid, days).then(until => {
        const u = (cache.students && cache.students.data || []).find(x => x.uid === b.dataset.uid); if (u) u.premiumUntil = until; rerender();
      }).catch(e => { alert(cloud.errText(e)); b.disabled = false; });
    } else if (act === "upload") {
      const f = document.getElementById("content-file").files[0], msg = document.getElementById("upload-msg");
      if (!f) { msg.textContent = "Файл таңдалмаған."; return; }
      b.disabled = true; msg.textContent = "Жүктелуде…";
      f.text().then(t => { const d = JSON.parse(t); if (!Array.isArray(d.items)) throw new Error("premium.json форматы емес");
        return cloud.uploadContent(d.items, (i, n) => { msg.textContent = `Жүктелуде… ${i} / ${n}`; }).then(() => d.items); })
        .then(items => { const sl = items.filter(x => x.kind === "slides").length;
          msg.textContent = `Дайын: ${items.length - sl} премиум тапсырма${sl ? ` және ${sl} слайд бөлігі` : ""} жүктелді.`; b.disabled = false; return afterAuth(); })
        .catch(e => { msg.textContent = "Қате: " + (e.message || e); b.disabled = false; });
    }
    else if (act === "reset") { if (confirm("Барлық нәтиже мен қателер өшеді. Жалғастырасың ба?")) { db = { results: [], mistakes: {}, maps: {} }; save(); render(); } }
  });
  document.addEventListener("input", e => {
    if (e.target.name === "phone") {   // +7 7XX XXX XX XX маскасы
      let d = e.target.value.replace(/\D/g, ""); if (d[0] === "8") d = "7" + d.slice(1); if (d && d[0] !== "7") d = "7" + d; d = d.slice(0, 11);
      const p = [d.slice(0, 1), d.slice(1, 4), d.slice(4, 7), d.slice(7, 9), d.slice(9, 11)].filter(Boolean);
      e.target.value = p.length ? "+" + p.join(" ") : "";
    }
    if (e.target.id === "st-search") {
      teacherQuery = e.target.value; const pos = e.target.selectionStart; rerender();
      const el = document.getElementById("st-search"); el.focus(); el.setSelectionRange(pos, pos);
    }
  });
  document.addEventListener("submit", e => {
    const f = e.target.closest("[data-form]"); if (!f) return;
    e.preventDefault();
    const v = Object.fromEntries(new FormData(f)), err = f.querySelector("#auth-err"), btn = f.querySelector("button[type=submit]");
    // Кіру кезінде бет қайта сызылуы мүмкін — хабарды экрандағы (жаңа) формаға жазамыз
    const fail = m => { authErr = m; const e2 = document.getElementById("auth-err") || err; e2.textContent = m;
      const b2 = document.querySelector("[data-form] button[type=submit]") || btn; b2.disabled = false; };
    kickedMsg = false; authErr = "";
    if (f.dataset.form === "passwd") {
      if (v.password !== v.password2) return fail("Жаңа құпия сөздер сәйкес емес.");
      btn.disabled = true; err.textContent = "";
      cloud.changePassword(v.current, v.password).then(() => { f.reset(); btn.disabled = false; document.getElementById("pw-ok").textContent = "Құпия сөз өзгертілді ✓"; })
        .catch(x => fail(cloud.errText(x)));
      return;
    }
    if (!cloud.normPhone(v.phone)) return fail("Нөмірді +7 7XX XXX XX XX түрінде жаз.");
    if (f.dataset.form === "register") {
      if (String(v.name || "").trim().length < 2) return fail("Аты-жөніңді жаз.");
      if (v.password !== v.password2) return fail("Құпия сөздер сәйкес емес.");
    }
    btn.disabled = true; err.textContent = "";
    const go = f.dataset.form === "register" ? cloud.register(v) : cloud.login(v);
    go.then(async () => { kickedMsg = false; authErr = ""; await afterAuth(); const to = sessionStorage.getItem("geo_after_login") || "#/"; sessionStorage.removeItem("geo_after_login");
      if (location.hash === to) render(); else location.hash = to; })
      .catch(x => fail(x && x.code === "bad-phone" ? "Нөмірді +7 7XX XXX XX XX түрінде жаз." : cloud.errText(x)));
  });
  document.addEventListener("change", e => {
    const s = e.target.closest("[data-act=map-pick]"); if (!s) return;
    mapRun.picks[+s.dataset.k] = s.value; rerender();
  });
  window.addEventListener("beforeunload", e => { if (run && !run.done) { e.preventDefault(); e.returnValue = ""; } });
  window.addEventListener("hashchange", () => { render(); if (!location.hash.startsWith("#/test")) window.scrollTo(0, 0); });

  // Тестілеу үшін
  window.GEO = { scorePoints, maxPoints };
  // Іске қосу: js/cloud.js (модуль) дайын болғанда; конфиг жоқ болса — бірден жергілікті режим
  async function boot() {
    if (ready) return;
    cloud = window.GEO_CLOUD || { enabled: false };
    await afterAuth(); ready = true; render();
  }
  window.addEventListener("geo-cloud", boot);
  window.addEventListener("geo-auth", () => { if (ready) afterAuth().then(render); });
  if (window.GEO_CLOUD) boot();
  else if (!(window.GEO_CONFIG && window.GEO_CONFIG.firebase)) boot();
  else setTimeout(() => { if (!ready) $app.innerHTML = `<main class="wrap"><div class="card"><p class="err">Сервермен байланыс орнамады. Интернетті тексеріп, бетті жаңарт.</p></div></main>`; }, 20000);
  render();
})();
