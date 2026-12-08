"""Сынып бойынша тақырыптық тесттер (.docx) → content/grade-<N>.js + img/tests/<testId>/*.

Қолданылуы (репо түбірінен):
    python3 -E tools/grade/build.py 7 content/sources/g7 .

Кіріс: s1.docx … s9.docx — мұғалімнің «7 сынып. N бөлім. <атауы>.docx» файлдары (атауы SECTIONS-та).
Файл ішіндегі формат:
  **N-тақырып: Атауы**            — жаңа тест (қалың тақырып)
  1. Сұрақ / A) … D) нұсқалар     — бір жауапты сұрақ
  кесте: 1 | 2 | … / А | В | …     — тақырып соңындағы жауап кілті
  «1,2. Ашық сұрақ» + «1,2: жауабы» — ашық сұрақ: автотексеру мүмкін емес, қосылмайды (есепте саны көрсетіледі)
"""
import io
import json
import os
import re
import sys

import docx
from docx.oxml.ns import qn
from docx.table import Table
from docx.text.paragraph import Paragraph

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "ailyq"))
from build import para_lines, save_image, norm  # noqa: E402  (айлық тест түрлендіргішінің көмекшілері)

SECTIONS = {
    7: {
        1: "Географиялық зерттеулер",
        2: "Зерттеу әдістері және картография",
        3: "Литосфера",
        4: "Атмосфера",
        5: "Гидросфера",
        6: "Биосфера. Табиғи кешендер",
        7: "Әлеуметтік география. Тарихи-мәдени аймақтар",
        8: "Экономикалық география",
        9: "Елтану және геосаясат",
    },
    8: {
        1: "Географиялық зерттеу әдістері",
        2: "Картография",
        3: "Литосфера",
        4: "Атмосфера",
        5: "Гидросфера",
        6: "Биосфера",
        7: "Әлеуметтік география",
        8: "Экономикалық география",
        9: "Елтану және саяси география",
    },
    9: {
        1: "Географиялық зерттеу әдістері",
        2: "Картография",
        3: "Қазақстанның литосферасы",
        4: "Қазақстанның атмосферасы",
        5: "Қазақстанның гидросферасы",
        6: "Қазақстанның биосферасы",
    },
    10: {
        1: "Географиялық зерттеу әдістері",
        2: "Картография",
        3: "Табиғатты пайдалану және геоэкология",
        4: "Геоэкономика",
        5: "Геосаясат",
        6: "Елтану",
        7: "Адамзаттың ғаламдық проблемалары",
    },
}
LAT = str.maketrans({"А": "A", "В": "B", "С": "C", "Д": "D", "Е": "E", "а": "A", "в": "B", "с": "C", "д": "D", "е": "E"})
RE_TOPIC = re.compile(r"^\s*([\d,\s\-–]+?)\s*[-–]?\s*тақырып\s*[:.]?\s*(.*)$", re.I)
# Қалың «54-Атауы» — «тақырып» сөзі жазылмай қалған тақырып
RE_TOPIC2 = re.compile(r"^\s*(\d{1,3})\s*-\s*([^\d\s].{3,})$")
RE_SKIPHEAD = re.compile(r"^\s*(география|\d+\s*[-–]?\s*сынып.*|[\dIVXІ]+\s*[-–]?\s*(бөлім|тарау).*|жауаптары?)\s*$", re.I)
RE_OPEN = re.compile(r"^\s*\d{1,3}\s*,\s*\d+\s*[.:)-]")
RE_Q = re.compile(r"^\s*(\d{1,3})\s*[.)]\s*(.+)$", re.S)
RE_OPT = re.compile(r"^\s*([A-EА-Е])\s*\)\s*(.*)$", re.S)
# Түзетулер: {(тест-id, файлдағы сұрақ нөмірі): {"key": "A"} | {"q": ...} | {"options": [...]}}
FIX = {
    # 10 сынып, 65-тақырып: файлдағы кілтте «F» (нұсқа жоқ). Мұғалімнің тапсырмасымен анықталды, 2026-12-02:
    ("g10-6-5", 2): {"key": "A"},   # «өмір сүру деңгейі» — анықтаманың өзі
    ("g10-6-5", 4): {"key": "A"},
    ("g10-6-5", 3): {"key": "B"},   # «елтану» — файлдағы кілтте D (география); мұғалім растады 2026-12-02   # 12,7% (оқулық бойынша; АҚШ ресми дерегі 2017 — 12,3%, 12,7% — 2016 ж.)
}
# Сұрақ/нұсқа мәтініндегі анық теру қателері (тест-id префиксі бойынша). Тек мәтін — кілт пен рет өзгермейді.
# 9 сынып 5-бөлім: Карта-база 01 баспасында табылған, мұғалім түзетуді сұрады 2026-12-08.
TEXT_FIX = {
    "g9-5-": [("Саырсу", "Сарысу"), ("уылдыырық", "уылдырық"), ("орнаалсқан", "орналасқан"), ("Баоқаш", "Балқаш"),
              ("Ондтар", "Ондатр"), ("трнасшегаралық", "трансшекаралық"), ("Қскемен", "Өскемен"), ("аықталған", "аяқталған"),
              ("кеілісімі", "келісімі"), ("кқлден", "көлден"), ("теңізініе", "теңізіне"), ("ішінлегі", "ішіндегі"),
              ("қолднау", "қолдану"), ("аралығынлағы", "аралығындағы"), ("Сілетітіеңіз", "Сілетітеңіз"),
              ("ағызыатындықтан", "ағызатындықтан"), ("аңғармаен", "аңғармен"), ("Алтайдыі", "Алтайдың"),
              ("егістітерін", "егістіктерін"), ("шегара", "шекара"), ("шекарасында дейін", "шекарасына дейін")],
}
_UP, _LO = "А-ЯӘҒҚҢӨҰҮҺІЁ", "а-яәғқңөұүһіё"


