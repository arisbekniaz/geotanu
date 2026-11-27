/* GEO tanu — ҰБТ-ға дайындық. Таза JS, фреймворксіз. Прогресс браузерде (localStorage). */
(function () {
  "use strict";

  const TOPICS = window.GEO_TOPICS || [];
  const MOCKS = window.GEO_MOCKS || [];
  const MAPS = window.GEO_MAPS || [];
  const MINI = window.GEO_MINI || [];
  const L = "ABCDEFGH";
  const STORE = "geotanu_v1";
  const $app = document.getElementById("app");

  // ---------- Деректер ----------
  // Әр сұраққа тұрақты id: <testId>-q<N> (қатемен жұмыс осы id арқылы)
  function prep(test) {
    test.questions.forEach((q, i) => { if (!q.id) q.id = `${test.id}-q${i + 1}`; });
    return test;
  }
  TOPICS.forEach(t => t.tests.forEach(prep));
  MINI.forEach(t => t.tasks.forEach(prep));
  MOCKS.forEach(prep);
  const QBYID = {};
  TOPICS.forEach(t => t.tests.forEach(x => x.questions.forEach(q => (QBYID[q.id] = q))));
  MOCKS.forEach(x => x.questions.forEach(q => (QBYID[q.id] = q)));
  MINI.forEach(t => t.tasks.forEach(x => x.questions.forEach(q => (QBYID[q.id] = q))));

  const findTopic = id => TOPICS.find(t => t.id === id);
  const findTopicTest = id => { for (const t of TOPICS) { const x = t.tests.find(x => x.id === id); if (x) return x; } };
  const findMock = id => MOCKS.find(x => x.id === id);
  const findMap = id => MAPS.find(x => x.id === id);
  const findMini = id => MINI.find(t => t.id === id);
  const findMiniTask = id => { for (const t of MINI) { const x = t.tasks.find(x => x.id === id); if (x) return [t, x]; } return []; };

  // ---------- Сақтау ----------
  function load() {
    try { return Object.assign({ results: [], mistakes: {}, maps: {} }, JSON.parse(localStorage.getItem(STORE)) || {}); }
    catch (e) { return { results: [], mistakes: {}, maps: {} }; }
  }
  let db = load();
  function save() { try { localStorage.setItem(STORE, JSON.stringify(db)); } catch (e) { /* жеке режим */ } }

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
  function badge(id) {
    const b = bestResult(id);
    if (!b) return `<span class="chip none">Тапсырылмаған</span>`;
    const p = pct(b.score, b.max);
    return `<span class="chip ${p >= 80 ? "ok" : p >= 50 ? "mid" : "bad"}">Үздік: ${b.score}/${b.max}</span>`;
  }
  const logo = `<a class="logo" href="#/"><span class="logo-mark">GEO</span><span class="logo-word">tanu</span></a>`;
  function shell(inner, back) {
    return `<header class="top">${back ? `<a class="back" href="${back}" aria-label="Артқа">←</a>` : ""}${logo}
      <nav class="nav"><a href="#/topics">Тақырыптар</a><a href="#/mocks">Айлық тесттер</a><a href="#/mini">Мини тапсырмалар</a><a href="#/maps">Карта</a><a href="#/mistakes">Қателер</a></nav></header>
      <main class="wrap">${inner}</main>`;
  }
  const h1 = (a, b) => `<h1 class="title">${a} <em>${b || ""}</em></h1>`;

  // ---------- Беттер ----------
  function viewHome() {
    const done = db.results.length, mist = Object.keys(db.mistakes).length;
    const qCount = Object.keys(QBYID).length;
    return shell(`
      <section class="hero">
        <p class="kicker">Географиядан ҰБТ-ға дайындық</p>
        <h1 class="hero-title">Картаны біл —<br><em>ҰБТ-ны жең</em></h1>
        <p class="lead">ҰБТ форматындағы айлық тесттер, картамен жұмыс және қатемен жұмыс. Телефоннан да ыңғайлы.</p>
        <div class="hero-cta"><a class="btn" href="#/mocks">Тест бастау</a><a class="btn ghost" href="#/topics">Тақырыптар</a></div>
      </section>
      <section class="grid4">
        <a class="tile" href="#/topics"><span class="tile-ic">📚</span><b>Тақырыптық тест</b><small>${TOPICS.length} тақырып</small></a>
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

  function viewTopics() {
    if (!TOPICS.length) return shell(`${h1("Тақырыптық", "тесттер")}
      <div class="card"><p>Тақырыптық тесттер жақында қосылады. Әзірге айлық тесттерді тапсырып көр.</p><a class="btn" href="#/mocks">Айлық тесттер</a></div>`, "#/");
    return shell(`${h1("Тақырыптық", "тесттер")}
      <div class="list">${TOPICS.map(t => `
        <a class="row" href="#/topic/${t.id}"><span class="row-ic">${t.icon || "📘"}</span>
          <span class="row-main"><b>${esc(t.title)}</b><small>${plural(t.tests.length, "тест")}</small></span><span class="row-go">›</span></a>`).join("")}
      </div>`, "#/");
  }

  function viewTopic(id) {
    const t = findTopic(id); if (!t) return viewNotFound();
    return shell(`${h1(esc(t.title))}
      <div class="list">${t.tests.map(x => `
        <a class="row" href="#/test/topic/${x.id}"><span class="row-main"><b>${esc(x.title)}${x.demo ? ' <span class="chip demo">демо</span>' : ""}</b>
          <small>${plural(x.questions.length, "сұрақ")}</small></span>${badge(x.id)}<span class="row-go">›</span></a>`).join("")}
      </div>`, "#/topics");
  }

  function viewMocks() {
    return shell(`${h1("Айлық", "тесттер")}
      <p class="muted">ҰБТ форматы: 40 тапсырма, 50 балл — 25 бір жауапты, 5 контекстік, 5 сәйкестендіру, 5 көп жауапты.</p>
      <div class="list">${MOCKS.map(x => `
        <a class="row" href="#/start/${x.id}"><span class="row-main"><b>${esc(x.title)}${x.demo ? ' <span class="chip demo">демо</span>' : ""}</b>
          <small>${plural(x.questions.length, "тапсырма")} · ${x.questions.reduce((s, q) => s + maxPoints(q), 0)} балл</small></span>${badge(x.id)}<span class="row-go">›</span></a>`).join("")}
      </div>`, "#/");
  }

  function viewStart(id) {
    const x = findMock(id); if (!x) return viewNotFound();
    const opts = [[0, "Уақытсыз"], [30, "30 мин"], [60, "60 мин"], [80, "80 мин"]];
    return shell(`${h1(esc(x.title))}
      <div class="card"><p>${plural(x.questions.length, "тапсырма")} · ${x.questions.reduce((s, q) => s + maxPoints(q), 0)} балл</p>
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
          <small>${plural(x.questions.length, "сұрақ")} · ${x.questions.reduce((s, q) => s + maxPoints(q), 0)} балл</small></span>${badge(x.id)}<span class="row-go">›</span></a>`).join("")}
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
    if (kind === "topic") { src = findTopicTest(id); back = "#/topics"; if (src) { const t = TOPICS.find(t => t.tests.includes(src)); back = `#/topic/${t.id}`; title = `${t.title} — ${src.title}`; } }
    else if (kind === "mini") { const [t, x] = findMiniTask(id); src = x; if (x) { back = `#/mini/${t.id}`; title = `${t.title} — ${x.title}`; } }
    else if (kind === "mock") { src = findMock(id); back = "#/mocks"; title = src && src.title; }
    else if (kind === "mistakes") {
      const qs = Object.keys(db.mistakes).map(k => QBYID[k]).filter(Boolean);
      if (!qs.length) return false;
      src = { id: "mistakes", questions: shuffle(qs) }; title = "Қатемен жұмыс"; back = "#/mistakes";
    }
    if (!src) return false;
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

  // ---------- Маршрутизатор ----------
  function render() {
    const parts = location.hash.replace(/^#\/?/, "").split("/");
    const [p0, p1, p2, p3] = parts;
    let html;
    if (p0 === "test") {
      // #/test/<kind>/<id>[/<минут>] — жаңа тест; ағымдағы тест болса, соны жалғастырамыз
      if (!(run && !run.done && run.kind === p1 && (run.id === p2 || p1 === "mistakes"))) {
        if (!startRun(p1, p2, p3)) { $app.innerHTML = viewNotFound(); return; }
      }
      html = viewRun();
    } else {
      if (run && !run.done && p0 !== "result") { stopTimer(); run = null; }
      if (p0 !== "map") mapRun = null;
      html = p0 === "" || p0 === undefined ? viewHome()
        : p0 === "topics" ? viewTopics() : p0 === "topic" ? viewTopic(p1)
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
    else if (act === "reset") { if (confirm("Барлық нәтиже мен қателер өшеді. Жалғастырасың ба?")) { db = { results: [], mistakes: {}, maps: {} }; save(); render(); } }
  });
  document.addEventListener("change", e => {
    const s = e.target.closest("[data-act=map-pick]"); if (!s) return;
    mapRun.picks[+s.dataset.k] = s.value; rerender();
  });
  window.addEventListener("beforeunload", e => { if (run && !run.done) { e.preventDefault(); e.returnValue = ""; } });
  window.addEventListener("hashchange", () => { render(); if (!location.hash.startsWith("#/test")) window.scrollTo(0, 0); });

  // Тестілеу үшін
  window.GEO = { scorePoints, maxPoints };
  render();
})();
