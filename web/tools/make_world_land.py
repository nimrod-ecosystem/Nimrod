"""Make web/client/world_land.json, the coastline world_map.js draws, from two Natural Earth files (public domain).

    python web/tools/make_world_land.py ne_50m_land.geojson ne_50m_admin_0_boundary_lines_land.geojson

A point is a count of fiftieths of a degree (about a mile), written as the step from the point before. A point that rounds to the one
before it is dropped, and so is a shape with fewer than three left (an island smaller than a mile or two).
"""
import json, os, sys

STEP = 50
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'client', 'world_land.json')


def pack(points, least):
    out, px, py, n = [], 0, 0, 0
    for lon, lat, *_ in points:
        x, y = round(lon * STEP), round(lat * STEP)
        if n and (x, y) == (px, py):
            continue
        out += [x - px, y - py]
        px, py, n = x, y, n + 1
    return out if n >= least else None


def parts(path, least):
    for f in json.load(open(path, encoding='utf-8'))['features']:
        g = f['geometry']
        c = g['coordinates']
        lines = {'Polygon': lambda: c, 'MultiPolygon': lambda: [r for p in c for r in p],
                 'LineString': lambda: [c], 'MultiLineString': lambda: c}[g['type']]()
        for line in lines:
            p = pack(line, least)
            if p:
                yield p


if __name__ == '__main__':
    data = {'land': list(parts(sys.argv[1], 3)), 'borders': list(parts(sys.argv[2], 2))}
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(data, f, separators=(',', ':'))
    print(len(data['land']), 'shapes,', len(data['borders']), 'borders,', os.path.getsize(OUT) // 1024, 'KB')
