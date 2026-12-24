"""Дървета, храсти и трева, израснали в кода: клони + истински отделни листа. Всеки вид е колекция за копиране."""
import math
import numpy as np
from lib import Mesh, Nodes, library, lin, simple


def leaf_mat(name, a, b, trans=.35, field=False):
    n = Nodes(name)
    r = n.n("ShaderNodeAttribute", attribute_name="col").outputs[0]
    o = n.n("ShaderNodeObjectInfo").outputs["Random"]
    if field:                                                                    # тревата се мени плавно по място, не на квадрати
        o = n.n("ShaderNodeMapRange", {"Value": n.n("ShaderNodeTexNoise", {"Vector": n.n("ShaderNodeNewGeometry").outputs["Position"], "Scale": .22, "Detail": 6.}).outputs[0], "From Min": .3, "From Max": .7}).outputs[0]
    t = n.n("ShaderNodeSeparateColor", {0: r}).outputs[0]
    m = n.n("ShaderNodeMix", {"Factor": t, "A": (*lin(a), 1.), "B": (*lin(b), 1.)}, data_type="RGBA").outputs[2]
    h = n.n("ShaderNodeHueSaturation", {"Hue": n.n("ShaderNodeMapRange", {"Value": o, "To Min": .485, "To Max": .515}).outputs[0], "Value": n.n("ShaderNodeMapRange", {"Value": o, "To Min": .8, "To Max": 1.2}).outputs[0], "Color": m}).outputs[0]
    p = n.pbsdf(color=h, rough=.45, spec=.35)
    tr = n.n("ShaderNodeBsdfTranslucent", {"Color": n.n("ShaderNodeVectorMath", {0: h, 1: (1.5, 1.7, .6)}, operation="MULTIPLY").outputs[0]}).outputs[0]
    return n.done(n.n("ShaderNodeMixShader", {0: trans, 1: p, 2: tr}).outputs[0])


def tube(m, p0, p1, r0, r1, k=7):
    d = p1 - p0; L = np.linalg.norm(d) or 1e-6; d = d / L
    a = np.cross(d, [0, 0, 1] if abs(d[2]) < .9 else [1, 0, 0]); a /= np.linalg.norm(a); b = np.cross(d, a)
    ring = lambda c, r: [tuple(c + (a * math.cos(t) + b * math.sin(t)) * r) for t in np.linspace(0, 2 * math.pi, k, endpoint=False)]
    A, B = ring(p0, r0), ring(p1, r1)
    for i in range(k): j = (i + 1) % k; m.quad(A[i], A[j], B[j], B[i], ((i / k, 0), ((i + 1) / k, 0), ((i + 1) / k, L), (i / k, L)))


def leaves(P, N, size, rng, shade, long=1.7):
    """P точки, N посоки: по едно сгънато листо от две лица."""
    n = len(P); up = rng.normal(size=(n, 3)); a = np.cross(N, up); a /= np.linalg.norm(a, axis=1)[:, None] + 1e-9
    b = np.cross(N, a); s = (size * rng.uniform(.65, 1.25, n))[:, None]
    v0, v2 = P - b * s * long / 2, P + b * s * long / 2; v1, v3 = P + a * s * .5 + N * s * .18, P - a * s * .5 + N * s * .18
    m = Mesh(); V = np.stack([v0, v1, v2, v3], 1).reshape(-1, 3); m.v = [tuple(x) for x in V]; m.n = len(m.v)
    f = np.arange(n)[:, None] * 4; F = np.concatenate([f + [0, 1, 2], f + [0, 2, 3]], 1).reshape(-1, 3); m.f = [tuple(x) for x in F]; m.uv = [(0, 0)] * (len(F) * 3); c = np.repeat(shade, 4); m.c = np.stack([c, c, c], 1)
    return m