def fix_text(tid, s, cap=True):
    rules = next((v for k, v in TEXT_FIX.items() if tid.startswith(k)), None)
    if rules is None or not isinstance(s, str):
        return s
    for a, b in rules:
        s = s.replace(a, b)
    s = re.sub(r",(?=[^\s\d])", ", ", s)                                    # үтірден кейін бос орын
    s = re.sub(rf"(?<=[{_LO}])(?=[{_UP}][{_LO}])", " ", s)                  # «ҚазақстандағыЖетісу»
    s = re.sub(rf"\.(?=[{_UP}][{_LO}]{{2,}})", ". ", s)                      # «км.Торғай» (бас әріптер «Қ.И.» қалады)
    s = re.sub(rf"\b([{_UP}])([{_UP}])(?=[{_LO}]{{2,}})", lambda m: m[1] + m[2].lower(), s)  # «ТОрғай»
    s = re.sub(r"\s+", " ", s).strip()
    return s[:1].upper() + s[1:] if cap else s


# Тақырып атауын тазарту (екі тақырып біріктірілген, теру қатесі)
def clean_title(t):
    t = re.sub(r"\s*,?\s*\d+\s*-\s*тақырып\s*:\s*", ". ", t)
    t = re.sub(r"^\s*1\.\s*", "", t)
    t = re.sub(r"\s+2\.\s*", ". ", t)
    t = t.replace("Дүниеж.зі", "Дүниежүзі").replace("метерологиялық", "метеорологиялық").replace("ресурстады", "ресурстарды")
    t = re.sub(r":(?=\S)", ": ", t)
    t = re.sub(r"\.(?=\S)", ". ", t)
    t = re.sub(r"\s*,\s*\.", ".", t)
    t = re.sub(r"\s{2,}", " ", t).strip(" .,:;-–")
    for a, b in [("мәселелрі", "мәселелері"), ("Шаруашлық", "Шаруашылық"), ("Дұниежүзі", "Дүниежүзі"), ("стратегиядары", "стратегиялары"),
                 ("Республикасныың", "Республикасының"), ("обьект", "объект"), ("субьект", "субъект"), ("геоэколгия", "геоэкология")]:
        t = t.replace(a, b)
    return t[0].upper() + t[1:]



def is_bold_line(p_el):
    runs = [r for r in p_el.iter(qn("w:r")) if "".join(t.text or "" for t in r.iter(qn("w:t"))).strip()]
    if not runs:
        return False
    def bold(r):
        rpr = r.find(qn("w:rPr"))
        b = rpr is not None and rpr.find(qn("w:b")) is not None
        if b:
            v = rpr.find(qn("w:b")).get(qn("w:val"))
            return v not in ("0", "false")
        return False
    return all(bold(r) for r in runs)


