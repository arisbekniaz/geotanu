"""Материктер картасын (атаусыз, тапсырмаға арналған) Natural Earth GeoJSON-нан SVG етіп салады.

Қолданылуы:
    python3 -I tools/maps/make_world.py ne_110m_admin_0_countries.geojson img/maps/world-continents.svg

Проекция — тең аралықты (lon/lat → x/y). Маркерлер координатасын js/data/maps.js-те
lonlat() арқылы есептеуге болады: x% = (lon+180)/360*100, y% = (85-lat)/170*100.
"""
import json
import sys

W, H = 1600, 756
LAT_TOP, LAT_BOT = 85, -85

FILL = {
    "Asia": "#CFE3C1", "Europe": "#CFE3C1",          # Еуразия — бір түс
    "Africa": "#E4DDB4", "North America": "#D9E7B8", "South America": "#C7DDB0",
    "Oceania": "#E0D9B0", "Antarctica": "#EEF2EE", "Seven seas (open ocean)": "#CFE3C1",
}


def xy(lon, lat):
    lat = max(min(lat, LAT_TOP), LAT_BOT)
    return (lon + 180) / 360 * W, (LAT_TOP - lat) / (LAT_TOP - LAT_BOT) * H


def ring_path(ring):
    pts = [xy(lon, lat) for lon, lat in ring]
    return "M" + "L".join(f"{x:.1f},{y:.1f}" for x, y in pts) + "Z"


def main(src, dst):
    data = json.load(open(src, encoding="utf-8"))
    paths = []
    for f in data["features"]:
        cont = f["properties"].get("CONTINENT", "")
        g = f["geometry"]
        polys = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
        d = "".join(ring_path(r) for poly in polys for r in poly)
        fill = FILL.get(cont, "#CFE3C1")
        # Шекаралар көрінбесін: жиегі өз түсімен — материк біртұтас болып көрінеді
        paths.append(f'<path d="{d}" fill="{fill}" stroke="{fill}" stroke-width="0.8"/>')
    grid = []
    for lat in range(-60, 90, 30):
        _, y = xy(0, lat)
        grid.append(f'<line x1="0" y1="{y:.1f}" x2="{W}" y2="{y:.1f}"/>')
    for lon in range(-150, 180, 30):
        x, _ = xy(lon, 0)
        grid.append(f'<line x1="{x:.1f}" y1="0" x2="{x:.1f}" y2="{H}"/>')
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">'
        f'<rect width="{W}" height="{H}" fill="#DCEBF2"/>'
        f'<g stroke="#C3D9E4" stroke-width="1">{"".join(grid)}</g>'
        f'<g>{"".join(paths)}</g></svg>'
    )
    open(dst, "w", encoding="utf-8").write(svg)
    print(dst, len(svg) // 1024, "KB")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
