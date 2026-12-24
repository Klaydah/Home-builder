"""Градът наоколо: всички сгради, улици и вода от Overture/OpenStreetMap, релеф, спътникова снимка за цвета на земята."""
import math, pickle, random
import bpy, numpy as np
from shapely import wkb, constrained_delaunay_triangles
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union, transform
from shapely.strtree import STRtree
from lib import BASE, GEO, HOME, KX, KY, Mesh, Nodes, en, height, image, instance, lin, pbr, simple

load = lambda n: pickle.load(open(f"{GEO}/{n}.pkl", "rb"))
geom = lambda r: transform(lambda x, y, z=None: en(np.asarray(x), np.asarray(y)), wkb.loads(r["geometry"]))
polys = lambda g: [g] if g.geom_type == "Polygon" else [p for p in getattr(g, "geoms", []) if p.geom_type == "Polygon"]


def flat(g, mat, z, name, coll=None, drape=False):
    """Плоска площ от shapely полигон."""
    m = Mesh()
    for p in polys(g):
        if p.area < .05: continue
        for t in constrained_delaunay_triangles(p.simplify(.02)).geoms:
            c = np.array(t.exterior.coords)[:3, :2]
            if np.cross(np.append(c[1] - c[0], 0), np.append(c[2] - c[0], 0))[2] < 0: c = c[::-1]
            h = height(c[:, 0], c[:, 1]) + z if drape else [z] * 3; m.ngon([(*q, float(w)) for q, w in zip(c, h)])
    return m.build(name, mat, coll=coll)


def kerb(g, z0, z1, mat, name):
    m = Mesh()
    for p in polys(g):
        for r in [p.exterior, *p.interiors]:
            c = np.array(r.coords)[:, :2]
            for a, b in zip(c, c[1:]): m.quad((*a, z0), (*b, z0), (*b, z1), (*a, z1)); m.quad((*b, z0), (*a, z0), (*a, z1), (*b, z1))
    m.build(name, mat)