def broad(name, H, R, seed, leaf, bark, n=42000, size=.075, clear=.3, dens=1., column=False):
    """Широколистно: стъбло, основни клони, кичури листа по краищата им."""
    rng = np.random.default_rng(seed); c = library(name); w = Mesh(); base = H * clear
    top = np.array([rng.normal(0, .15), rng.normal(0, .15), H * .86]); trunk = [np.zeros(3), np.array([*(top[:2] * .3), base]), np.array([*(top[:2] * .6), H * .6]), top]; r = H * .016
    for i in range(3): tube(w, trunk[i], trunk[i + 1], r * (1, .78, .5)[i], r * (.78, .5, .12)[i], 10)
    clumps = []
    for i in range(int(46 * dens)):
        t = rng.uniform(0, 1) ** .85; z0 = base * .9 + (H * .8 - base) * t; s = trunk[1] + (top - trunk[1]) * ((z0 - base) / (H * .86 - base) if z0 > base else 0)
        a = i * 2.39996 + rng.normal(0, .35); prof = (math.sin(math.pi * min(1, .16 + .8 * t)) ** .7 if not column else 1 - .75 * t); L = R * prof * rng.uniform(.62, 1.03)
        e = np.array([s[0] + math.cos(a) * L, s[1] + math.sin(a) * L, z0 + L * rng.uniform(.25, .7) * (1 if not column else 2.2)]); mid = (s + e) / 2 + [0, 0, -.08 * L]
        tube(w, s, mid, r * .34 * (1 - .5 * t), r * .2, 6); tube(w, mid, e, r * .2, r * .05, 5)
        for q in (e, mid * .35 + e * .65, mid): clumps.append((q, R * rng.uniform(.2, .34) * (1.15 if q is e else .8)))
        for _ in range(3):
            q = e + rng.normal(0, .22 * R, 3) * [1, 1, .7]; tube(w, mid * .3 + e * .7, q, r * .08, r * .03, 4); clumps.append((q, R * rng.uniform(.14, .25)))
    clumps.append((top, R * .3)); rad = np.array([x[1] for x in clumps]); pick = rng.choice(len(clumps), n, p=rad ** 2 / (rad ** 2).sum())
    d = rng.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; k = rng.uniform(.25, 1, n) ** .45
    P = np.array([x[0] for x in clumps])[pick] + d * (rad[pick] * k)[:, None] * [1, 1, .78]; P[:, 2] = np.maximum(P[:, 2], base * .75)
    N = d * .8 + rng.normal(0, .55, (n, 3)) + [0, 0, .5]; N /= np.linalg.norm(N, axis=1)[:, None]
    leaves(P, N, size, rng, np.clip(.25 + .5 * k * (d[:, 2] * .5 + .5) + rng.normal(0, .17, n), 0, 1)).build(name + "_l", leaf, coll=c); w.build(name + "_w", bark, True, c)
    return c


def conifer(name, H, R, seed, leaf, bark, n=60000):
    rng = np.random.default_rng(seed); c = library(name); w = Mesh(); tube(w, np.zeros(3), np.array([0, 0, H * .98]), H * .016, .01, 9)
    P, N, s = [], [], []
    for i in range(170):
        t = (i + rng.uniform()) / 170; z = H * (.1 + .88 * t); a = i * 2.39996; L = R * (1 - t) ** .85 * rng.uniform(.8, 1.1) + .08; e = np.array([math.cos(a) * L, math.sin(a) * L, z - L * .22]); tube(w, np.array([0, 0, z]), e, .025 * (1.1 - t), .006, 4)
        k = int(n / 170 * (L / R + .15)); u = rng.uniform(.12, 1, k) ** .7; side = rng.normal(0, .13 * L + .03, k); q = np.array([0, 0, z]) + (e - [0, 0, z]) * u[:, None]; q[:, 0] += -math.sin(a) * side; q[:, 1] += math.cos(a) * side; q[:, 2] += rng.normal(0, .05, k) - abs(side) * .25; P.append(q); N.append(rng.normal(0, .4, (k, 3)) + [0, 0, 1]); s.append(np.clip(.2 + .7 * u + rng.normal(0, .12, k), 0, 1))
    P, N, s = np.concatenate(P), np.concatenate(N), np.concatenate(s); N /= np.linalg.norm(N, axis=1)[:, None]
    leaves(P, N, .035, rng, s, 4.).build(name + "_l", leaf, coll=c); w.build(name + "_w", bark, True, c)
    return c


