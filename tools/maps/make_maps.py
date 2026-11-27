"""Нөмірленген тапсырма карталары (SVG), Natural Earth деректерінен (public domain).

Қолданылуы:
    python3 -I tools/maps/make_maps.py <natural-earth geojson папкасы> .

Қажет файлдар: ne_50m_admin_0_countries.geojson, ne_110m_admin_0_countries.geojson, ne_50m_lakes.geojson, ne_50m_rivers_lake_centerlines.geojson
Әр карта — MAPS тізімінде: аумақ (bbox), нысандар (lon, lat). Нысан атауы картада ЖАЗЫЛМАЙДЫ — тек нөмір.
"""
import json
import math
import os
import sys

BRAND = "#1E4D2B"
SEA, LAND, LAND_HI, BORDER, LAKE, RIVER = "#DCEBF2", "#ECE6D2", "#DCE8C4", "#B9B29A", "#A9CFE3", "#6FA8D0"

MAPS = {
    # Атмосфера: мұхит ағыстары (маркер ағыс бойында)
    "img/mini/atm/map-currents.svg": dict(
        bbox=(-180, 180, -60, 72), width=1600, lowres=True,
        points=[(-62.0, 38.0), (-49.0, 50.0), (-125.0, 32.0), (-78.0, -18.0), (10.5, -24.0), (138.0, 32.0)],
    ),
    # Атмосфера: Қазақстан өзендері
    "img/mini/atm/map-kz-rivers.svg": dict(
        bbox=(45.5, 88.5, 39.8, 56.0), width=1400, highlight="Kazakhstan", rivers=True,
        points=[(51.6, 49.0), (64.2, 52.6), (68.8, 51.8), (76.9, 52.0), (66.5, 44.6), (77.6, 44.2)],
    ),
    # Биосфера: Қазақстан қорықтары (шамамен орталықтары)
    "img/mini/bio/map-reserves.svg": dict(
        bbox=(45.5, 88.5, 39.8, 56.0), width=1400, highlight="Kazakhstan", rivers=True,
        points=[(70.4, 42.3), (77.2, 43.1), (64.5, 51.5), (60.2, 45.3), (69.4, 50.4),
                (85.8, 48.7), (55.5, 43.6), (83.0, 50.4), (81.6, 46.1), (68.9, 43.6)],
    ),
    # Елтану: Еуропа микромемлекеттері
    "img/mini/elt/map-micro.svg": dict(
        bbox=(-10, 25, 34, 56), width=1400, political=True,
        points=[(1.52, 42.51), (6.13, 49.61), (9.55, 47.14), (7.42, 43.74), (12.46, 43.94), (12.45, 41.90), (14.38, 35.94)],
    ),
    # Елтану: Еуропа түбектері
    "img/mini/elt/map-eu-pen.svg": dict(
        bbox=(-12, 42, 34, 71), width=1400, political=True,
        points=[(15.5, 63.0), (9.0, 56.0), (-4.0, 40.0), (13.5, 42.5), (22.0, 42.0)],
    ),
    # Экономика: Қазақстан кен орындары
    "img/mini/eco/map-kz-deposits.svg": dict(
        bbox=(45.5, 88.5, 39.8, 56.0), width=1400, highlight="Kazakhstan", rivers=True,
        points=[(53.4, 46.15), (53.0, 51.2), (57.2, 48.5), (73.1, 49.8), (75.3, 51.7), (83.5, 50.35)],
    ),
    # Геоэкология: ғаламдық экологиялық мәселелер аймақтары
    "img/mini/gek/map-eco.svg": dict(
        bbox=(-180, 180, -86, 80), width=1600, lowres=True,
        points=[(-62.0, -5.0), (5.0, 14.5), (71.0, 27.0), (113.0, 0.0), (20.0, -76.0)],
    ),
    # Геоэкология: «Үлкен жетілік»
    "img/mini/gek/map-g7.svg": dict(
        bbox=(-170, 180, -58, 80), width=1600, lowres=True,
        highlight=["United States of America", "Canada", "France", "Italy", "Germany", "United Kingdom", "Japan"],
        points=[],
    ),
    # Материктер: Аустралия
    "img/mini/aus/map-aus.svg": dict(
        bbox=(110, 157, -45, -8), width=1300, highlight="Australia", rivers=True,
        points=[(142.5, -12.5), (139.5, -16.0), (147.5, -18.5), (124.0, -20.5), (137.3, -28.4), (141.5, -34.8), (146.6, -42.0)],
    ),
    # Материктер: Еуразия түбектері
    "img/mini/aus/map-eurasia-pen.svg": dict(
        bbox=(-12, 178, 0, 72), width=1600, lowres=True,
        points=[(15.5, 63.0), (13.5, 42.5), (46.0, 23.0), (102.0, 14.0), (127.8, 37.0), (158.6, 55.0)],
    ),
    # Литосфера: жанартаулар (мұғалім дәптеріндегі тізім бойынша)
    "img/mini/lito/map-volcanoes.svg": dict(
        bbox=(-180, 180, -86, 80), width=1600, highlight=None, lowres=True,
        points=[(-19.67, 63.98), (14.43, 40.82), (105.42, -6.10), (138.73, 35.36), (-155.60, 19.48), (167.17, -77.53)],
    ),
    # Литосфера: тау жүйелері
    "img/mini/lito/map-mountains.svg": dict(
        bbox=(-180, 180, -60, 80), width=1600, highlight=None, lowres=True,
        points=[(84.0, 28.6), (-69.0, -22.0), (-114.0, 45.0), (10.0, 46.4)],
    ),
    # Литосфера: Қазақстанның жер бедері
    "img/mini/lito/map-kz-relief.svg": dict(
        bbox=(45.5, 88.5, 39.8, 56.0), width=1400, highlight="Kazakhstan", rivers=True,
        points=[
            (49.5, 47.4),   # 1 Каспий маңы ойпаты
            (52.2, 50.75),  # 2 Жалпы Сырт
            (58.6, 48.9),   # 3 Мұғалжар
            (55.0, 44.7),   # 4 Үстірт
            (63.8, 50.3),   # 5 Торғай үстірті
            (71.6, 44.3),   # 6 Мойынқұм
            (70.2, 46.4),   # 7 Бетпақдала
            (73.8, 49.3),   # 8 Сарыарқа
            (85.3, 49.4),   # 9 Алтай
            (79.3, 45.15),  # 10 Жетісу Алатауы
        ],
    ),
}