def facades():
    """Картини на фасади, 8 полета × 4 етажа (24 × 12 m): панел, тухла, мазилка, хале; и кои прозорци светят."""
    from PIL import Image, ImageDraw, ImageFilter
    rng = random.Random(5); out = {}; S = 64
    for kind, wall in (("panel", 205), ("plaster", 225), ("modern", 235), ("hall", 215)):
        W, H = 24 * S, 12 * S; im = Image.new("RGB", (W, H), (wall,) * 3); d = ImageDraw.Draw(im); em = Image.new("RGB", (W, H)); e = ImageDraw.Draw(em)
        for f in range(4):
            for i in range(8):
                x, y = i * 3 * S, f * 3 * S; sh = rng.randint(-14, 14)
                if kind == "hall":
                    for q in range(0, 3 * S, 16): d.line([(x + q, y), (x + q, y + 3 * S)], fill=(wall - 22,) * 3, width=3)
                    if f == 1: d.rectangle([x + 10, y + 50, x + 3 * S - 10, y + 110], fill=(70, 84, 96)); 
                    if f == 1 and rng.random() < .2: e.rectangle([x + 10, y + 50, x + 3 * S - 10, y + 110], fill=(255, 235, 200))
                    continue
                d.rectangle([x, y, x + 3 * S, y + 3 * S], fill=(wall + sh,) * 3)
                bal = (i + (f % 2 if kind == "modern" else 0)) % 4 in (1, 2) if kind != "plaster" else i % 4 == 2
                x0, x1, y0, y1 = (x + 14, x + 3 * S - 14, y + 34, y + 3 * S - 8) if bal else (x + 50, x + 142, y + 48, y + 140); g = rng.randint(38, 78)
                d.rectangle([x0 - 5, y0 - 5, x1 + 5, y1 + 5], fill=(236, 236, 234)); d.rectangle([x0, y0, x1, y1], fill=(g, g + 8, g + 16)); mid = (x0 + x1) // 2
                if rng.random() < .55: d.rectangle([x0, y0, x0 + int((x1 - x0) * rng.uniform(.25, .6)), y1], fill=(168, 165, 156))
                d.rectangle([mid - 3, y0, mid + 3, y1], fill=(232, 232, 230)); d.rectangle([x0, y0, x1, y0 + 9], fill=(g // 2,) * 3)
                if bal: c = rng.choice([(190, 186, 178), (206, 200, 190), (150, 120, 96), (176, 190, 196)]); d.rectangle([x + 4, y + 3 * S - 70, x + 3 * S - 4, y + 3 * S], fill=c); d.rectangle([x + 4, y + 3 * S - 74, x + 3 * S - 4, y + 3 * S - 68], fill=(90, 90, 92))
                elif rng.random() < .3: d.rectangle([x + 8, y + 104, x + 44, y + 132], fill=(238, 238, 236)); d.ellipse([x + 14, y + 107, x + 32, y + 129], fill=(120, 120, 120))
                if rng.random() < .4: e.rectangle([x0, y0, x1, y1 - (62 if bal else 0)], fill=rng.choice([(255, 190, 110), (255, 214, 150), (235, 240, 255), (255, 170, 90)]))
                d.line([(x, y + 3 * S - 1), (x + 3 * S, y + 3 * S - 1)], fill=(wall - 40,) * 3, width=2)
        for a, n in ((im, kind), (em, kind + "_e")): a.save(f"{GEO}/f_{n}.png"); out[n] = f"{GEO}/f_{n}.png"
    return out


def facade_mat(kind, f):
    n = Nodes("f_" + kind); uv = n.n("ShaderNodeTexCoord").outputs["UV"]; uv = n.n("ShaderNodeVectorMath", {0: uv, 1: (1 / 24, 1 / 12, 1)}, operation="MULTIPLY").outputs[0]; t = n.n("ShaderNodeTexImage", {0: uv}, image=image(f[kind])).outputs[0]
    c = n.n("ShaderNodeAttribute", attribute_name="col").outputs[0]; col = n.n("ShaderNodeVectorMath", {0: t, 1: c}, operation="MULTIPLY").outputs[0]
    sat = n.n("ShaderNodeSeparateColor", {0: t}).outputs[0]; r = n.n("ShaderNodeMapRange", {"Value": sat, "From Min": .02, "From Max": .2, "To Min": .08, "To Max": .85}).outputs[0]
    e = n.n("ShaderNodeEmission", {"Color": n.n("ShaderNodeTexImage", {0: uv}, image=image(f[kind + "_e"])).outputs[0], "Strength": 0.}, name="E").outputs[0]; n.m["power"] = 1.6
    return n.done(n.n("ShaderNodeAddShader", {0: n.pbsdf(color=col, rough=r), 1: e}).outputs[0])


def houses(skip_ids_near, lodR=6500):
    """Сградите: височина от данните или по площ; малките къщи получават четирискатен керемиден покрив."""
    F = facades(); mats = {k: facade_mat(k, F) for k in ("panel", "plaster", "modern", "hall")}; mats["roof"] = simple("froof", "#77736c", .95, vary=.25, scale=4, bump=.3); n = Nodes("tiles"); c = n.n("ShaderNodeAttribute", attribute_name="col").outputs[0]; w = n.n("ShaderNodeTexWave", {0: n.n("ShaderNodeTexCoord").outputs["UV"], "Scale": 1.1, "Distortion": .6}).outputs[1]
    mats["tiles"] = n.done(n.pbsdf(color=n.n("ShaderNodeVectorMath", {0: c, "Scale": n.n("ShaderNodeMapRange", {"Value": w, "To Min": .72, "To Max": 1.1}).outputs[0]}, operation="SCALE").outputs[0], rough=.8, normal=n.n("ShaderNodeBump", {"Height": w, "Strength": .5, "Distance": .05}).outputs[0])); mats["trim"] = simple("ftrim", "#46494d", .5); mats["shop"] = simple("fshop", "#20262b", .08, coat=1.); ms = {k: Mesh() for k in mats}; rng = random.Random(3)
    tint = [(1, 1, 1), (1, .96, .88), (.98, .9, .78), (.92, .94, .97), (1, .9, .82), (.86, .9, .84), (.95, .86, .72), (.8, .82, .86)]; red = ["#9c4a32", "#a85a3c", "#8a4230", "#b0664a", "#7d5344"]; keep = []
    for r in load("building"):
        for p in polys(geom(r)):
            c = p.centroid; d = math.hypot(c.x, c.y); a = p.area
            if a < 14 or d > lodR or (d < 130 and a < 45) or (r["num_floors"] == 12 and d < 170): continue
            keep.append(p) if d < 1500 else None; q = p.minimum_rotated_rectangle; e = np.array(q.exterior.coords) if q.geom_type == "Polygon" else None
            if e is None: continue
            s1, s2 = math.hypot(*(e[1] - e[0])), math.hypot(*(e[2] - e[1])); lo, hi = min(s1, s2), max(s1, s2); cl = r["class"] or ""; ind = c.y < -c.x * .25 - 95 and c.y > -1100 and c.x < 1500 or cl in ("industrial", "warehouse", "commercial", "retail", "supermarket") or d < 420 and a > 250 and not cl
            fl = r["num_floors"] or (r["height"] or 0) / 3 or (0 if ind else 8 if lo > 9 and hi > 34 and a > 420 else rng.choice((5, 6, 7)) if a > 330 else rng.choice((3, 4)) if a > 190 else rng.choice((2, 2, 3)) if a > 60 else 1)
            hh = fl * 2.9 + .5 if fl else rng.choice((6, 7.5) if d < 420 else (6, 7.5, 9, 11)) if a > 300 else 4.2; g = float(height(c.x, c.y)); z0, z1 = g - 3, g + hh; k = "hall" if ind and not r["num_floors"] else "panel" if fl >= 6 else "plaster" if fl < 5 else rng.choice(("plaster", "modern")); t = rng.choice(tint); v = rng.uniform(.8, 1.05); t = tuple(x * v for x in t)
            own = math.hypot(c.x - HOME[0], c.y - HOME[1]) < 160 and not cl; hip = fl and fl <= 4 and not own and a / q.area > .72 and lo > 4 and a < 420; P = np.array((q if hip else p).exterior.coords)[:-1, :2]
            if Polygon(P).exterior.is_ccw is False: P = P[::-1]
            u = rng.randint(0, 7) * 3.
            for i in range(len(P)):
                A, B = P[i], P[(i + 1) % len(P)]; L = math.hypot(*(B - A)); K = max(1, round(L / 3)) * 3 if L > 2 else L; ms[k].quad((*A, z0), (*B, z0), (*B, z1), (*A, z1), ((u, -3.), (u + K, -3.), (u + K, hh), (u, hh)), t); u += K
            if "HomeMax" in ((r["names"] or {}).get("primary") or ""):                    # магазинът отсреща: тъмен борд, витрини и рампи
                for i in range(len(P)):
                    A, B = P[i], P[(i + 1) % len(P)]; L = math.hypot(*(B - A)); ax = (B - A) / (L or 1); o = (ax[1], -ax[0]); ms["trim"].box(A, ax, o, -.12, L + .12, -.05, .12, z1 - .95, z1 + .25)
                    for x in np.arange(5, L - 9, 13.5) if L > 20 else (): ms["shop"].box(A, ax, o, x, x + 7.6, -.05, .06, g + .1, g + 3.4); ms["trim"].box(A, ax, o, x - .3, x + 7.9, .0, 1.3, g + 3.45, g + 3.65)
            if hip:
                i = 0 if s1 > s2 else 1; E = [np.array(P[(i + j) % 4]) for j in range(4)]; C = sum(E) / 4; E = [C + (x - C) * (1 + 1.0 / lo) for x in E]
                if math.hypot(*(E[1] - E[0])) < math.hypot(*(E[2] - E[1])): E = E[1:] + E[:1]
                ax = (E[1] - E[0]); L = math.hypot(*ax); ax /= L; W = math.hypot(*(E[2] - E[1])); r0, r1 = (E[0] + E[3]) / 2 + ax * W / 2 * .95, (E[1] + E[2]) / 2 - ax * W / 2 * .95; rz = z1 + W * .5 * .55; col = tuple(x * rng.uniform(.8, 1.15) for x in lin(rng.choice(red))); T = ms["tiles"]
                T.quad((*E[0], z1), (*E[1], z1), (*r1, rz), (*r0, rz), ((0, 0), (L, 0), (L - W / 2, W * .6), (W / 2, W * .6)), col); T.quad((*E[2], z1), (*E[3], z1), (*r0, rz), (*r1, rz), ((0, 0), (L, 0), (L - W / 2, W * .6), (W / 2, W * .6)), col); T.ngon([(*E[1], z1), (*E[2], z1), (*r1, rz)], [(0, 0), (W, 0), (W / 2, W * .6)], col); T.ngon([(*E[3], z1), (*E[0], z1), (*r0, rz)], [(0, 0), (W, 0), (W / 2, W * .6)], col); ms["plaster"].ngon([(*x, z1 - .02) for x in E][::-1], None, (.8, .8, .8))
            else:
                try: tri = constrained_delaunay_triangles(Polygon(P)).geoms
                except Exception: continue
                for y in tri:
                    x = np.array(y.exterior.coords)[:3, :2]; x = x if np.cross(np.append(x[1] - x[0], 0), np.append(x[2] - x[0], 0))[2] > 0 else x[::-1]; ms["roof"].ngon([(*b, z1 - .5) for b in x])
                if fl >= 5 and a > 200:
                    for q1 in (.25, .7): b = (e[0] * (1 - q1) + e[1] * q1 + e[2] * q1 + e[3] * (1 - q1)) / 2; ax = (e[1] - e[0]) / s1; ms["plaster"].box(b, ax, (-ax[1], ax[0]), -2.2, 2.2, -1.8, 1.8, z1 - .5, z1 + 2.3, t)
                if d < 700 and a > 400:
                    for _ in range(int(min(40, a / 160))):
                        x, y = rng.uniform(*p.bounds[::2]), rng.uniform(*p.bounds[1::2])
                        if p.buffer(-2).contains(Point(x, y)): ax = (e[1] - e[0]) / s1; ms["plaster"].box((x, y), ax, (-ax[1], ax[0]), -rng.uniform(.5, 1.6), rng.uniform(.5, 1.6), -.6, .6, z1 - .5, z1 + rng.uniform(.4, 1.3), (.9, .9, .9))
    for k, m in ms.items(): m.build("town_" + k, mats[k])
    return keep


def terrain():
    """Релефът с цвета от Sentinel-2; водата е отделна равнина."""
    n = Nodes("terrain"); g = n.n("ShaderNodeNewGeometry").outputs["Position"]; uv = n.n("ShaderNodeVectorMath", {0: n.n("ShaderNodeVectorMath", {0: g, 1: (1 / 26000, 1 / 26000, 0)}, operation="MULTIPLY").outputs[0], 1: (.5, .5, 0)}, operation="ADD").outputs[0]; t = n.n("ShaderNodeTexImage", {0: uv}, image=image(GEO + "/tci.png", True), extension="EXTEND", interpolation="Cubic").outputs[0]
    z = n.n("ShaderNodeTexNoise", {"Vector": g, "Scale": .35, "Detail": 8.}).outputs[0]; k = n.n("ShaderNodeMapRange", {"Value": z, "From Min": .3, "From Max": .7, "To Min": .26, "To Max": .5}).outputs[0]; c = n.n("ShaderNodeVectorMath", {0: t, "Scale": k}, operation="SCALE").outputs[0]
    mat = n.done(n.pbsdf(color=n.n("ShaderNodeVectorMath", {0: c, 1: (.012, .014, .01)}, operation="ADD").outputs[0], rough=.95, normal=n.n("ShaderNodeBump", {"Height": z, "Strength": .5, "Distance": .4}).outputs[0]))
    ax = np.sign(np.linspace(-1, 1, 701)) * abs(np.linspace(-1, 1, 701)) ** 2.2 * 24000; E, N = np.meshgrid(ax, ax); H = height(E, N) - .35; S = len(ax); me = bpy.data.meshes.new("terrain"); i = np.arange(S * S).reshape(S, S); f = np.stack([i[:-1, :-1], i[:-1, 1:], i[1:, 1:], i[1:, :-1]], -1).reshape(-1, 4); me.from_pydata(np.stack([E, N, H], -1).reshape(-1, 3).tolist(), [], f.tolist()); me.polygons.foreach_set("use_smooth", np.ones(len(f), bool)); me.materials.append(mat); bpy.context.scene.collection.objects.link(bpy.data.objects.new("terrain", me))
    n = Nodes("sea"); g = n.n("ShaderNodeNewGeometry").outputs["Position"]; w = n.n("ShaderNodeTexNoise", {"Vector": g, "Scale": .12, "Detail": 9., "Roughness": .62}).outputs[0]; sea = n.done(n.pbsdf(color=lin("#1d4a55"), rough=.16, spec=.5, normal=n.n("ShaderNodeBump", {"Height": w, "Strength": .35, "Distance": .5}).outputs[0])); m = Mesh(); q = 60000; m.quad((-q, -q, -BASE), (q, -q, -BASE), (q, q, -BASE), (-q, q, -BASE)); m.build("sea", sea)


WIDTH = dict(motorway=22, trunk=18, primary=17, secondary=12, tertiary=9, residential=6.5, unclassified=7, service=5.5, living_street=5.5)


def roads(R=5200):
    """Улиците като площи; връща и осите им за колите."""
    near, far, ax, foot, park = [], [], [], [], []
    for r in load("segment"):
        g = geom(r); c = r["class"]
        if g.geom_type != "LineString" or not g.intersects(box(-R, -R, R, R)): continue
        nm = (r["names"] or {}).get("primary") or ""; d = g.distance(Point(0, 0))
        if "Аспарухов" in nm and c in ("motorway", "trunk", "primary"): continue
        if c in WIDTH:
            (near if d < 420 else far).append(g.buffer(WIDTH[c] / 2, cap_style="round", quad_segs=4)); ax.append((g, c, d))
            if c == "service" and d < 190 and 12 < g.length < 60: park.append(g)
        elif c in ("footway", "path", "pedestrian", "cycleway", "steps") and d < 420: foot.append((g, d))
    return unary_union(near), far, ax, foot, park
