"""Тақырыптық тесттер: мұғалімнің «Бөлім тесттер» .docx файлдары → content/topical.js
   python3 -E tools/topical/build.py content/sources/topical .
Дұрыс жауап — қызыл түспен (FB0007) немесе бояумен (highlight) белгіленген нұсқа.
7-файл ретінде «7. КАРТОГРАФИЯ — онлайнға.docx» алынған: түпнұсқада жауап белгіленбеген, мәтіні бірдей. Бір сұрақта бірнеше қызыл нұсқа → multi.
Кілт түзетулері (мұғалім растаған) — FIX.  Есеп: content/sources/topical/report.txt"""
import sys, os, re, json, math
import docx

TOPICS = [  # (файл, id, атауы, белгі)
    ("t01", "tt-lito", "Литосфера", "🏔️"),
    ("t02", "tt-atm", "Атмосфера", "🌤️"),
    ("t03", "tt-hydro", "Гидросфера", "🌊"),
    ("t04", "tt-bio", "Биосфера", "🌿"),
    ("t05", "tt-phys-m", "Физикалық география (көп жауапты)", "🧭"),
    ("t06", "tt-method", "Зерттеу әдістері", "🔬"),
    ("t07", "tt-carto", "Картография", "🗺️"),
    ("t08", "tt-geoeco", "Табиғатты пайдалану және геоэкология", "♻️"),
    ("t09", "tt-kz-oro", "Қазақстанның орографиясы", "⛰️"),
    ("t10", "tt-kz-geol", "Қазақстанның геологиясы", "🪨"),
    ("t11", "tt-kz-min", "Қазақстанның минералды ресурстары", "⛏️"),
    ("t12", "tt-econ", "Геоэкономика", "🏭"),
    ("t13", "tt-econ-m", "Геоэкономика (көп жауапты)", "🏭"),
    ("t14", "tt-pol", "Геосаясат", "🌐"),
    ("t15", "tt-pol-m", "Геосаясат (көп жауапты)", "🌐"),
    ("t16", "tt-elt", "Елтану", "🏳️"),
    ("t17", "tt-elt-m", "Елтану (көп жауапты)", "🏳️"),
    ("t18", "tt-global", "Ғаламдық мәселелер", "🌍"),
]
PART = 20          # бір тесттегі сұрақтың шамамен саны
RED = {"FB0007"}
# ("tt-bio", файлдағы нөмір): {"correct": [2]} / {"skip": True} / {"q": "..."} / {"opt": {3: "..."}}
FIX = {
    # жол ауысқанда сөз келесі сұраққа ауысып кеткен (файлда «52\nбойынша 136.», «100 млн\nұлт араздығы 16.»)
    ("tt-elt", 135): {"opt": {3: "52"}},
    ("tt-global", 15): {"opt": {3: "100 млн"}},
    # файлда жауап белгіленбеген / екеуі қызыл — мұғалім ұсынысты растады 2026-12-06
    ("tt-kz-oro", 42): {"correct": [2]},     # Батыс Сібір ойпаты
    ("tt-kz-oro", 148): {"correct": [0]},    # 3000 км
    ("tt-kz-min", 13): {"correct": [2]},     # мыс, қорғасын, мырыш, алюминий, магний
    ("tt-kz-min", 109): {"correct": [3]},    # Балқаш, Жезқазған (файлда C да қызыл)
    ("tt-econ", 83): {"correct": [2]},       # барлығы дұрыс
    ("tt-econ-m", 54): {"correct": [1, 2]},  # Возняк, Джобс
    ("tt-econ-m", 55): {"correct": [0, 2]},  # Үндістан, Қытай
    ("tt-global", 16): {"q": "XX ғасырда аймақтық жанжалдар, жеке елдердің азамат соғысы, ұлт араздығы шамамен қанша адамның өмірін алған"},
}
WATERMARK = re.compile(r"@kzgeography[^\n]*?курсы(?: *8 *747 *533 *75 *70)?|8 *747 *533 *75 *70")
LAT = {"A": "A", "B": "B", "C": "C", "D": "D", "E": "E", "F": "F", "А": "A", "В": "B", "С": "C", "Е": "E", "Д": "D"}
ORDER = "ABCDEF"

