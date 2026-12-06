// Жергілікті режим (Firebase конфигі жоқ): тегін тест/тапсырма/картаны ДҰРЫС жауаппен тапсырып, толық балл шыққанын тексереді.
// Қатемен жұмыс: бір тестті қате тапсырып, қателер бөлімінде пайда болғанын, қайта шешкенде өшкенін тексереді.
// Премиум тапсырмалар — tools/test_cloud.sh (эмулятор).
// Қолданылуы (репо түбірінен, сайт localhost:8766-да ашық):  node tools/e2e.js [скриншот-папкасы]
const { chromium, devices } = require(require('child_process').execSync('npm root -g').toString().trim() + '/playwright');
const BASE = process.env.BASE || 'http://localhost:8766/';
const SHOTS = process.argv[2];
const fails = [];
const check = (cond, msg) => { if (!cond) fails.push(msg); };

async function answerAll(p, correct) {
  const qs = await p.evaluate(() => window.__run_qs());
  for (let i = 0; i < qs.length; i++) {
    if (i) await p.click(`.q-grid button >> nth=${i}`);
    const q = qs[i];
    if (q.type === 'match') {
      for (let k = 0; k < q.items.length; k++) {
        const j = correct ? q.items[k].answer : (q.items[k].answer + 1) % q.options.length;
        await p.click(`[data-act=pick-match][data-k="${k}"][data-j="${j}"]`);
      }
    } else {
      const pick = correct ? q.correct : [q.options.findIndex((_, j) => !q.correct.includes(j))];
      for (const j of pick) await p.click(`.opt[data-j="${j}"]`);
    }
  }
}
async function finish(p) {
  p.once('dialog', d => d.accept());
  await p.click('.test-top [data-act=finish]');
  await p.waitForSelector('.result-hero .big');
  return (await p.textContent('.result-hero .big')).trim();
}

