"""Сградите на City Park: истинските очертания от OpenStreetMap, 12 етажа, вълнообразни бели плочи, стъклени парапети, вдадени тераси."""
import math, random
import numpy as np
from shapely.geometry import Point, Polygon
import blocks
from lib import FLOOR, Mesh, Nodes, instance, library, lin, load_model, pbr, simple

M = {}


def materials():
    n = Nodes("glass"); lp = n.n("ShaderNodeLightPath"); t = n.n("ShaderNodeBsdfTransparent", {"Color": (.78, .85, .85, 1.)}).outputs[0]; gl = n.n("ShaderNodeBsdfGlossy", {"Color": (.95, .98, 1., 1.), "Roughness": .012}).outputs[0]; fr = n.n("ShaderNodeFresnel", {"IOR": 1.75}).outputs[0]
    k = n.n("ShaderNodeMath", {0: n.n("ShaderNodeMath", {0: 1., 1: lp.outputs["Is Shadow Ray"]}, operation="SUBTRACT").outputs[0], 1: n.n("ShaderNodeMath", {0: fr, 1: .05}, operation="ADD").outputs[0]}, operation="MULTIPLY").outputs[0]; M["glass"] = n.done(n.n("ShaderNodeMixShader", {0: k, 1: t, 2: gl}).outputs[0])
    n = Nodes("rail"); lp = n.n("ShaderNodeLightPath"); t = n.n("ShaderNodeBsdfTransparent", {"Color": (.86, .93, .91, 1.)}).outputs[0]; gl = n.n("ShaderNodeBsdfGlossy", {"Roughness": .02}).outputs[0]; fr = n.n("ShaderNodeFresnel", {"IOR": 1.3}).outputs[0]
    M["rail"] = n.done(n.n("ShaderNodeMixShader", {0: n.n("ShaderNodeMath", {0: n.n("ShaderNodeMath", {0: 1., 1: lp.outputs["Is Shadow Ray"]}, operation="SUBTRACT").outputs[0], 1: fr}, operation="MULTIPLY").outputs[0], 1: t, 2: gl}).outputs[0])
    M["white"] = simple("white", "#e6e4df", .55, bump=.12, scale=30, vary=.05); M["soffit"] = simple("soffit", "#dcdad4", .8); M["tile"] = pbr("btile", "tiles_grey_xl", 1.8, (.8, .8, .8))
    M["wood"] = pbr("bwood", "veneer_teak", 1.9, (.62, .55, .5), .9); M["panel"] = simple("panel", "#4d5054", .55, bump=.12, scale=35, vary=.06); M["dark"] = simple("dark", "#3b3d40", .5, bump=.1, scale=40, vary=.08); M["plaster"] = simple("bplaster", "#d9d6cf", .85, bump=.25, scale=60, vary=.04)
    M["frame"] = simple("frame", "#2c2e31", .35, .5); M["alu"] = simple("alu", "#8d9195", .3, .9); M["bronze"] = simple("bronze", "#574434", .42, .35, bump=.05, scale=18, vary=.07); M["joint"] = simple("joint", "#1f1713", .8); M["roof"] = simple("broof", "#8f8d88", .95, bump=.8, scale=25, vary=.15); M["room"] = simple("room", "#c9c2b6", .9); M["room2"] = simple("room2", "#8f8a84", .9)
    n = Nodes("sheer"); d = n.n("ShaderNodeBsdfDiffuse", {"Color": (.86, .85, .82, 1.)}).outputs[0]; t = n.n("ShaderNodeBsdfTranslucent", {"Color": (.86, .85, .82, 1.)}).outputs[0]; s = n.n("ShaderNodeMixShader", {0: .45, 1: d, 2: t}).outputs[0]
    M["sheer"] = n.done(n.n("ShaderNodeMixShader", {0: .22, 1: s, 2: n.n("ShaderNodeBsdfTransparent").outputs[0]}).outputs[0]); M["drape"] = simple("drape", "#8e8b87", .9); M["steel"] = simple("steel", "#b9bcbf", .35, .8)
    for k, c, p in (("lampw", (1., .72, .42), 34.), ("lampn", (1., .86, .68), 30.), ("lampc", (.72, .84, 1.), 22.)):
        n = Nodes(k); M[k] = n.done(n.n("ShaderNodeEmission", {"Color": (*c, 1.), "Strength": 0.}, name="E").outputs[0]); M[k]["power"] = p