def chars(path):
    """Барлық мәтін бір жол: (символ, қызыл ма)"""
    out = []
    for p in docx.Document(path).paragraphs:
        for r in p.runs:
            red = (r.font.color is not None and r.font.color.type is not None and str(r.font.color.rgb) in RED) \
                or bool(r.font.highlight_color)   # 7-файл («онлайнға» нұсқасы): жауап — түспен бояу
            t = r.text.replace("\t", " ").replace("\xa0", " ")
            t = t.replace("\v", "\n")
            out += [(c, red) for c in t]
        out.append(("\n", False))
    s = "".join(c for c, _ in out)
    for m in WATERMARK.finditer(s):           # бөтен курс жарнамасы — алып тастаймыз
        out[m.start()] = ("\n", False)       # орнына жол үзілісі: жабысқан «92.» жол басына шығады
        for i in range(m.start() + 1, m.end()):
            out[i] = ("\x00", False)
    return [(c, r) for c, r in out if c != "\x00"]

def text(seg):
    t = re.sub(r"\s+", " ", "".join(c for c, _ in seg)).strip()
    t = re.sub(r"(\d)0 ?([СC])(?=\W|$)", r"\1°\2", t)       # «-710C» → «-71°C» (файлда градус «0» болып терілген)
    t = re.sub(r"(\d ?(?:млн |мың )?к?м)2(?=\W|$)", r"\1²", t)
    t = re.sub(r"(\d ?(?:млн |мың |млрд )?к?м)3(?=\W|$)", r"\1³", t)
    return t

def redness(seg):
    letters = [r for c, r in seg if c.isalnum()]
    return sum(letters) / len(letters) if letters else 0

OPT = re.compile(r"([A-FАВСЕД])\s*[.)]")
NUM = re.compile(r"(\d{1,3})\s*[.)]")

HEAD = re.compile(r"\n[ \t]*((?:[^\W\d][\w-]*\s+){0,2}?)(\d{1,3})(\s*[.)]|\s+(?=\S))")

def parse(path, multi):
    cs = chars(path)
    s = "".join(c for c, _ in cs)
    last = "F" if multi else "D"
    warn = []
    m = re.search(r"(?:^|\n)\s*1\s*[.)]", s)
    if not m:
        return [], ["1-сұрақ табылмады"]
    heads = [(m.start(), m.end(), 1, "")]
    while True:
        st, body, n, _ = heads[-1]
        ms = list(markers(s, body, len(s)))
        if len(ms) < 2:
            break
        after_b = ms[1][2]
        full = [x for x in ms if x[0] == last]
        after_last = full[0][2] if full else None
        nxt = None
        # 1) жол басында «n+1.» — B-дан кейін кез келген жерде (3 нұсқалы сұрақтар үшін де)
        # 2) соңғы нұсқадан кейін: жол басы «N.» (нөмір қате болса да), «N» нүктесіз (n+1…n+3),
        #    1–2 артық сөзден кейінгі «N.» (n+1…n+2), не мәтінге жабысқан «n+1.»
        for h in HEAD.finditer(s, body - 1):
            pre, num, dot = h.group(1), int(h.group(2)), h.group(3).strip()
            exact = not pre and dot and num == n + 1
            if h.start() < after_b - 1 and not exact:
                continue
            if exact or (after_last is not None and h.start() >= after_last and (
                    (not pre and dot) or (not pre and not dot and n < num <= n + 3) or (pre and dot and n < num <= n + 2))):
                nxt = (h.start(1) + len(pre), h.end(), num, pre.strip())
                break
        g = None
        if after_last is not None:
            g = re.compile(r"(?<=[^\W\d])" + str(n + 1) + r"\.\s").search(s, after_last)
        if g and (nxt is None or g.start() < nxt[0]):
            nxt = (g.start(), g.end(), n + 1, "")
        if not nxt:
            break
        heads.append(nxt)
    qs, prev_tail = [], {}
    for j, h in enumerate(heads):
        end = heads[j + 1][0] if j + 1 < len(heads) else len(s)
        q = split_q(cs, s, h[1], end)
        q["n"] = h[2]
        if h[3]:
            prev_tail[j - 1] = h[3]
        qs.append(q)
    for j in range(1, len(qs)):   # сұрақ мәтіні нұсқаларынан КЕЙІН жазылған (05-файл, 65)
        if not qs[j]["options"] and qs[j - 1].get("orphan"):
            qs[j].update(qs[j - 1]["orphan"])
            qs[j].setdefault("notes", []).append("ТЕКСЕР: файлда сұрақ мәтіні нұсқаларынан кейін тұр — біріктірілді")
            qs[j - 1]["orphan"] = None
    for j, q in enumerate(qs):
        if q.get("orphan"):
            q.setdefault("notes", []).append("соңынан мәтінсіз нұсқалар тұр — алынбады")
    for j, t in prev_tail.items():   # нөмір алдындағы сөз — алдыңғы сұрақтың соңғы нұсқасының жалғасы
        qs[j].setdefault("notes", []).append(f"ТЕКСЕР: соңғы нұсқа «{qs[j]['options'][-1][-40:]}»")
    return qs, warn