def bush(name, R, H, seed, leaf, n=16000, size=.045, box=None):
    """Храст; с box е подрязан жив плет."""
    rng = np.random.default_rng(seed); c = library(name)
    if box:
        P = rng.uniform(-1, 1, (n, 3)); ax = rng.integers(0, 3, n); P[np.arange(n), ax] = np.sign(P[np.arange(n), ax]) * rng.uniform(.82, 1.03, n); d = P.copy(); P = P * [box[0] / 2, box[1] / 2, H / 2] + [0, 0, H / 2]; P += rng.normal(0, .015, P.shape)
    else:
        d = rng.normal(size=(n, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; d[:, 2] = abs(d[:, 2]); lump = 1 + .16 * np.sin(d[:, 0] * 7 + seed) * np.sin(d[:, 1] * 6) + .1 * np.sin(d[:, 2] * 11); P = d * (rng.uniform(.4, 1, n) ** .35 * lump)[:, None] * [R, R, H]
    N = d + rng.normal(0, .6, (n, 3)); N /= np.linalg.norm(N, axis=1)[:, None]
    leaves(P, N, size, rng, np.clip(rng.uniform(.1, .8, n), 0, 1)).build(name + "_l", leaf, coll=c); return c


def grass(name, seed, leaf, side=1.5, n=5200, h=.05):
    rng = np.random.default_rng(seed); c = library(name); m = Mesh(); t, q = rng.uniform(0, 6.2832, n), side * .62 * rng.uniform(0, 1, n) ** .6; x, y = q * np.cos(t), q * np.sin(t); a = rng.uniform(0, 6.283, n); hh = h * rng.uniform(.5, 1.35, n); b = rng.normal(0, .5, (2, n)) * hh; w = .0028
    V = np.stack([np.stack([x - np.cos(a) * w, y - np.sin(a) * w, 0 * x], 1), np.stack([x + np.cos(a) * w, y + np.sin(a) * w, 0 * x], 1), np.stack([x + b[0], y + b[1], hh], 1)], 1).reshape(-1, 3)
    m.v = [tuple(q) for q in V]; m.f = [(i, i + 1, i + 2) for i in range(0, 3 * n, 3)]; m.uv = [(0, 0)] * (3 * n); s = np.repeat(rng.uniform(0, 1, n), 3); m.c = np.stack([s, s, s], 1); m.n = 3 * n; m.build(name, leaf, coll=c); return c


def everything():
    bark, pale = simple("bark", "#5b4a3b", .9, bump=.6, scale=60, vary=.2), simple("bark_pale", "#8a8074", .85, bump=.5, scale=50, vary=.25)
    lime, maple, dark, pine, box, red, gr = (leaf_mat(*a) for a in (("lf_lime", "#33501c", "#6f8f35", .4), ("lf_maple", "#2c4a1c", "#5e8230"), ("lf_dark", "#243b1a", "#4b6a2c", .25), ("lf_pine", "#1c3320", "#3f5e38", .12), ("lf_box", "#2a4418", "#5a7d2c", .25), ("lf_red", "#43222a", "#74403c", .3), ("lf_grass", "#3c5422", "#7b8f45", .35, True)))
    T = dict(lime=[broad(f"lime{i}", 6.2 + i * .5, 2.1 + .2 * i, 10 + i, lime, pale) for i in range(3)], maple=[broad(f"maple{i}", 7 + i, 2.6 + .3 * i, 20 + i, maple, bark, 52000, .085) for i in range(3)],
             plum=[broad("plum", 4.6, 1.8, 31, red, bark, 34000, .06)], col=[broad(f"col{i}", 7.5, 1.05, 40 + i, dark, bark, 38000, .06, .12, 1.3, True) for i in range(2)],
             pine=[conifer("pine0", 7.5, 2.1, 50, pine, bark), conifer("thuja", 4.2, .75, 51, pine, bark, 38000)],
             bush=[broad(f"bush{i}", 1.15 + .2 * (i % 3), .72 + .1 * (i % 2), 60 + i, (box, dark, lime, red, dark)[i], bark, 15000, .036, .1, .42) for i in range(5)], hedge=[bush("hedge", 0, .95, 70, box, 15000, .04, (1.55, .6))], grass=[grass(f"grass{i}", 80 + i, gr) for i in range(3)])
    return T