def ring(poly, step=.5, k=3):
    """Затворена гладка крива през точките, през равни разстояния, обратно на часовника."""
    p = np.array(poly, float); p = p[:-1] if np.allclose(p[0], p[-1]) else p
    if ((p[:, 0] * np.roll(p[:, 1], -1)) - (np.roll(p[:, 0], -1) * p[:, 1])).sum() < 0: p = p[::-1]
    for _ in range(k): q = np.roll(p, -1, 0); p = np.stack([p * .75 + q * .25, p * .25 + q * .75], 1).reshape(-1, 2)
    d = np.hypot(*(np.roll(p, -1, 0) - p).T); s = np.concatenate([[0], np.cumsum(d)]); n = int(round(s[-1] / step)); t = np.linspace(0, s[-1], n, endpoint=False); c = np.vstack([p, p[:1]])
    return np.stack([np.interp(t, s, c[:, i]) for i in (0, 1)], 1)


def normals(p):
    t = np.roll(p, -1, 0) - np.roll(p, 1, 0); t /= np.hypot(*t.T)[:, None]; n = np.stack([t[:, 1], -t[:, 0]], 1)
    for _ in range(4): n = (np.roll(n, 1, 0) + n * 2 + np.roll(n, -1, 0)); n /= np.hypot(*n.T)[:, None]
    return n


def roof(m, c, ax, ln, z, R):
    """Машинните помещения и климатиците на покрива."""
    o = np.array((-ax[1], ax[0]))
    for k in (-.45, .3): m("dark").box(c + ax * ln * k, ax, o, -2.6, 2.6, -2.2, 2.2, z, z + 2.7); m("white").box(c + ax * ln * k, ax, o, -2.8, 2.8, -2.4, 2.4, z + 2.7, z + 2.9)
    for k in np.linspace(-.8, .8, 12):
        if R.random() < .7: m("steel").box(c + ax * ln * k + o * R.uniform(-3, 3), ax, o, -.5, .5, -.2, .2, z + .15, z + 1.05)


