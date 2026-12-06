// Толық мазмұннан (content/, git-ке кірмейді) сайттың жария нұсқасын жинайды.
//   node tools/build_public.js
// Нәтиже:
//   js/data/ailyq.js, js/data/mini.js — тегін тапсырмалар толық, премиумдары тек «қабық» (атауы, сұрақ саны, балл)
//   content/premium.json              — премиум тапсырмалардың толық сұрақтары; мұғалім кабинетінен Firestore-ға жүктеледі
// Қай тапсырма тегін — tools/free.json.
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, "..");
const C = p => path.join(ROOT, "content", p);
const FREE = JSON.parse(fs.readFileSync(path.join(__dirname, "free.json"), "utf8"));

global.window = { GEO_MOCKS: [], GEO_MINI: [], GEO_TOPICS: [] };
const load = f => { const code = fs.readFileSync(C(f), "utf8"); new Function("window", code)(global.window); };
load("ailyq.js");
const miniFiles = fs.readdirSync(path.join(ROOT, "content")).filter(f => /^mini.*\.js$/.test(f))
  .sort((a, b) => (a === "mini.js" ? -1 : b === "mini.js" ? 1 : 0));
const order = FREE.miniOrder;
miniFiles.forEach(load);
fs.readdirSync(path.join(ROOT, "content")).filter(f => /^grade-\d+\.js$/.test(f)).sort((a, b) => parseInt(a.slice(6)) - parseInt(b.slice(6))).forEach(load);
if (fs.existsSync(C("topical.js"))) load("topical.js");   // «Тақырыптық тесттер» (бөлімсіз, tests тізімі)
const MINI = window.GEO_MINI.slice().sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));

const maxPoints = q => (q.type === "multi" ? 2 : q.type === "match" ? q.items.length : 1);
const withIds = x => ({ ...x, questions: x.questions.map((q, i) => ({ id: `${x.id}-q${i + 1}`, ...q })) });
const premium = [];
function split(x, kind, free) {
  x = withIds(x);
  if (free) return x;
  premium.push({ id: x.id, kind, questions: x.questions });
  const { questions, ...meta } = x;
  return { ...meta, locked: true, qn: questions.length, max: questions.reduce((s, q) => s + maxPoints(q), 0) };
}

const mocks = window.GEO_MOCKS.map(x => split(x, "mock", FREE.mocks.includes(x.id)));
// Тақырыптық: әр бөлімнің алғашқы topicFirstN тесті тегін
const isFree = (x, i) => i < (FREE.topicFirstN ?? 1) || (FREE.topics || []).includes(x.id);
const topics = window.GEO_TOPICS.map(t => t.sections
  ? { ...t, sections: t.sections.map(sec => ({ ...sec, tests: sec.tests.map((x, i) => split(x, "topic", isFree(x, i))) })) }
  : { ...t, tests: t.tests.map((x, i) => split(x, "topic", isFree(x, i))) });
const minis = MINI.map(t => ({ ...t, tasks: t.tasks.map((x, i) => split(x, "mini", i < FREE.miniFirstN || FREE.mini.includes(x.id))) }));

const head = "// АВТОМАТТЫ ЖАСАЛҒАН: tools/build_public.js (дереккөзі content/ — git-ке кірмейді). Қолмен өзгертпе.\n";
fs.writeFileSync(path.join(ROOT, "js/data/ailyq.js"), head + "window.GEO_MOCKS = (window.GEO_MOCKS || []).concat(" + JSON.stringify(mocks) + ");\n");
fs.writeFileSync(path.join(ROOT, "js/data/topics.js"), head + "window.GEO_TOPICS = " + JSON.stringify(topics) + ";\n");
fs.writeFileSync(path.join(ROOT, "js/data/mini.js"), head + "window.GEO_MINI = " + JSON.stringify(minis) + ";\n");
// Слайдтардың премиум бөліктері (tools/slides/build.py жасайды)
const slideItems = fs.existsSync(C("slides-premium.json")) ? JSON.parse(fs.readFileSync(C("slides-premium.json"), "utf8")).items : [];
fs.writeFileSync(C("premium.json"), JSON.stringify({ built: new Date().toISOString(), items: premium.concat(slideItems) }));
const cnt = (arr, f) => arr.filter(f).length;
console.log(`Айлық тесттер: ${cnt(mocks, x => !x.locked)} тегін, ${cnt(mocks, x => x.locked)} премиум`);
console.log(`Мини: ${minis.reduce((s, t) => s + cnt(t.tasks, x => !x.locked), 0)} тегін, ${minis.reduce((s, t) => s + cnt(t.tasks, x => x.locked), 0)} премиум`);
const tt = topics.flatMap(t => (t.sections ? t.sections.flatMap(s => s.tests) : t.tests));
console.log(`Тақырыптық: ${cnt(tt, x => !x.locked)} тегін, ${cnt(tt, x => x.locked)} премиум`);
console.log(`Слайдтар: ${slideItems.length} премиум бөлік`);
console.log(`content/premium.json: ${premium.length} тапсырма + ${slideItems.length} слайд бөлігі, ${(fs.statSync(C("premium.json")).size / 1024).toFixed(0)} KB`);
