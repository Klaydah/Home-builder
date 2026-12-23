"""Очертанията за браузъра, в координати на апартамента: python site.py изход.json"""
import json, math, sys
import numpy as np
from shapely.geometry import Polygon
import town
from lib import O, U, V
from towers import ring

app = lambda x, y: [round((x - O[0]) * U[0] + (y - O[1]) * U[1], 2), round((x - O[0]) * V[0] + (y - O[1]) * V[1], 2)]
T = [q for b in town.load("building") if b["num_floors"] == 12 for q in town.polys(town.geom(b)) if math.hypot(q.centroid.x, q.centroid.y) < 170]; mine = min(T, key=lambda q: math.hypot(q.centroid.x - 4.9, q.centroid.y - 7.8))
out = lambda q, g, s: [app(*p) for p in ring(list(Polygon(ring(list(q.exterior.coords), 1)).buffer(g).exterior.coords), s, 0)]
json.dump(dict(neighbours=[out(q, .45, 2.5) for q in T if q is not mine]), open(sys.argv[1], "w"), separators=(",", ":"))