def block(name, q, seed, coll, props=None):
    """Новите блокове: формата е от blocks.py, тук са материалите, стаите зад стъклата и животът по лоджиите."""
    s = blocks.spec(q); ms = {}; m = lambda k: ms.setdefault(k, Mesh()); uv = ((0, 0), (1, 0), (1, 1), (0, 1))
    solid = lambda k, a, t: m(k).quad(*a, t or uv) if len(a) == 4 else m(k).ngon(list(a)); pane = lambda a, tone, lit, rail: m("rail" if rail else "glass").quad(*a)

    def line(p, t, z0, z1): p = np.array(p); m("joint").quad((*(p - t * .006), z0), (*(p + t * .006), z0), (*(p + t * .006), z1), (*(p - t * .006), z1))

    def room(A, t, o, w, z, lit, tone, R):
        p = lambda x, y, h: (*(A + t * x - o * y), h); a, b, d = next(((a, w - a, d) for d in (3.8, 3., 2.2, 1.5) for a in (-.5, -.1) if s["wall"].contains(Polygon([p(x, y, 0)[:2] for x, y in ((a, .2), (w - a, .2), (w - a, d + .1), (a, d + .1))]))), (-.02, w + .02, 1.)); z0, z1 = z + .02, z + FLOOR - .34; g = m("room" if R.random() < .7 else "room2")
        g.quad(p(a, d, z0), p(b, d, z0), p(b, d, z1), p(a, d, z1)); g.quad(p(a, .2, z0), p(a, d, z0), p(a, d, z1), p(a, .2, z1)); g.quad(p(b, d, z0), p(b, .2, z0), p(b, .2, z1), p(b, d, z1)); m("room2").quad(p(a, .2, z0), p(b, .2, z0), p(b, d, z0), p(a, d, z0)); g.quad(p(a, d, z1), p(b, d, z1), p(b, .2, z1), p(a, .2, z1))
        if tone:                                                                 # перде: нагънат плат, дръпнат докъдето дойде
            k = "sheer" if tone > .4 else "drape"; c0, c1 = (0, w) if R.random() < .45 else (0, w * R.uniform(.25, .5)) if R.random() < .5 else (w * R.uniform(.5, .75), w); xs = np.linspace(c0, c1, 26); ys = .34 + .045 * np.sin(xs * 38)
            for i in range(25): m(k).quad(p(xs[i], ys[i], z0), p(xs[i + 1], ys[i + 1], z0), p(xs[i + 1], ys[i + 1], z1), p(xs[i], ys[i], z1))
        if lit: c = A + t * w / 2 - o * 1.9; m(R.choice(("lampw", "lampw", "lampn", "lampc"))).quad((c[0] - .3, c[1] - .3, z1 - .05), (c[0] - .3, c[1] + .3, z1 - .05), (c[0] + .3, c[1] + .3, z1 - .05), (c[0] + .3, c[1] - .3, z1 - .05))

    def prop(g, wall, z, R):
        x0, y0, x1, y1 = g.bounds
        for key, pr, off in (("set", .3, .85), ("chair", .4, .6), ("plant", .6, .32), ("ac", .7, .24)):
            spots = [p for p in (Point(R.uniform(x0, x1), R.uniform(y0, y1)) for _ in range(60)) if g.contains(p) and p.distance(g.exterior) > off] if props and R.random() < pr else []
            if not spots: continue
            p = min(spots, key=wall.distance); a = wall.exterior.interpolate(wall.exterior.project(p)); instance(props[key], (p.x, p.y, z + (.06 if key == "ac" else .02)), math.atan2(p.y - a.y, p.x - a.x) + math.pi / 2 + (0 if key == "ac" else R.uniform(-.6, .6)), R.uniform(.7, 1.1) if key == "plant" else 1, coll)
    e, z, c, ax, ln, R = blocks.build(s, seed, solid, pane, step=6., room=room, line=line, prop=prop); m("roof").ngon([(*p, z + .08) for p in list(e.exterior.coords)[:-1]]); roof(m, c, ax, ln * .9, z, R)
    for k, x in ms.items(): x.build(f"{name}_{k}", M[k], coll=coll)


