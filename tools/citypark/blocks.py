"""Новите блокове 1, 2 и 3: бели ивици на всеки етаж, бронзови панели, високи прозорци и заоблени лоджии със стъклен парапет.
Стените и отворите на блок 3 са измерени по типовия му етаж; блокове 1 и 2 са същата система върху контурите от картата."""
import math, random
import numpy as np
from shapely.geometry import Point, Polygon
from lib import FLOOR, O, U, V

SILL, HEAD, SLAB, OUT = .48, 2.34, .34, .12                    # ивицата скрива плочата, парапета под прозорците и щурца над тях; OUT е издатината ѝ
WORLD = lambda p: (O[0] + p[0] * U[0] + p[1] * V[0], O[1] + p[0] * U[1] + p[1] * V[1])

# --- блок 3: върхове на външната стена и отворите между тях, в 1/30,2 m от ъгъла на лоджията на апартамента
PATH3 = [((83, 12), (254, 331)), ((375, 12), (491, 529)), ((541, 12),), ((541, 57), (559, 630), (703, 781), (822, 893)), ((912, 57),), ((912, 12), (1034, 1072)), ((1083, 12),), ((1083, 57), (1103, 1158), (1283, 1338)), ((1355, 57),),
         ((1355, 12), (1367, 1405), (1564, 1642)), ((1812, 12), (20, 77)), ((1812, 103), (1850, 1876)), ((1888, 103), (108, 170), (204, 266), (280, 357)), ((1888, 365), (1831, 1877)), ((1809, 365), (434, 461)), ((1809, 471), (1706, 1783), (1595, 1672), (1493, 1568)),
         ((1473, 471),), ((1473, 427), (1379, 1456)), ((1355, 427),), ((1355, 378), (1240, 1329)), ((1212, 378),), ((1212, 427), (1100, 1192), (961, 1054)), ((941, 427),), ((941, 471), (844, 921)), ((824, 471),), ((824, 427), (708, 801)), ((680, 427),), ((680, 378), (564, 656)),
         ((541, 378),), ((541, 427), (439, 516)), ((422, 427),), ((422, 471), (328, 405), (223, 300), (108, 186)), ((86, 471), (434, 461)), ((86, 365), (19, 65)), ((8, 365), (280, 357), (204, 266)), ((8, 187), (108, 170)), ((8, 103), (17, 42)), ((83, 103), (20, 77))]
EDGE3 = [(8, 9, 76), (670, 9, 45), (670, 57, 0), (795, 57, 0), (795, 9, 45), (1165, 9, 45), (1165, 57, 0), (1280, 57, 0), (1280, 9, 45), (1888, 9, 76), (1888, 472, 76), (1355, 472, 45), (1355, 427, 0), (1220, 427, 0), (1220, 472, 45), (680, 472, 45), (680, 427, 0), (545, 427, 0), (545, 472, 45), (8, 472, 76)]
PX = lambda x, y: (10.86 - (x - 8) / 30.2, 7.26 - (y - 9) / 30.2)


def fillet(pts, n):
    """Многоъгълник със заоблени върхове: (x, y, радиус)."""
    out = []
    for i, (x, y, r) in enumerate(pts):
        p = np.array((x, y), float); a, b = np.array(pts[i - 1][:2], float) - p, np.array(pts[(i + 1) % len(pts)][:2], float) - p; a /= np.hypot(*a); b /= np.hypot(*b)
        if not r: out.append(tuple(p)); continue
        c = p + (a + b) * r; out += [tuple(c - b * r * math.cos(t) - a * r * math.sin(t)) for t in np.linspace(0, math.pi / 2, n + 1)]
    return out


def slab(L, W):
    """Контур и отвори за блок L × W с една чупка по средата на всяка дълга страна; втората половина е първата, завъртяна на 180°."""
    m, g = L / 2, W / 2
    half = [((4.6, 0), (5.5, 8.), (9.1, 11.6)), ((12.6, 0),), ((12.6, 1.7), (13.1, 16.2)), ((16.8, 1.7),), ((16.8, 0), (17.6, 20.), (20.9, 22.)), ((22.9, 0),), ((22.9, 1.6), (23.4, 26.4), (m - 1.1, m + 1.1), (L - 26.4, L - 23.4)), ((L - 22.9, 1.6),),
            ((L - 22.9, 0), (L - 22, L - 20.9), (L - 20, L - 17.6)), ((L - 16.8, 0),), ((L - 16.8, 1.7), (L - 16.2, L - 13.1)), ((L - 12.6, 1.7),), ((L - 12.6, 0), (L - 11.6, L - 9.1), (L - 8, L - 5.5)), ((L - 4.6, 0),), ((L - 4.6, 2.2), (L - 3.9, L - .6)),
            ((L, 2.2), (3.4, 6.2), (g - 1.4, g + 1.4), (W - 6.2, W - 3.4)), ((L, W - 2.2), (L - 3.9, L - .6)), ((L - 4.6, W - 2.2),)]
    turn = [((L - p[0], W - p[1]), *[(q - b, q - a) for a, b in h]) for i, (p, *h) in enumerate(half) for q in ((W,) if i == 15 else (L,))]
    a, b = 27.2, L - 27.2; edge = [(0, 0, 2.5), (a, 0, 1.5), (a, 1.6, 0), (b, 1.6, 0), (b, 0, 1.5), (L, 0, 2.5), (L, W, 2.5), (b, W, 1.5), (b, W - 1.6, 0), (a, W - 1.6, 0), (a, W, 1.5), (0, W, 2.5)]
    return half + turn, edge


