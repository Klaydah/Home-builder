"""Очертанията за браузъра, в координати на апартамента: python site.py изход.json"""
import json, math, sys
import numpy as np
from shapely.geometry import Polygon
import blocks, town
from lib import GROUND, HOME, O, U, V
from towers import ring

app = lambda x, y: [round((x - O[0]) * U[0] + (y - O[1]) * U[1], 2), round((x - O[0]) * V[0] + (y - O[1]) * V[1], 2)]
T = [q for b in town.load("building") if b["num_floors"] == 12 for q in town.polys(town.geom(b)) if math.hypot(q.centroid.x, q.centroid.y) < 170]; mine = min(T, key=lambda q: math.hypot(q.centroid.x - HOME[0], q.centroid.y - HOME[1]))
out = lambda q, g, s: [app(*p) for p in ring(list(Polygon(ring(list(q.exterior.coords), 1)).buffer(g).exterior.coords), s, 0)]
json.dump(dict(u=U, v=V, ground=app(*GROUND), neighbours=[out(q, .45, 2.5) if blocks.spec(q) is None else [app(*p) for p in blocks.footprint(q).buffer(.25).segmentize(4.).simplify(.12).exterior.coords[:-1]] for q in T if q is not mine]), open(sys.argv[1], "w"), separators=(",", ":"))