def tower(name, poly, seed, coll, floors=12, props=None, skip=None):
    """skip(x, y, етаж) = True маха частите на самия апартамент."""
    R = random.Random(seed); P = ring(poly); N = normals(P); n = len(P); per = n * .5; ms = {}
    m = lambda k: ms.setdefault(k, Mesh()); at = lambda i, d: tuple(P[i % n] + N[i % n] * d)
    units = max(6, round(per / 9.5)); zone = []                                   # вдадена тераса, после издадена стая
    for u in range(units):
        a, b = round(u * n / units), round((u + 1) * n / units); c = a + round((b - a) * R.choice((.6, .66, .72))); zone += [(a, c, 1.75, u), (c, b, .4, u)]
    pal = [[R.choice(("panel", "win", "win", "win", "dark")) for _ in range(8)] for _ in range(units * 2)]
    for f in range(floors + 1):
        z = f * FLOOR; ph = seed * 1.7 + f * .55; e = .1 + .2 * np.sin(np.arange(n) * 2 * math.pi * 3 / n + ph) + .1 * np.sin(np.arange(n) * 2 * math.pi * 7 / n - f * .9)
        if f:                                                                  # бялата плоча със заоблен ръб
            prof = [(-.05, -.34), (0, -.31), (0, .05), (-.03, .09), (-.16, .09)]
            for (d0, z0), (d1, z1) in zip(prof, prof[1:]):
                w = m("white")
                for i in range(n):
                    j = (i + 1) % n; w.quad((*at(i, e[i] + d0), z + z0), (*at(j, e[j] + d0), z + z0), (*at(j, e[j] + d1), z + z1), (*at(i, e[i] + d1), z + z1), ((i * .5, z0), (i * .5 + .5, z0), (i * .5 + .5, z1), (i * .5, z1)))
            m("soffit").ngon([(*at(i, e[i] - .05), z - .34) for i in range(n)][::-1]); m("roof" if f == floors else "tile").ngon([(*at(i, e[i] - .16), z + .02) for i in range(n)])
        if f == floors: break
        top = z + FLOOR - .34; H = top - z - .02; zz = z + .02
        for zi, (a, b, dep, u) in enumerate(zone):
            L = b - a; k = max(1, round(L * .5 / 1.35)); cut = [a + round(q * L / k) for q in range(k + 1)]; lit = R.random() < (.42 if f else .7); lm = R.choice(("lampw", "lampw", "lampn", "lampc")); cur = R.random(); q0 = zone[zi - 1][2]
            if abs(q0 - dep) > .1:                                              # страничната стена на нишата
                A, B = at(a, -min(q0, dep)), at(a, -max(q0, dep)); m("panel" if (u + f) % 3 == 0 else "plaster").quad((*A, zz), (*B, zz), (*B, top), (*A, top), ((0, 0), (1.35, 0), (1.35, H), (0, H))); m("panel" if (u + f) % 3 == 0 else "plaster").quad((*B, zz), (*A, zz), (*A, top), (*B, top))
            if zi % 2 == 0 and dep > 1 and f:                                      # матова преграда между съседни тераси
                A, B = P[a % n] - N[a % n] * .25, N[a % n]; m("plaster").box(A, (-B[1], B[0]), (-B[0], -B[1]), -.05, .05, 0, dep - .25, zz, top)
            for q in range(k):
                i, j = cut[q], cut[q + 1]; A, B = np.array(at(i, -dep)), np.array(at(j, -dep)); w = math.hypot(*(B - A)); t = (B - A) / w; o = np.array([t[1], -t[0]]); kind = pal[zi][q % 8] if f else ("win" if q % 4 else "dark")
                if dep < 1 and kind == "dark": kind = "win"
                if kind != "win":
                    m(kind).box(A, t, o, 0, w, -.2, 0, zz, top); continue
                fr = m("frame"); fr.box(A, t, o, 0, w, -.1, -.02, zz, zz + .08); fr.box(A, t, o, 0, w, -.1, -.02, top - .09, top); fr.box(A, t, o, 0, .055, -.1, -.02, zz, top); fr.box(A, t, o, w - .055, w, -.1, -.02, zz, top)
                if q % 2 and dep > 1: fr.box(A, t, o, .055, .115, -.075, .0, zz + .08, top - .09); m("alu").box(A, t, o, .075, .095, .0, .045, zz + 1.0, zz + 1.16)
                p = lambda x, y, h: (A[0] + t[0] * x + o[0] * y, A[1] + t[1] * x + o[1] * y, h); m("glass").quad(p(0, -.06, zz), p(w, -.06, zz), p(w, -.06, top), p(0, -.06, top))
                if cur < .8 and R.random() < .78:                                # перде: нагънат плат, дръпнат донякъде
                    c0, c1 = (0, w) if R.random() < .45 else ((0, w * R.uniform(.3, .6)) if q % 2 else (w * R.uniform(.4, .7), w)); key = "sheer" if cur < .62 else "drape"; S = 26; xs = np.linspace(c0, c1, S)
                    ys = -.32 + .045 * np.sin(xs * 38 + q); [m(key).quad(p(xs[s], ys[s], zz), p(xs[s + 1], ys[s + 1], zz), p(xs[s + 1], ys[s + 1], top), p(xs[s], ys[s], top)) for s in range(S - 1)]
            ia, ib = at(a, -dep - 4.2), at(b, -dep - 4.2); wall = m("room" if R.random() < .7 else "room2"); wall.quad((*ia, zz), (*ib, zz), (*ib, top), (*ia, top)); fa = at(a, -dep - .1); wall.quad((*fa, zz), (*ia, zz), (*ia, top), (*fa, top)); wall.quad((*ia, zz), (*fa, zz), (*fa, top), (*ia, top))
            if lit:
                c = (np.array(at((a + b) // 2, -dep - 1.9))); m(lm).quad((c[0] - .35, c[1] - .35, top - .06), (c[0] - .35, c[1] + .35, top - .06), (c[0] + .35, c[1] + .35, top - .06), (c[0] + .35, c[1] - .35, top - .06))
            if f and dep > 1:                                                     # парапет: стъкла между тънки стойки, алуминиева ръкохватка
                for s in range(a, b, 3):
                    j = min(s + 3, b); A, B = np.array(at(s, e[s % n] - .2)), np.array(at(j, e[j % n] - .2)); w = math.hypot(*(B - A)); t = (B - A) / w; o = np.array([t[1], -t[0]])
                    m("rail").box(A, t, o, .015, w - .015, -.008, .008, zz + .06, zz + 1.02); m("alu").box(A, t, o, 0, w, -.025, .025, zz + 1.02, zz + 1.06); m("frame").box(A, t, o, -.012, .012, -.03, -.01, zz, zz + 1.02)
            elif f:
                for s in range(a, b, 3):
                    j = min(s + 3, b); A, B = np.array(at(s, e[s % n] - .2)), np.array(at(j, e[j % n] - .2)); w = math.hypot(*(B - A)); t = (B - A) / w; o = np.array([t[1], -t[0]]); m("rail").box(A, t, o, .01, w - .01, -.008, .008, zz + .06, zz + 1.02); m("alu").box(A, t, o, 0, w, -.025, .025, zz + 1.02, zz + 1.06)
            if f and dep > 1 and props and R.random() < .75:                      # живот по терасите
                used = 0
                for key, pr in (("set", .34), ("chair", .38), ("plant", .6), ("plant", .4), ("ac", .55)):
                    if R.random() < pr:
                        i = a + round(L * (.12 + .2 * used + .06 * R.random())); used += 1; back = 1.38 if key == "ac" else 1.0
                        if i < b - 1: x, y = at(i, -back); ang = math.atan2(N[i % n][1], N[i % n][0]); instance(props[key], (x, y, zz + (.05 if key == "ac" else 0)), ang + math.pi / 2 + (0 if key == "ac" else R.uniform(-.7, .7)), 1 if key != "plant" else R.uniform(.7, 1.15), coll)
    z = floors * FLOOR                                                           # покрив: борд, машинни помещения, климатици
    w = m("white")
    for i in range(n):
        j = (i + 1) % n
        for d0, z0, d1, z1 in ((-.2, .02, -.2, .75), (-.2, .75, -.5, .75), (-.5, .75, -.5, .02)): w.quad((*at(i, d0), z + z0), (*at(j, d0), z + z0), (*at(j, d1), z + z1), (*at(i, d1), z + z1))
    c = P.mean(0); d = P - c; ax = np.linalg.eigh(d.T @ d)[1][:, 1]; ln = abs(d @ ax).max()
    roof(m, c, ax, ln, z, R)
    for k, x in ms.items(): x.build(f"{name}_{k}", M[k], coll=coll)