def spec(q, arc=18):
    """Описанието на блока с този контур от картата или None за старите вълнообразни сгради."""
    if q.area < 1000: return None
    c = np.array(q.centroid.coords[0]) - O; x, z = c @ U, c @ V
    if x > -60: path, edge, at, walls = PATH3, EDGE3, PX, [((1082, 427), (1082, 470))]
    else:
        e = np.array(q.exterior.coords)[:, :2] - O; X, Z = e @ np.array(U), e @ np.array(V); x0, z0 = X.min() + .1, Z.min() + .1; L, W = np.ptp(Z) - .2, np.ptp(X) - .2; (path, edge), walls = slab(L, W), []; at = lambda a, b: (x0 + b, z0 + a)
    k = 1 / 30.2 if at is PX else 1.; pts = [p[0] for p in path]; E = []
    for i, (p, *holes) in enumerate(path):
        r = pts[(i + 1) % len(pts)]; ax = 0 if abs(r[0] - p[0]) > abs(r[1] - p[1]) else 1; A, B = np.array(WORLD(at(*p))), np.array(WORLD(at(*r))); E.append((A, B, sorted(tuple(sorted(abs(h - p[ax]) * k for h in g)) for g in holes)))
    wall = Polygon([e[0] for e in E]); outline = Polygon([WORLD(at(x, y)) for x, y in fillet(edge, arc)]).buffer(0)
    if not wall.exterior.is_ccw:
        E = [(B, A, [(math.dist(A, B) - b, math.dist(A, B) - a) for a, b in g][::-1]) for A, B, g in E[::-1]]
    return dict(edges=E, wall=wall, edge=outline.buffer(OUT, join_style="mitre"), dividers=[[np.array(WORLD(at(*p))) for p in w] for w in walls])


def footprint(q):
    s = spec(q); return s["edge"] if s else q