def find_opts_end(s, frm):
    """A, B нұсқалары табылған жерді қайтарады (келесі сұрақ одан кейін ғана)"""
    ms = list(markers(s, frm, len(s), limit=2))
    return ms[-1][1] if len(ms) == 2 else len(s)

def markers(s, frm, to, limit=6):
    ms = list(_markers(s, frm, to, limit, 0))
    if not ms or (len(ms) < 3 and limit > 2):
        alt = list(_markers(s, frm, to, limit, 1))     # файлда A нұсқасы түсіп қалған
        if len(alt) > len(ms):
            return alt
    return ms

def _markers(s, frm, to, limit, want):
    """A., B., C. ... ретімен: жол басында, немесе мәтінге жабысқан, алдыңғы нұсқа мәтіні бос емес"""
    last_end, found = None, 0
    for m in OPT.finditer(s, frm, to):
        if want >= len(ORDER) or found >= limit:
            break
        L = LAT[m.group(1)]
        if L != ORDER[want]:
            continue
        pre = s[m.start() - 1] if m.start() > 0 else "\n"
        nxt = s[m.end():m.end() + 1]
        glued = pre not in " \n" and (m.group(1) in "ABCDEF" and not pre.isupper() or pre.islower())
        ok = pre == "\n" or (pre == " " and nxt == " ") or glued
        if want == 0 and pre not in "\n ?:" and not glued:
            ok = False
        if not ok:
            continue
        if last_end is not None and not s[last_end:m.start()].strip():
            continue   # алдыңғы нұсқа бос — бұл инициал (В.Вернадский)
        yield (L, m.start(), m.end())
        last_end, want, found = m.end(), want + 1, found + 1

def split_q(cs, s, frm, to):
    ms = list(markers(s, frm, to))
    if not ms:
        return {"q": text(cs[frm:to]), "options": [], "red": []}
    qtext = text(cs[frm:ms[0][1]]).lstrip(".) ")
    opts, red, notes, orphan_q = [], [], [], None
    for j, (L, a, b) in enumerate(ms):
        e = ms[j + 1][1] if j + 1 < len(ms) else to
        if j + 1 == len(ms):
            orphan = re.compile(r"\n\s*[AА]\s*[.)]").search(s, b, to)
            if orphan:
                e = orphan.start()
                sub = split_q(cs, s, orphan.start(), to)
                orphan_q = {"options": sub["options"], "red": sub["red"]}
        seg = cs[b:e]
        opts.append(text(seg))
        red.append(redness(seg))
    return {"q": qtext, "options": opts, "red": red, "notes": notes, "orphan": orphan_q}