(async () => {
  const b = await chromium.launch();
  const errs = [], bad = [];
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('response', r => { if (r.status() >= 400) bad.push(r.status() + ' ' + r.url()); });
  // Тест үшін ағымдағы сұрақтарды беретін ілмек (сайттың өз кодына әсер етпейді)
  await p.addInitScript(() => { window.__run_qs = () => JSON.parse(JSON.stringify(window.__lastQs || [])); });
  // Аккаунтсыз режим: Firebase конфигін өшіреміз (нағыз базаға тимейді)
  const CFG = require("fs").readFileSync(require("path").join(__dirname, "../js/config.js"), "utf8") + "\nwindow.GEO_CONFIG.firebase = null;";
  await ctx.route("**/js/config.js*", r => r.fulfill({ contentType: "application/javascript", body: CFG }));
  await p.goto(BASE);
  await p.evaluate(() => localStorage.clear());
  if (SHOTS) await p.screenshot({ path: SHOTS + '/home.png', fullPage: true });

  const data = await p.evaluate(() => ({
    topics: window.GEO_TOPICS.flatMap(t => (t.sections ? t.sections.flatMap(s => s.tests) : t.tests)).filter(x => !x.locked).map(x => ({ id: x.id, qs: x.questions })),
    mocks: window.GEO_MOCKS.filter(x => !x.locked).map(x => ({ id: x.id, qs: x.questions })),
    maps: window.GEO_MAPS.map(m => ({ id: m.id, zones: m.zones })),
    minis: (window.GEO_MINI || []).flatMap(t => t.tasks.filter(x => !x.locked).map(x => ({ id: x.id, qs: x.questions }))),
  }));
  const max = qs => qs.reduce((s, q) => s + (q.type === 'multi' ? 2 : q.type === 'match' ? q.items.length : 1), 0);

  async function runTest(hash, qs, correct) {
    await p.goto(BASE + hash); await p.waitForSelector('.q-card');
    await p.evaluate(qs => { window.__lastQs = qs; }, qs);
    await answerAll(p, correct);
    return finish(p);
  }

  for (const t of data.topics) {
    const r = await runTest(`#/test/topic/${t.id}`, t.qs, true);
    console.log('topic', t.id, r); check(r === `${max(t.qs)}/${max(t.qs)}`, `topic ${t.id}: ${r}`);
  }
  for (const t of data.minis) {
    const r = await runTest(`#/test/mini/${t.id}`, t.qs, true);
    console.log('mini', t.id, r); check(r === `${max(t.qs)}/${max(t.qs)}`, `mini ${t.id}: ${r}`);
  }
  for (const m of data.mocks) {
    await p.goto(BASE + `#/start/${m.id}`); await p.click('a[href$="/30"]'); await p.waitForSelector('#timer');
    await p.evaluate(qs => { window.__lastQs = qs; }, m.qs);
    await answerAll(p, true);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/mock-q.png', fullPage: true });
    const r = await finish(p);
    console.log('mock', m.id, r); check(r === `${max(m.qs)}/${max(m.qs)}`, `mock ${m.id}: ${r}`);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/result.png' });
  }

  // Қатемен жұмыс: бірінші тестті (тақырыптық болмаса — айлық) қате тапсырамыз
  const t0 = data.topics[0] || data.mocks[0];
  const r0 = await runTest(data.topics[0] ? `#/test/topic/${t0.id}` : `#/test/mock/${t0.id}/0`, t0.qs, false);
  console.log('wrong run', r0); check(r0.startsWith('0/'), `wrong run should be 0: ${r0}`);
  if (SHOTS) await p.screenshot({ path: SHOTS + '/review.png', fullPage: true });
  await p.goto(BASE + '#/mistakes');
  const cnt = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('geotanu_v1')).mistakes).length);
  check(cnt === t0.qs.length, `mistakes count ${cnt} != ${t0.qs.length}`);
  await p.click('a[href="#/test/mistakes/all"]'); await p.waitForSelector('.q-card');
  // Қатемен жұмыста сұрақтар араласады — ретін беттегі мәтін бойынша табамыз
  const mqs = await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('geotanu_v1')); return Object.keys(s.mistakes); });
  const all = data.topics.flatMap(t => t.qs.map((q, i) => ({ ...q, id: q.id || `${t.id}-q${i + 1}` }))).concat(data.mocks.flatMap(m => m.qs.map((q, i) => ({ ...q, id: q.id || `${m.id}-q${i + 1}` }))));
  const strip = s => s.replace(/<[^>]+>/g, '').trim();
  const shown = [];
  const n = await p.$$eval('.q-grid button', x => x.length);
  for (let i = 0; i < n; i++) {
    if (i) await p.click(`.q-grid button >> nth=${i}`);
    const text = (await p.textContent('.q-text')).trim();
    const opts = await p.$$eval('.opt span:last-child, .mo-list li', xs => xs.map(x => x.innerText.replace(/^[A-F]\s+/, '').trim()).join('|'));
    const hit = all.filter(q => mqs.includes(q.id) && strip(q.q) === text && q.options.map(strip).join('|') === opts);
    check(hit.length === 1, `mistakes: question ${i + 1} matched ${hit.length}`);
    shown.push(hit[0]);
  }
  await p.click('.q-grid button >> nth=0');
  await p.evaluate(qs => { window.__lastQs = qs; }, shown);
  await answerAll(p, true);
  const rm = await finish(p);
  console.log('mistakes run', rm);
  const cnt2 = await p.evaluate(() => Object.keys(JSON.parse(localStorage.getItem('geotanu_v1')).mistakes).length);
  check(cnt2 === 0, `mistakes after fix ${cnt2}`);

  // Карта
  for (const m of data.maps) {
    await p.goto(BASE + `#/map/${m.id}`); await p.waitForSelector('.map img');
    const nat = await p.$eval('.map img', i => i.naturalWidth); check(nat > 0, `map ${m.id} image not loaded`);
    for (let k = 0; k < m.zones.length; k++) await p.selectOption(`[data-act=map-pick][data-k="${k}"]`, m.zones[k].answer);
    await p.click('[data-act=map-check]');
    const r = (await p.textContent('.result-hero .big')).trim();
    console.log('map', m.id, r); check(r === `${m.zones.length}/${m.zones.length}`, `map ${m.id}: ${r}`);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/map.png', fullPage: true });
  }

  // Слайдтар: әр сыныптағы әр жинақтың барлық беті жүктеледі
  const slides = await p.evaluate(() => window.GEO_SLIDES || {});
  for (const [g, list] of Object.entries(slides)) {
    await p.goto(BASE + `#/topic/${g}/slides`); await p.waitForSelector('.slide-card');
    check((await p.$$('.slide-card')).length === list.length, `slides ${g}: cards`);
    for (const x of list) {
      if (x.locked) {   // аккаунтсыз режимде премиум жинақ жабық, беттері жария репода жоқ
        await p.goto(BASE + `#/slides/${x.id}`); await p.waitForSelector('.card.locked');
        check(!(await p.$('.slide img')), `slides ${x.id}: locked but shows pages`);
        continue;
      }
      await p.goto(BASE + `#/slides/${x.id}`); await p.waitForSelector('.slide img');
      await p.$$eval('.slide img', xs => xs.forEach(i => { i.loading = 'eager'; }));
      await p.waitForFunction(() => [...document.querySelectorAll('.slide img')].every(i => i.complete));
      const ok = await p.$$eval('.slide img', xs => xs.filter(i => i.naturalWidth > 0).length);
      check(ok === x.pages, `slides ${x.id}: ${ok}/${x.pages}`);
    }
    console.log('slides', g, list.length, 'OK');
    if (SHOTS) { await p.goto(BASE + `#/topic/${g}/slides`); await p.waitForTimeout(500); await p.screenshot({ path: SHOTS + '/slides.png', fullPage: true }); }
  }

  // Телефон көрінісі
  if (SHOTS) {
    const mctx = await b.newContext({ ...devices['iPhone 13'] });
    await mctx.route("**/js/config.js*", r => r.fulfill({ contentType: "application/javascript", body: CFG }));
    const mp = await mctx.newPage();
    mp.on('pageerror', e => errs.push('mobile: ' + e.message));
    await mp.goto(BASE); await mp.screenshot({ path: SHOTS + '/m-home.png', fullPage: true });
    await mp.goto(BASE + `#/test/mock/${data.mocks[0].id}/60`); await mp.waitForSelector('.q-card');
    await mp.click('.q-grid button >> nth=3'); await mp.screenshot({ path: SHOTS + '/m-context.png', fullPage: true });
    await mp.click('.q-grid button >> nth=5'); await mp.screenshot({ path: SHOTS + '/m-match.png', fullPage: true });
    await mp.goto(BASE + `#/map/${data.maps[0].id}`); await mp.waitForSelector('.map img'); await mp.screenshot({ path: SHOTS + '/m-map.png', fullPage: true });
    await mp.goto(BASE + '#/topic/g7'); await mp.waitForTimeout(400); await mp.screenshot({ path: SHOTS + '/m-g7.png' });
    await mp.goto(BASE + '#/topic/g7/slides'); await mp.waitForTimeout(800); await mp.screenshot({ path: SHOTS + '/m-slides.png' });
    await mp.goto(BASE + '#/slides/g7-s12'); await mp.waitForTimeout(1200); await mp.screenshot({ path: SHOTS + '/m-slide.png' });
  }
  console.log('errors', errs, 'bad', bad);
  console.log(fails.length ? 'FAIL\n' + fails.join('\n') : 'ALL OK');
  await b.close();
  process.exit(fails.length || errs.length || bad.length ? 1 : 0);
})();