def parse_section(path, warn):
    d = docx.Document(path)
    topics, cur, q = [], None, None
    pending_imgs, open_count = [], 0
    in_open_answer = False

    def new_topic(title):
        nonlocal cur, q
        if cur is not None and not cur["qs"]:        # бос тақырып тақырыбы — келесісімен біріктіреміз
            cur["title"] = f"{cur['title']}. {title}"
            q = None
            return
        cur = {"title": title, "qs": [], "key": None}
        topics.append(cur)
        q = None

    for el in d.element.body.iterchildren():
        if el.tag == qn("w:tbl"):
            rows = [[norm(c.text) for c in r.cells] for r in Table(el, d).rows]
            if len(rows) >= 2 and cur is not None:
                key = {}
                for i in range(0, len(rows) - 1, 2):
                    for n, a in zip(rows[i], rows[i + 1]):
                        if n.isdigit() and a:
                            key[int(n)] = a.translate(LAT).upper().replace(" ", "")
                if cur["key"]:
                    warn(f"«{cur['title'][:40]}»: екінші жауап кестесі — біріктірілді")
                    cur["key"].update(key)
                else:
                    cur["key"] = key
            q = None
            continue
        if el.tag != qn("w:p"):
            continue
        bold = is_bold_line(el)
        for raw, imgs in para_lines(d, el):
            t = norm(raw)
            # Қалың емес, бірақ «N-тақырып: …» — бұл да тақырып (9 сынып, 5-бөлім)
            hb = (bold or bool(t and RE_TOPIC.match(t) and not RE_Q.match(t)) or bool(t and t.isupper() and len(t) > 4 and not RE_OPT.match(raw))
                  or bool(t and RE_TOPIC2.match(t) and len(t) > 15 and cur is not None and cur["qs"] and (q is None or q["options"])))   # «30-Атауы» — сұрақтардан кейін
            if hb and t:
                if RE_SKIPHEAD.match(t):               # «8-сынып…», «4-бөлім: …» — тест емес
                    continue
                m = RE_TOPIC.match(t) or RE_TOPIC2.match(t)
                if m:
                    new_topic(norm(m.group(2)).strip(" :.,") or f"{m.group(1).strip()}-тақырып")
                    in_open_answer = False
                    continue
                if RE_SKIPHEAD.match(t):
                    continue
                if cur is not None and not cur["qs"]:      # тақырып атауының жалғасы
                    cur["title"] = (cur["title"] + " " + t).strip()
                    continue
                if not re.search(r"\d", t):               # бөлім ішіндегі қалың тараушасы — тест емес
                    continue
                warn(f"түсініксіз қалың жол: {t[:60]}")
                continue
            if not t and not imgs:
                continue
            if RE_OPEN.match(t):              # ашық сұрақ не оның жауабы
                if re.match(r"^\s*\d{1,3}\s*,\s*\d+\s*\.", t):
                    open_count += 1
                in_open_answer = True
                q = None
                continue
            if set(t) <= set("_ ."):          # жауап жазатын сызық (не сурет алдындағы нүкте)
                if imgs and q is not None and not q["options"]:
                    q["imgs"].extend(imgs)
                elif imgs:
                    pending_imgs.extend(imgs)
                continue
            m = RE_Q.match(t)
            if not m and cur is not None and ((q is not None and q["options"]) or not cur["qs"]):
                g = re.match(r"^\s*(\d{1,3})(?=[^\d\s.,)])(.+)$", t)   # «27Ылғалды…», «1Өтпелі…» — нүкте түсіп қалған
                if g and int(g.group(1)) == ((q["num"] + 1) if (q is not None and cur["qs"]) else 1):
                    m = g
            if m and not RE_OPT.match(t) and cur is not None:
                q = {"num": int(m.group(1)), "q": norm(m.group(2)), "options": [], "imgs": list(pending_imgs) + list(imgs)}
                pending_imgs = []
                cur["qs"].append(q)
                in_open_answer = False
                continue
            mo = RE_OPT.match(raw)
            if mo and q is not None:
                q["options"].append(norm(mo.group(2)))
                continue
            if imgs and q is not None and not q["options"]:
                q["imgs"].extend(imgs)
                continue
            if imgs:
                pending_imgs.extend(imgs)
                continue
            if in_open_answer:                # ашық сұрақтың қосымша жолдары
                continue
            if q is not None and not q["options"]:
                q["q"] += " " + t
                continue
            if cur is None:
                continue
            warn(f"«{cur['title'][:30]}» — түсініксіз жол: {t[:60]}")
    return topics, open_count