def build(s, seed, solid, pane, floors=12, skip=None, step=1.5, room=None, line=None, prop=None):
    """solid(вид, четири точки, uv), pane(четири точки, перде, свети, парапет); room, line и prop са подробностите за сцената. skip(точка, етаж) = True: там е самият апартамент."""
    R = random.Random(seed); skip = skip or (lambda p, f: False); ring = s["edge"].segmentize(step).exterior; P = np.array(ring.coords)[:-1, :2]; P = P if ring.is_ccw else P[::-1]; n = len(P); wall = s["wall"]
    T = np.roll(P, -1, 0) - P; D = np.hypot(*T.T); T /= D[:, None]; Nq = np.stack([T[:, 1], -T[:, 0]], 1); Np = Nq + np.roll(Nq, 1, 0); Np /= np.maximum((Np * Nq).sum(1), .3)[:, None]                  # нормалите във върховете пазят дебелината при ъглите
    at = lambda i, d, z: (*(P[i % n] + Np[i % n] * d), z); free = [wall.distance(Point(*(P[i] + P[(i + 1) % n]) / 2)) > .45 for i in range(n)]
    loggias = [g for g in getattr(s["edge"].buffer(-.2, join_style="mitre").difference(wall.buffer(.01)), "geoms", [s["edge"]]) if g.area > 1.]
    from town import constrained_delaunay_triangles
    tris = [np.array(t.exterior.coords)[:3, :2] for g in loggias for t in constrained_delaunay_triangles(g.segmentize(1.2)).geoms]; tris = [t if np.linalg.det(t[1:] - t[0]) > 0 else t[::-1] for t in tris]
    for f in range(floors + 1):
        z = f * FLOOR; lo, hi = (-.66, SILL) if f < floors else (-.5, .42); lo = -.9 if f == 1 else lo
        if f:
            for i in range(n):
                j = i + 1; w = .2 if free[i] or f == floors else .115; q = lambda d0, h0, d1, h1, kind="white": solid(kind, (at(i, d0, z + h0), at(j, d0, z + h0), at(j, d1, z + h1), at(i, d1, z + h1)), ((0, h0), (D[i], h0), (D[i], h1 + abs(d1 - d0)), (0, h1 + abs(d1 - d0))))
                q(0, lo + .02, 0, hi - .02); q(0, hi - .02, -.02, hi); q(-.02, hi, -w, hi); q(-.02, lo, 0, lo + .02); q(-w, lo, -.02, lo)
                if free[i] or f == floors: q(-.2, hi, -.2, .02)
                if free[i]: q(-.2, -SLAB, -.2, lo)
            for t in tris:
                c = t.mean(0)
                solid("soffit", tuple((*p, z - SLAB) for p in t[::-1]), None)
                if f < floors and not skip(c, f): solid("tile", tuple((*p, z + .02) for p in t), None)
        if f == floors: break
        for i in range(n):
            if f and free[i] and not skip((P[i] + P[(i + 1) % n]) / 2, f):
                a, b = (at(i, -.1, 0), at(i + 1, -.1, 0)); pane((a[:2] + (z + SILL,), b[:2] + (z + SILL,), b[:2] + (z + 1.06,), a[:2] + (z + 1.06,)), 0, 0, 1.)
                for d0, h0, d1, h1 in ((-.085, 1.06, -.085, 1.09), (-.085, 1.09, -.115, 1.09), (-.115, 1.09, -.115, 1.06)): solid("alu", (at(i, d0, z + h0), at(i + 1, d0, z + h0), at(i + 1, d1, z + h1), at(i, d1, z + h1)), None)
        for A, B in s["dividers"] if f else ():
            t = (B - A) / math.dist(A, B); o = np.array((t[1], -t[0])) * .05
            for a, b, m in ((A + o, B + o, 1), (B - o, A - o, 1), (B + o, B - o, 1)): solid("plaster", ((*a, z + .02), (*b, z + .02), (*b, z + FLOOR - SLAB), (*a, z + FLOOR - SLAB)), None)
        for A, B, holes in s["edges"]:
            L = math.dist(A, B); t = (B - A) / L; o = np.array((t[1], -t[0])); flush = f and s["edge"].exterior.distance(Point(*(A + B) / 2)) < .5; z0, z1 = (z + SILL - .03, z + HEAD + .03) if flush else (z + .02, z + FLOOR - SLAB); p = lambda x, y, h: (*(A + t * x + o * y), h); kind = "bronze" if f else "dark"
            def face(x0, x1, h0, h1, k):
                m = max(1, round((x1 - x0) / step))
                for i in range(m):
                    a, b = x0 + (x1 - x0) * i / m, x0 + (x1 - x0) * (i + 1) / m
                    if not skip(A + t * (a + b) / 2, f): solid(k, (p(a, 0, h0), p(b, 0, h0), p(b, 0, h1), p(a, 0, h1)), ((a, h0), (b, h0), (b, h1), (a, h1)))
            x = 0
            for a, b in [*holes, (L, L)]:
                if a - x > .02:
                    face(x, a, z0, z1, kind)
                    if line and not skip(A + t * (x + a) / 2, f):
                        m = max(1, round((a - x) / .62)); [line(p(x + (a - x) * i / m, .004, 0)[:2], t, z0, z1) for i in range(1, m)]
                x = b
                if b - a < .1 or skip(A + t * (a + b) / 2, f): continue
                h0, h1 = (z + SILL, z + HEAD) if flush else (z + .06, z + HEAD); r = -.15
                if not flush: face(a, b, h1, z1, kind)
                for u, v in ((a, 1), (b, -1)): q = [p(u, 0, h0), p(u, r, h0), p(u, r, h1), p(u, 0, h1)]; solid("frame", tuple(q if v > 0 else q[::-1]), None)      # страниците на отвора
                solid("frame", (p(a, r, h1), p(b, r, h1), p(b, 0, h1), p(a, 0, h1)), None); lit, warm = R.random() < (.42 if f else .7), R.random(); cur = R.random(); w = b - a; cut = [a, b] if w < 1.3 else [a, a + w * (.62 if R.random() < .5 else .38), b] if w < 2.8 else [a, a + w / 3, a + w * 2 / 3, b]
                bars = [(a, b, h0, h0 + .07), (a, b, h1 - .07, h1), (a, a + .06, h0 + .07, h1 - .07), (b - .06, b, h0 + .07, h1 - .07)] + [(c - .045, c + .045, h0 + .07, h1 - .07) for c in cut[1:-1]]
                for x0, x1, y0, y1 in bars: solid("frame", (p(x0, r + .03, y0), p(x1, r + .03, y0), p(x1, r + .03, y1), p(x0, r + .03, y1)), None)
                tone = 0 if cur > .8 else .55 if cur < .62 else .3; em = (.45 + .5 * warm) if lit else 0
                for k, (x0, x1) in enumerate(zip(cut, cut[1:])): pane((p(x0 + .05, r, h0 + .05), p(x1 - .05, r, h0 + .05), p(x1 - .05, r, h1 - .05), p(x0 + .05, r, h1 - .05)), tone if R.random() < .62 else 0, em, 0)
                if room: room(A + t * a, t, o, w, z, lit, tone, R)
        if prop and f:
            for g in loggias:
                if not skip(np.array(g.centroid.coords[0]), f): prop(g, wall, z, R)
    z = floors * FLOOR; e = s["edge"].buffer(-.2, join_style="mitre"); c = P.mean(0); d = P - c; ax = np.linalg.eigh(d.T @ d)[1][:, 1]; return e, z, c, ax, abs(d @ ax).max(), R
