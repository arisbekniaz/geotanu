"""«Айлық тесттер» (.docx) → content/ailyq.js (толық, git-ке кірмейді; жариялау — tools/build_public.js) + img/tests/ailyq-N/*.

Қолданылуы (репо түбірінен):
    python3 -E tools/ailyq/build.py tools/sources/ailyq .

Кіріс: a1.docx … a10.docx (мұғалімнің «Айлық тесттер N.docx») және answers.docx («ЖАУАПТАРЫ АЙЛЫҚ ТЕСТТЕР»).
Құрылым (ҰБТ форматы): 1–25 бір жауапты, 26–30 контекстік, 31–35 сәйкестендіру (2 жұп), 36–40 көп жауапты.
Дұрыс жауап — answers.docx кестесінен. Қосымша тексеріс: файлдарда дұрыс нұсқадан кейін көбіне артық бос орын
тұрады — кілтпен сәйкес келмесе, ескерту шығады (мұғалім тексеруі үшін).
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

try:
    from PIL import Image
except ImportError:  # pragma: no cover
    Image = None

N_VARIANTS = 10
LAT = str.maketrans({"А": "A", "В": "B", "С": "C", "Д": "D", "Е": "E", "Ғ": "F", "Ф": "F", "а": "A", "в": "B", "с": "C", "д": "D", "е": "E"})
LETTERS = "ABCDEF"

RE_Q = re.compile(r"^\s*(\d{1,2})\s*[.)]\s*(.*)$", re.S)
RE_OPT = re.compile(r"^\s*([A-FАВСДЕ])\s*[).]\s*(.*)$", re.S)
RE_CTX = re.compile(r"^\s*КОНТЕКСТ\s*[.:]?\s*(.*)$", re.I | re.S)
RE_SKIP = re.compile(r"^\s*([IVXІ]+\s*-?\s*нұсқа|\d+\s*-\s*нұсқа|сәйкестендіру\.?)\s*$", re.I)

# Мұғалім тексерген нақты түзетулер: {(нұсқа, сұрақ): {...}} — қажет болғанда толтырылады
FIX = {
    # Кілттегі қате (мұғалім растады, 2026-11-28): Microsoft — АҚШ компаниясы; файлдағы белгі де B-да
    (2, 20): {"key": [1]},
    # Кілттегі қате (мұғалім растады, 2026-11-28): Каспий алабының басты өзені — Жайық (C; Тобыл — Кара теңізі
    # алабы), Арал алабының басты өзені — Сырдария (D); файлдағы белгі де CD
    (2, 31): {"key": [2, 3]},
}


def norm(s):
    return re.sub(r"\s+", " ", s.replace("\xa0", " ")).strip()


def letter(ch):
    ch = ch.translate(LAT)
    return LETTERS.index(ch) if ch in LETTERS else None


# ---------- Кілт ----------
def parse_key(path):
    d = docx.Document(path)
    keys, cur = {}, None
    for el in d.element.body.iterchildren():
        if el.tag == qn("w:p"):
            t = norm(Paragraph(el, d).text)
            m = re.match(r"^(\d+)\s*-\s*нұсқа", t, re.I)
            if m:
                cur = int(m.group(1))
                keys[cur] = {}
        elif el.tag == qn("w:tbl") and cur:
            for row in Table(el, d).rows:
                for c in row.cells:
                    m = re.match(r"^(\d+)\s*\.\s*([A-Za-zА-Яа-я]+)$", norm(c.text))
                    if m:
                        keys[cur][int(m.group(1))] = [letter(ch) for ch in m.group(2).upper()]
    return keys


# ---------- Абзацты жолдарға бөлу ----------
T_T, T_TAB, T_BR, T_CR = qn("w:t"), qn("w:tab"), qn("w:br"), qn("w:cr")
T_BLIP, T_VIMG = qn("a:blip"), "{urn:schemas-microsoft-com:vml}imagedata"


def para_lines(d, el):
    """Абзац → [(жол мәтіні, [суреттер])]. Shift+Enter (w:br) жаңа жол бастайды;
    сурет өз орнындағы жолға тіркеледі."""
    lines = [["", []]]
    for x in el.iter():
        if x.tag == T_T:
            lines[-1][0] += x.text or ""
        elif x.tag == T_TAB:
            lines[-1][0] += " "
        elif x.tag in (T_BR, T_CR) and x.get(qn("w:type")) not in ("page", "column"):
            lines.append(["", []])
        elif x.tag in (T_BLIP, T_VIMG):
            rid = x.get(qn("r:embed")) or x.get(qn("r:id"))
            if rid and rid in d.part.related_parts:
                part = d.part.related_parts[rid]
                lines[-1][1].append((part.blob, part.partname.ext.lower()))
    return [(t.replace("\xa0", " "), imgs) for t, imgs in lines]


def save_image(blob, ext, path_noext, warn):
    if ext in ("emf", "wmf"):
        warn(f"сурет {ext.upper()} форматында — браузерде көрінбейді: {path_noext}")
    if Image is None or ext in ("emf", "wmf", "svg"):
        p = f"{path_noext}.{ext}"
        open(p, "wb").write(blob)
        return p
    im = Image.open(io.BytesIO(blob))
    im.load()
    if max(im.size) > 1400:
        im.thumbnail((1400, 1400))
    has_alpha = im.mode in ("RGBA", "LA", "P")
    if has_alpha:
        p = f"{path_noext}.png"
        im.save(p, optimize=True)
    else:
        p = f"{path_noext}.jpg"
        im.convert("RGB").save(p, quality=85, optimize=True)
    return p


# ---------- Нұсқа ----------
def parse_variant(path, warn):
    d = docx.Document(path)
    qs = {}            # нөмір → сұрақ
    order = []
    cur = None         # ағымдағы сұрақ
    ctx = None         # {"title", "text":[], "imgs":[]}
    ctx_open = False   # контекст мәтіні жиналып жатыр
    pending_imgs = []  # орны белгісіз сурет

    def new_q(num, text):
        nonlocal cur, ctx_open
        if num in qs:
            warn(f"{num}-сұрақ қайталанады")
        cur = {"num": num, "q": text, "options": [], "hint": [], "imgs": [], "items": [], "ctx": ctx if 26 <= num <= 30 else None}
        qs[num] = cur
        order.append(num)
        ctx_open = False
        return cur

    def stream():
        for el in d.element.body.iterchildren():
            if el.tag == qn("w:p"):
                for raw, imgs in para_lines(d, el):
                    yield "p", raw, imgs
            elif el.tag == qn("w:tbl"):
                yield "t", el, None

    for kind, raw, imgs in stream():
        if kind == "p":
            t = norm(raw)
            if not t and not imgs:
                continue
            if t and RE_SKIP.match(t):
                continue
            m_ctx = RE_CTX.match(t) if t else None
            if m_ctx:
                title = norm(m_ctx.group(1)).rstrip(":")
                if re.match(r"^\d+\s*-\s*\d+\s*сұрақтар$", title, re.I):
                    title = ""
                ctx = {"title": title, "text": [], "imgs": list(imgs)}
                ctx_open = True
                cur = None
                continue
            m_q = RE_Q.match(t) if t else None
            m_o = RE_OPT.match(raw) if t else None
            if m_q and not (cur and cur["options"] and m_o):
                num = int(m_q.group(1))
                if imgs:
                    # Сурет пен сұрақ бір абзацта: контекст басталып, әлі сұрақ жоқ болса — контекстке
                    if ctx_open and 26 <= num <= 30:
                        ctx["imgs"].extend(imgs)
                    else:
                        pending_imgs.extend(imgs)
                q = new_q(num, norm(m_q.group(2)))
                if pending_imgs:
                    q["imgs"].extend(pending_imgs)
                    pending_imgs = []
                continue
            if m_o and cur is not None:
                cur["options"].append(norm(m_o.group(2)))
                cur["hint"].append(raw.endswith(" ") or raw.endswith("\t"))
                if imgs:
                    warn(f"{cur['num']}-сұрақ: нұсқа ішінде сурет бар")
                continue
            if ctx_open:
                if t:
                    if not ctx["title"] and not ctx["text"] and len(t) < 60:
                        ctx["title"] = t
                    else:
                        ctx["text"].append(t)
                ctx["imgs"].extend(imgs)
                continue
            if cur is not None and not cur["options"]:
                if t:
                    cur["q"] = (cur["q"] + " " + t).strip()
                cur["imgs"].extend(imgs)
                continue
            if imgs and not t:
                # Нұсқалардан кейінгі сурет — келесі сұраққа (сұрақтың үстінде тұрған сурет)
                pending_imgs.extend(imgs)
                continue
            warn(f"түсініксіз жол ({cur and cur['num']}-сұрақтан кейін): {t[:70]}")
        else:
            parse_table(Table(raw, d), d, qs, order, new_q, cur, warn)
            cur = qs[order[-1]] if order else cur
    return qs


def parse_table(tbl, d, qs, order, new_q, cur, warn):
    """Сәйкестендіру кестесі: сол жақта 1., 2. элементтер, оң жақта A)–D) нұсқалар.
    Біріктірілген ұяшықтар қайталанып оқылады — бірегейлерін ғана аламыз."""
    seen, cells = set(), []
    for row in tbl.rows:
        for c in row.cells:
            if c._tc in seen:   # элементтің өзі (id() қайта қолданылуы мүмкін)
                continue
            seen.add(c._tc)
            for p in c._tc.iter(qn("w:p")):
                for raw, _ in para_lines(d, p):
                    if norm(raw):
                        cells.append(raw)
    head, items, opts, hint = None, [], [], []
    for raw in cells:
        t = norm(raw)
        mq = re.match(r"^(3[1-5])\s*[.)]\s*(.*)$", t, re.S)
        mi = re.match(r"^([1-4])\s*[.)]\s*(.*)$", t, re.S)
        mo = RE_OPT.match(raw)
        if mq:
            head = (int(mq.group(1)), norm(mq.group(2)))
        elif mo:
            opts.append(norm(mo.group(2)))
            hint.append(raw.rstrip("\n").endswith(" "))
        elif mi:
            if norm(mi.group(2)) not in items:
                items.append(norm(mi.group(2)))
        else:
            warn(f"кестедегі түсініксіз ұяшық: {t[:60]}")
    if head:
        q = qs.get(head[0]) or new_q(head[0], head[1])
    elif cur is not None and not cur["options"] and not cur["items"]:
        q = cur
    else:
        warn(f"кесте қай сұраққа тиесілі екені белгісіз: {cells[:2]}")
        return
    q["items"] = items
    q["options"] = opts
    q["hint"] = hint


# ---------- Жинау ----------
def build(src, repo):
    keys = parse_key(os.path.join(src, "answers.docx"))
    tests, report = [], []
    for n in range(1, N_VARIANTS + 1):
        warns = []
        warn = warns.append
        tid = f"ailyq-{n}"
        imgdir = os.path.join(repo, "img", "tests", tid)
        os.makedirs(imgdir, exist_ok=True)
        for f in os.listdir(imgdir):
            os.remove(os.path.join(imgdir, f))
        qs = parse_variant(os.path.join(src, f"a{n}.docx"), warn)
        key = keys.get(n, {})
        if len(key) != 40:
            warn(f"кілтте {len(key)} жауап (40 болуы керек)")
        out, ctx_saved = [], {}
        for num in range(1, 41):
            q = qs.get(num)
            if not q:
                warn(f"{num}-сұрақ файлда жоқ")
                continue
            fx = FIX.get((n, num), {})
            k = fx.get("key", key.get(num))
            typ = "single" if num <= 25 else "context" if num <= 30 else "match" if num <= 35 else "multi"
            text = fx.get("q", q["q"]) or ("Сәйкестендіріңіз." if typ == "match" else "")
            item = {"id": f"{tid}-q{num}", "type": typ, "q": text, "options": fx.get("options", q["options"])}
            if not k or None in k:
                warn(f"{num}: кілтте жауап жоқ немесе танылмады")
                k = []
            # Нұсқа саны
            need = 6 if typ == "multi" else 4
            if len(item["options"]) != need:
                warn(f"{num}: {len(item['options'])} нұсқа ({need} болуы керек)")
            if typ == "match":
                if len(q["items"]) != 2:
                    warn(f"{num}: сәйкестендіруде {len(q['items'])} элемент (2 болуы керек)")
                if len(k) != len(q["items"]):
                    warn(f"{num}: кілт {k} мен элемент саны сәйкес емес")
                item["items"] = [{"text": it, "answer": k[i] if i < len(k) else 0} for i, it in enumerate(q["items"])]
            else:
                item["correct"] = sorted(set(k))
                if typ != "multi" and len(k) != 1:
                    warn(f"{num}: бір жауапты сұраққа кілтте {len(k)} жауап")
            if any(i is not None and i >= len(item["options"]) for i in k):
                warn(f"{num}: кілттегі әріп нұсқадан тыс ({k})")
            # «Бос орын» белгісімен салыстыру
            marked = sorted(i for i, h in enumerate(q["hint"]) if h)
            if marked and k and marked != sorted(set(k)):
                show = lambda ids: "".join(LETTERS[i] for i in ids if i is not None and i < 6)
                report.append(f"{n}-нұсқа {num}: кілт {show(sorted(set(k)))}, файлдағы белгі {show(marked)}")
            # Суреттер
            imgs = []
            for j, (blob, ext) in enumerate(q["imgs"]):
                p = save_image(blob, ext, os.path.join(imgdir, f"q{num}" + (f"_{j + 1}" if j else "")), warn)
                imgs.append(os.path.relpath(p, repo))
            if imgs:
                item["img"] = imgs
            if q["ctx"] is not None:
                c = q["ctx"]
                cid = id(c)
                if cid not in ctx_saved:
                    cimgs = [os.path.relpath(save_image(b, e, os.path.join(imgdir, f"ctx{j + 1}"), warn), repo) for j, (b, e) in enumerate(c["imgs"])]
                    ctx_saved[cid] = cimgs
                item["contextTitle"] = c["title"]
                item["context"] = "<br>".join(c["text"])
                if ctx_saved[cid]:
                    item["contextImg"] = ctx_saved[cid]
            elif typ == "context":
                warn(f"{num}: контекст табылмады")
            out.append(item)
        extra = sorted(set(qs) - set(range(1, 41)))
        if extra:
            warn(f"артық сұрақ нөмірлері: {extra}")
        tests.append({"id": tid, "title": f"Айлық тест №{n}", "questions": out})
        print(f"{n}-нұсқа: {len(out)} сұрақ, {sum(1 for q in out if q.get('img'))} суретті, контекст сурет: {sum(1 for q in out[25:26] if q.get('contextImg'))}")
        for w in warns:
            print("   !", w)
    js = ("// АВТОМАТТЫ ЖАСАЛҒАН: tools/ailyq/build.py — қолмен өзгертпе, түзетуді FIX-ке жаз.\n"
          "// Дереккөз: мұғалімнің «Айлық тесттер 1–10» .docx файлдары + «ЖАУАПТАРЫ АЙЛЫҚ ТЕСТТЕР».\n"
          "window.GEO_MOCKS = (window.GEO_MOCKS || []).concat(" + json.dumps(tests, ensure_ascii=False, indent=1) + ");\n")
    open(os.path.join(repo, "content", "ailyq.js"), "w", encoding="utf-8").write(js)
    print("\nКілт пен файлдағы «бос орын» белгісі сәйкес емес:", len(report))
    for r in report:
        print("  ", r)


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