def build(grade, src, repo):
    titles = SECTIONS[grade]
    out_sections, total_q, report = [], 0, []
    for s in sorted(titles):
        warns = []
        topics, nopen = parse_section(os.path.join(src, f"s{s}.docx"), warns.append)
        tests = []
        for ti, tp in enumerate(t for t in topics if t["qs"]):
            tid = f"g{grade}-{s}-{ti + 1}"
            imgdir = os.path.join(repo, "img", "tests", tid)
            if os.path.isdir(imgdir):
                for f in os.listdir(imgdir):
                    os.remove(os.path.join(imgdir, f))
            key = tp["key"] or {}
            if not key:
                warns.append(f"«{tp['title'][:40]}»: жауап кестесі жоқ")
            qs = []
            # Қайталанған нөмір: «1, 1, 3» → екіншісі 2 (кілтте бар); «23, 23, 24» → кілттегі жауап кейінгісіне, алдыңғысы алынады
            fixed = []
            for i, q in enumerate(tp["qs"]):
                if fixed and q["num"] == fixed[-1]["num"]:
                    nxt = tp["qs"][i + 1]["num"] if i + 1 < len(tp["qs"]) else None
                    if nxt == q["num"] + 2 or (nxt is None and (q["num"] + 1) in key):
                        warns.append(f"«{tp['title'][:30]}»: екінші №{q['num']} → №{q['num'] + 1} (нөмірі қате жазылған)")
                        q = {**q, "num": q["num"] + 1}
                    else:
                        warns.append(f"«{tp['title'][:30]}»: №{q['num']} екі рет; кілттегі жауап кейінгісіне сай келеді — алдыңғысы алынды: «{fixed[-1]['q'][:60]}»")
                        fixed.pop()
                fixed.append(q)
            tp["qs"] = fixed
            nums = [q["num"] for q in tp["qs"]]
            if nums != list(range(1, len(nums) + 1)):
                warns.append(f"«{tp['title'][:40]}»: нөмірлер ретсіз {nums}")
            for i, q in enumerate(tp["qs"]):
                fx = FIX.get((tid, q["num"]), {})
                k = fx.get("key", key.get(q["num"], ""))
                opts = fx.get("options", q["options"])
                idx = ["ABCDE".find(ch) for ch in k]
                if not k or any(j < 0 or j >= len(opts) for j in idx):
                    warns.append(f"«{tp['title'][:30]}» {q['num']}: жауап «{k}» танылмады ({len(opts)} нұсқа) — алынып тасталды")
                    continue
                if len(opts) != 4:
                    warns.append(f"«{tp['title'][:30]}» {q['num']}: {len(opts)} нұсқа")
                item = {"id": f"{tid}-q{len(qs) + 1}", "type": "multi" if len(set(idx)) > 1 else "single",
                        "q": fix_text(tid, fx.get("q", q["q"])), "options": [fix_text(tid, o, cap=False) for o in opts],
                        "correct": sorted(set(idx))}
                imgs = []
                for j, (blob, ext) in enumerate(q["imgs"]):
                    os.makedirs(imgdir, exist_ok=True)
                    p = save_image(blob, ext, os.path.join(imgdir, f"q{len(qs) + 1}" + (f"_{j + 1}" if j else "")), warns.append)
                    imgs.append(os.path.relpath(p, repo))
                if imgs:
                    item["img"] = imgs
                qs.append(item)
            extra = sorted(set(key) - set(nums))
            if extra:
                warns.append(f"«{tp['title'][:40]}»: кілтте артық нөмірлер {extra}")
            title = clean_title(tp["title"])
            tests.append({"id": tid, "title": title, "questions": qs})
            total_q += len(qs)
        out_sections.append({"id": f"g{grade}-{s}", "title": f"{s}-бөлім. {titles[s]}", "tests": tests})
        print(f"{s}-бөлім «{titles[s]}»: {len(tests)} тест, {sum(len(t['questions']) for t in tests)} сұрақ"
              + (f", ашық сұрақ (қосылмады): {nopen}" if nopen else ""))
        for t in tests:
            print(f"     · {t['title'][:70]} — {len(t['questions'])}")
        for w in warns:
            print("   !", w)
    data = {"id": f"g{grade}", "title": f"{grade} сынып", "icon": "🎒", "sections": out_sections}
    js = ("// АВТОМАТТЫ ЖАСАЛҒАН: tools/grade/build.py — қолмен өзгертпе (түзету — FIX).\n"
          f"// Дереккөз: мұғалімнің «{grade} сынып. N бөлім» .docx файлдары.\n"
          "window.GEO_TOPICS = (window.GEO_TOPICS || []).concat([" + json.dumps(data, ensure_ascii=False) + "]);\n")
    open(os.path.join(repo, "content", f"grade-{grade}.js"), "w", encoding="utf-8").write(js)
    print(f"\nБарлығы: {total_q} сұрақ → content/grade-{grade}.js")


if __name__ == "__main__":
    build(int(sys.argv[1]), sys.argv[2], sys.argv[3])
