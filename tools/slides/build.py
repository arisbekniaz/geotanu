"""Мұғалімнің слайдтары (PDF) → WebP беттер → сайт + премиум
   python3 -E tools/slides/build.py 7 "<PDF папкасы>"     # PDF-терді айналдырып, бәрін қайта жинайды
   python3 -E tools/slides/build.py                        # тек жинау (айналдырмай)
   сосын: node tools/build_public.js  (слайд бөліктерін content/premium.json-ға қосады)
Файл аты «N. …pdf» — N реттік нөмір. Атаулар — TITLES. pdftoppm (poppler) және cwebp керек.
Барлық беттер — content/slides/g<N>/sNN/ (git-ке кірмейді).
Жария (slides/): әр жинақтың мұқабасы + тегін жинақтардың беттері (tools/free.json → slidesFirstN).
Премиум: content/slides-premium.json — беттер base64 түрінде ≤700 KB бөліктерге бөлінген
(Firestore content/slides-<id>-<k>, kind: "slides"); мұғалім кабинеттен premium.json-мен бірге жүктейді."""
import sys, os, re, glob, json, shutil, base64, subprocess, tempfile, unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
TITLES = {
    7: {
        1: "География — кіріспе сабақ",
        2: "География ғылымының салалары",
        3: "Литосфера құрылысы және заттық құрамы",
        4: "Литосфераның тектоникалық қозғалысы",
        5: "Литосфералық катаклизмдер: жер сілкінісі, жанартау",
        6: "Картография",
        7: "Атмосфера және оның құрамдас бөліктері",
        8: "Гидросфера",
        9: "Мұхит суларының қозғалысы",
        10: "Биосфера және оның құрамдас бөліктері",
        11: "Топырақ құрамы",
        12: "Тарихи-мәдени аймақтар",
        13: "Табиғи ресурстар",
        14: "Дүниежүзі елдері",
        15: "Географиялық зерттеу әдістері",
        16: "Картография және деректер базасы",
        17: "Географиялық карталар",
    },
}

def convert(grade, src):
    for f in sorted(os.listdir(src)):
        m = re.match(r"(\d+)\.", unicodedata.normalize("NFC", f))
        if not (m and f.lower().endswith(".pdf")):
            continue
        n = int(m.group(1)); out = os.path.join(ROOT, "content", "slides", f"g{grade}", f"s{n:02d}")
        os.makedirs(out, exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            subprocess.run(["pdftoppm", "-png", "-scale-to-x", "1280", "-scale-to-y", "-1", os.path.join(src, f), tmp + "/p"], check=True)
            pages = sorted(glob.glob(tmp + "/p-*.png"))
            for old in glob.glob(out + "/*.webp"): os.remove(old)
            for i, p in enumerate(pages, 1):
                subprocess.run(["cwebp", "-quiet", "-q", "72", "-m", "6", p, "-o", f"{out}/{i:02d}.webp"], check=True)
            subprocess.run(["cwebp", "-quiet", "-q", "70", "-resize", "480", "0", pages[0], "-o", f"{out}/cover.webp"], check=True)
        print(f"s{n:02d}: {len(pages)} бет  ← {f}")

CHUNK = 700_000   # base64 байт; Firestore құжаты ≤ 1 MiB

def write_index():
    free_n = json.load(open(os.path.join(ROOT, "tools", "free.json"))).get("slidesFirstN", 1)
    pub = os.path.join(ROOT, "slides")
    if os.path.isdir(pub):
        shutil.rmtree(pub)
    data, premium = {}, []
    for gdir in sorted(glob.glob(os.path.join(ROOT, "content", "slides", "g*"))):
        g = int(os.path.basename(gdir)[1:]); items = []
        for i, sdir in enumerate(sorted(glob.glob(gdir + "/s*"))):
            n = int(os.path.basename(sdir)[1:]); sid = f"g{g}-s{n:02d}"
            files = sorted(x for x in os.listdir(sdir) if re.match(r"\d+\.webp$", x))
            dst = os.path.join(pub, f"g{g}", f"s{n:02d}"); os.makedirs(dst, exist_ok=True)
            shutil.copy(os.path.join(sdir, "cover.webp"), dst)
            it = {"id": sid, "title": TITLES.get(g, {}).get(n, f"{n}-слайд"), "pages": len(files), "cover": f"slides/g{g}/s{n:02d}/cover.webp"}
            if i < free_n:
                for f in files: shutil.copy(os.path.join(sdir, f), dst)
                it["dir"] = f"slides/g{g}/s{n:02d}"
            else:
                chunks, cur, size = [], [], 0
                for f in files:
                    b64 = "data:image/webp;base64," + base64.b64encode(open(os.path.join(sdir, f), "rb").read()).decode()
                    if cur and size + len(b64) > CHUNK:
                        chunks.append(cur); cur, size = [], 0
                    cur.append(b64); size += len(b64)
                if cur: chunks.append(cur)
                for k, ch in enumerate(chunks, 1):
                    premium.append({"id": f"slides-{sid}-{k}", "kind": "slides", "deck": sid, "part": k, "pages": ch})
                it["locked"] = True; it["chunks"] = len(chunks)
            items.append(it)
        data[f"g{g}"] = items
    js = ("// АВТОМАТТЫ ЖАСАЛҒАН: tools/slides/build.py — қолмен өзгертпе.\n"
          "window.GEO_SLIDES = " + json.dumps(data, ensure_ascii=False) + ";\n")
    open(os.path.join(ROOT, "js", "data", "slides.js"), "w").write(js)
    open(os.path.join(ROOT, "content", "slides-premium.json"), "w").write(json.dumps({"items": premium}))
    big = max((len(json.dumps(x)) for x in premium), default=0)
    print({k: f"{len(v)} жинақ, {sum(1 for x in v if not x.get('locked'))} тегін" for k, v in data.items()},
          f"| премиум бөліктер: {len(premium)}, ең үлкені {big // 1024} KB")

if __name__ == "__main__":
    if len(sys.argv) == 3:
        convert(int(sys.argv[1]), sys.argv[2])
    write_index()