def main(src, root):
    out, rep = [], []
    total = 0
    for f, tid, title, icon in TOPICS:
        multi_file = tid.endswith("-m")
        qs, warn = parse(os.path.join(src, f + ".docx"), multi_file)
        good = []
        nums = [q["n"] for q in qs]
        rep.append(f"\n=== {f} {title}: {len(qs)} сұрақ табылды (нөмірлер {nums[0] if nums else '-'}…{nums[-1] if nums else '-'})")
        seen = set()
        for q in qs:
            n = q["n"]
            if n in seen: rep.append(f"  {n}: нөмір қайталанады")
            seen.add(n)
            fx = FIX.get((tid, n), {})
            if fx.get("skip"):
                rep.append(f"  {n}: FIX бойынша алынды"); continue
            if "q" in fx: q["q"] = fx["q"]
            for i, t in fx.get("opt", {}).items(): q["options"][i] = t
            q["notes"] = [x for x in q.get("notes", []) if not ("opt" in fx and x.startswith("ТЕКСЕР"))]
            corr = [i for i, r in enumerate(q["red"]) if r >= 0.5]
            part = [i for i, r in enumerate(q["red"]) if 0 < r < 0.5]
            if "correct" in fx: corr = fx["correct"]
            no = len(q["options"])
            prob = list(q.get("notes", []))
            if not corr: prob.append("қызыл жауап жоқ")
            if part and "correct" not in fx: prob.append(f"жартылай қызыл: {[ORDER[i] for i in part]}")
            if multi_file and no != 6: prob.append(f"{no} нұсқа")
            if not multi_file and no not in (4, 5): prob.append(f"{no} нұсқа")
            if not multi_file and len(corr) > 1: prob.append(f"бірнеше қызыл {[ORDER[i] for i in corr]}")
            if multi_file and len(corr) > 3: prob.append(f"{len(corr)} дұрыс")
            if any(not o for o in q["options"]): prob.append("бос нұсқа")
            if any(len(o) > 140 for o in q["options"]): prob.append("ұзын нұсқа (тақырып жабысқан болуы мүмкін)")
            if len(q["q"]) < 3: prob.append("сұрақ мәтіні бос")
            if prob:
                rep.append(f"  {n}: {'; '.join(prob)} | {q['q'][:70]} | {q['options']}")
                if not corr or (not multi_file and len(corr) > 1) or no < 3 or "бос нұсқа" in prob or len(q["q"]) < 3:
                    continue  # жарияламаймыз
            typ = "multi" if (multi_file or len(corr) > 1) else "single"
            good.append({"type": typ, "q": q["q"], "options": q["options"], "correct": corr, "src": n})
        k = max(1, math.ceil(len(good) / PART))
        size = math.ceil(len(good) / k)
        tests = []
        for p in range(k):
            chunk = good[p * size:(p + 1) * size]
            if not chunk: continue
            a, b = chunk[0]["src"], chunk[-1]["src"]
            qq = [{x: v for x, v in c.items() if x != "src"} for c in chunk]
            tests.append({"id": f"{tid}-{p + 1}", "title": f"{p + 1}-бөлік", "questions": qq})
        rep.append(f"  → сайтқа: {len(good)} сұрақ, {k} тест")
        total += len(good)
        out.append({"id": tid, "title": title, "icon": icon, "tests": tests})
    js = ("// АВТОМАТТЫ ЖАСАЛҒАН: tools/topical/build.py — қолмен өзгертпе (түзету — FIX).\n"
          "// Дереккөз: мұғалімнің «Бөлім тесттер» .docx файлдары.\n"
          "window.GEO_TOPICS = (window.GEO_TOPICS || []).concat(" + json.dumps(out, ensure_ascii=False) + ");\n")
    open(os.path.join(root, "content", "topical.js"), "w").write(js)
    open(os.path.join(src, "report.txt"), "w").write("\n".join(rep) + f"\n\nБАРЛЫҒЫ: {total}\n")
    print("\n".join(l for l in rep if l.startswith("\n===") or "→" in l), f"\nБАРЛЫҒЫ: {total}")

if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