def proj_factory(bbox, width):
    lo0, lo1, la0, la1 = bbox
    k = math.cos(math.radians((la0 + la1) / 2)) if (lo1 - lo0) < 120 else 1.0
    sx = width / ((lo1 - lo0) * k)
    height = (la1 - la0) * sx
    return (lambda lon, lat: ((lon - lo0) * k * sx, (la1 - lat) * sx)), width, height


def rings(geom):
    if geom["type"] == "Polygon":
        return geom["coordinates"]
    if geom["type"] == "MultiPolygon":
        return [r for p in geom["coordinates"] for r in p]
    return []


def lines(geom):
    if geom["type"] == "LineString":
        return [geom["coordinates"]]
    if geom["type"] == "MultiLineString":
        return geom["coordinates"]
    return []


def path(coords, P, close=True):
    pts = [P(x, y) for x, y in coords]
    return "M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in pts) + ("Z" if close else "")


def in_bbox(coords, bbox, pad=5):
    lo0, lo1, la0, la1 = bbox
    return any(lo0 - pad <= x <= lo1 + pad and la0 - pad <= y <= la1 + pad for x, y in coords)


def build(src, repo):
    countries50 = json.load(open(os.path.join(src, "ne_50m_admin_0_countries.geojson"), encoding="utf-8"))["features"]
    countries110 = json.load(open(os.path.join(src, "ne_110m_admin_0_countries.geojson"), encoding="utf-8"))["features"]
    lakes = json.load(open(os.path.join(src, "ne_50m_lakes.geojson"), encoding="utf-8"))["features"]
    rivers = json.load(open(os.path.join(src, "ne_50m_rivers_lake_centerlines.geojson"), encoding="utf-8"))["features"]
    for out, m in MAPS.items():
        P, W, H = proj_factory(m["bbox"], m["width"])
        parts = [f'<rect width="{W:.0f}" height="{H:.0f}" fill="{SEA}"/>']
        hi = []
        for f in (countries110 if m.get("lowres") else countries50):
            name = f["properties"].get("ADMIN") or f["properties"].get("NAME")
            for r in rings(f["geometry"]):
                if not in_bbox(r, m["bbox"]):
                    continue
                d = path(r, P)
                hl = m.get("highlight")
                his = [hl] if isinstance(hl, str) else (hl or [])
                political = m.get("political") or isinstance(hl, list)
                if name in his and not isinstance(hl, list):
                    hi.append(d)
                elif name in his:
                    parts.append(f'<path d="{d}" fill="#7CB342" stroke="#fff" stroke-width="0.8"/>')
                else:
                    fill = LAND if (hl or political) else LAND_HI
                    parts.append(f'<path d="{d}" fill="{fill}" stroke="{BORDER if (hl or political) else LAND_HI}" stroke-width="{1 if (hl or political) else 0.6}"/>')
        if hi:
            parts.append(f'<path d="{"".join(hi)}" fill="#F7F3E3" stroke="{BRAND}" stroke-width="3" stroke-linejoin="round"/>')
        if m.get("rivers"):
            for f in rivers:
                for ln in lines(f["geometry"]):
                    if in_bbox(ln, m["bbox"], 0):
                        parts.append(f'<path d="{path(ln, P, False)}" fill="none" stroke="{RIVER}" stroke-width="1.6"/>')
            for f in lakes:
                for r in rings(f["geometry"]):
                    if in_bbox(r, m["bbox"], 0):
                        parts.append(f'<path d="{path(r, P)}" fill="{LAKE}" stroke="{RIVER}" stroke-width="1"/>')
        rad = round(W * 0.021)  # телефонда (~340 px) оқылатындай
        for i, (lon, lat) in enumerate(m["points"], 1):
            x, y = P(lon, lat)
            parts.append(f'<g><circle cx="{x:.1f}" cy="{y:.1f}" r="{rad}" fill="{BRAND}" stroke="#fff" stroke-width="{max(3, rad // 8)}"/>'
                         f'<text x="{x:.1f}" y="{y + rad * 0.38:.1f}" font-size="{rad * (1.05 if i < 10 else 0.85):.0f}" font-weight="800" fill="#fff" text-anchor="middle">{i}</text></g>')
        parts.append(f'<text x="12" y="{H - 12:.0f}" font-size="16" font-weight="700" fill="#7CB342">GEO tanu</text>')
        svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.0f} {H:.0f}" font-family="Montserrat, Arial, sans-serif">'
               + "".join(parts) + "</svg>")
        dst = os.path.join(repo, out)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        open(dst, "w", encoding="utf-8").write(svg)
        print(out, f"{W:.0f}x{H:.0f}", len(svg) // 1024, "KB")


if __name__ == "__main__":
    build(sys.argv[1], sys.argv[2])
