"""Сглобява сцената и я записва: python scene.py out.blend"""
import math, random, sys, time
import bpy, numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import unary_union
from shapely.prepared import prep
import flora, town, towers
from lib import BASE, GEO, Mesh, Nodes, height, instance, library, lin, load_model, pbr, simple, world

T0 = time.time(); log = lambda *a: print(f"{time.time() - T0:.0f}s", *a, flush=True)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; rng = random.Random(7)


def coll(n): c = bpy.data.collections.new(n); S.collection.children.link(c); return c


own, neigh, cards, misc = coll("own"), coll("neigh"), coll("cards"), coll("misc")
towers.materials(); F = flora.everything(); log("flora")
P = {k: load_model(f, k) for k, f in dict(chair="ph_modern_arm_chair_01", set="ph_outdoor_table_chair_set_01", plant="ph_potted_plant_01", ac="aircon_clean", c1="car_coupe", c2="car_sport", c3="car_concept", mono="ph_plastic_monobloc_chair_01").items()}
# --- коли: същите модели в обикновени цветове; високите са „комби“ и „джип“
cars = []
for k, paint in (("c1", "body"), ("c1", "body"), ("c1", "body"), ("c2", "body"), ("c1", "body")):
    for col in ("#e9e9e7", "#2a2c30", "#8d9298", "#6b1e22", "#24405f", "#c9ccce", "#101113", "#5b6a5a"):
        c = library(f"car{len(cars)}"); m = simple(f"paint{len(cars)}", col, .28, .35, coat=1.)
        for o in P[k].objects:
            q = o.copy()
            if o.type == "MESH":
                q.data = o.data.copy()
                for i, s in enumerate(q.data.materials):
                    if s and s.name.split(".")[0] == paint: q.data.materials[i] = m
            c.objects.link(q)
        for a, b in zip(P[k].objects, c.objects):
            if a.parent: b.parent = c.objects[list(P[k].objects).index(a.parent)]; b.matrix_parent_inverse = a.matrix_parent_inverse.copy()
        cars.append(c)
def car(x, y, z, a):
    s = rng.choice(((1, 1, 1), (1, .93, 1.12), (1.03, .97, 1.2), (1.05, 1, 1.3))); instance(rng.choice(cars), (x, y, z), a + math.pi / 2 + rng.gauss(0, .02), s, misc)
log("models")

# --- комплексът
B = [b for b in town.load("building") if b["num_floors"] == 12]; T = [q for b in B for q in town.polys(town.geom(b)) if math.hypot(q.centroid.x, q.centroid.y) < 170]
mine = min(T, key=lambda q: math.hypot(q.centroid.x - 4.9, q.centroid.y - 7.8))
for i, q in enumerate(T): towers.tower(f"tower{i}", list(q.exterior.coords), 3 + i, own if q is mine else neigh, props=P)
log("towers", len(T))
town.terrain(); town.houses(None); log("houses")
near, far, axes, foot, park = town.roads()
site = unary_union([town.geom(r).buffer(0) for r in town.load("land_use") if "Сити" in ((r["names"] or {}).get("primary") or "") and town.geom(r).distance(Point(0, 0)) < 150])
blocks = unary_union(T); others = unary_union([q for r in town.load("building") for q in town.polys(town.geom(r)) if q.distance(Point(0, 0)) < 420 and q.area > 14])
walk = unary_union([g.buffer(1.5 if g.distance(Point(-25, 50)) < 60 else 1.1, cap_style="flat") for g, _ in foot]); inner = Polygon([(-72, 150), (-112, -12), (18, -40), (52, 118)])
base = box(-400, -400, 400, 400)
pave = pbr("pave", "stone_paving", 1.6, (.72, .7, .67), 1., 1.4); asph = simple("asphalt", "#4a4b4d", .9, bump=.5, scale=45, vary=.12); cc = simple("kerb", "#a3a19b", .85, bump=.3, scale=30, vary=.08); lawn = pbr("lawn", "lawn", 2.6, (.7, .72, .55), uv=True)
n = Nodes("ground"); g = n.n("ShaderNodeNewGeometry").outputs["Position"]
slots = near.buffer(0)
aisle = unary_union([p.buffer(8.2, cap_style="flat") for p in park]).difference(blocks.buffer(3)).difference(inner.buffer(-6)) if park else Point(0, 0).buffer(.1)
hard = unary_union([near, aisle]).difference(blocks.buffer(2.5)).difference(inner.buffer(-9)); side = hard.buffer(1.9).difference(hard).difference(others)
apron = blocks.buffer(1.9).difference(blocks.buffer(-1)); pools = [town.geom(r).buffer(0) for f in ("infrastructure", "water") for r in town.load(f) if "pool" in (r["class"] or "") and town.geom(r).distance(Point(0, 0)) < 140]; pool_zone = unary_union([p.buffer(2.6) for p in pools])
walk = walk.difference(pool_zone); green = site.buffer(1).union(inner).difference(unary_union([hard, side, blocks, walk, apron, pool_zone]))
town.flat(hard, asph, .02, "asphalt"); town.flat(side, pave, .14, "sidewalk"); town.kerb(side, -.1, .14, cc, "kerbs"); town.flat(unary_union([walk, apron]).difference(hard).difference(side).difference(blocks.buffer(-1)), pave, .1, "walks"); town.flat(green, lawn, .06, "lawn"); town.kerb(green, -.05, .11, cc, "edging")
far_u = unary_union([f for f in far]).difference(hard.buffer(1)); town.flat(far_u, simple("asphalt2", "#5a5a5a", .92, vary=.15), .3, "far_roads", drape=True); log("roads")
# пътна маркировка
m = Mesh(); white = simple("paintline", "#dcdcd6", .7, vary=.06)
for g, c, d in axes:
    if d > 900 or c in ("service", "living_street"): continue
    L = g.length; w = town.WIDTH[c]
    for off in ((0,) if c not in ("primary", "trunk", "motorway") else (-w / 4, 0, w / 4)):
        t = 0
        while t < L - 3:
            a, b = np.array(g.interpolate(t).coords[0]), np.array(g.interpolate(t + 3).coords[0]); l = math.hypot(*(b - a)) or 1; u = (b - a) / l; o = np.array([u[1], -u[0]]); a, b = a + o * off, b + o * off; z = lambda q: float(height(*q)) + (.05 if d < 420 else .36); m.quad((*(a + o * .07), z(a)), (*(b + o * .07), z(b)), (*(b - o * .07), z(b)), (*(a - o * .07), z(a))); t += 9
for g in park:
    L = g.length; a, b = np.array(g.coords[0]), np.array(g.coords[-1]); l = math.hypot(*(b - a)); u = (b - a) / l; o = np.array([u[1], -u[0]])
    for t in np.arange(2.5, l - 1, 2.5):
        for s in (-1, 1):
            q = a + u * t + o * s * 5.4
            if hard.contains(Point(*q)): m.box(q, o, u, -2.4, 2.4, -.05, .05, .024, .028)
            q = a + u * (t + 1.25) + o * s * 5.5
            if rng.random() < .72 and hard.contains(Point(*q).buffer(1.6)) and near.intersection(Point(*q)).is_empty: car(*q, .02, math.atan2(o[1], o[0]) + (0 if rng.random() < .5 else math.pi))
m.build("lines", white)
nc = 0
for g, c, d in axes:                                                             # движение и паркирали край тротоара
    if d > 1700 or c in ("service", "living_street") and d > 260: continue
    L = g.length; w = town.WIDTH[c]; t = rng.uniform(0, 20)
    while t < L - 2:
        a, b = np.array(g.interpolate(t).coords[0]), np.array(g.interpolate(t + 2).coords[0]); u = (b - a) / (math.hypot(*(b - a)) or 1); o = np.array([u[1], -u[0]]); big = c in ("primary", "trunk", "motorway")
        for s in (-1, 1):
            if rng.random() < (.62 if big else .3 if c != "service" else .12):
                off = s * (rng.choice((.18, .38)) * w if big else w / 2 - 1.05); q = a + o * off
                if not (d < 200 and inner.contains(Point(*q))): car(*q, float(height(*q)) + (.03 if d < 420 else .32), math.atan2(u[1], u[0]) + (0 if s > 0 else math.pi)); nc += 1
        t += rng.uniform(7, 30) if big else rng.uniform(6, 16)
log("cars", nc)

# --- басейн с палуба, шезлонги, чадъри
deck = pbr("deck", "deck_wood", 1.3, (1.1, 1.05, 1.)); tilep = pbr("pooltile", "mosaic_marble", 1.2, (.45, .85, 1.)); n = Nodes("poolwater"); w = n.n("ShaderNodeTexNoise", {"Vector": n.n("ShaderNodeNewGeometry").outputs["Position"], "Scale": 2.2, "Detail": 3.}).outputs[0]
lp = n.n("ShaderNodeLightPath").outputs["Is Shadow Ray"]; gl = n.pbsdf(color=(.55, .88, .93), rough=.0, trans=1., ior=1.33, normal=n.n("ShaderNodeBump", {"Height": w, "Strength": .35, "Distance": .05}).outputs[0]); water = n.done(n.n("ShaderNodeMixShader", {0: lp, 1: gl, 2: n.n("ShaderNodeBsdfTransparent", {"Color": (.6, .92, .95, 1.)}).outputs[0]}).outputs[0])
bed, cloth = simple("bedframe", "#d9d7d2", .4), simple("cloth", "#e4e0d6", .9, vary=.04); sun = library("sunbed"); q = Mesh(); q.box((0, 0), (1, 0), (0, 1), -.32, .32, -.95, .35, .28, .36); q.box((0, 0), (1, 0), (0, 1), -.3, -.25, -.9, .9, 0, .28); q.box((0, 0), (1, 0), (0, 1), .25, .3, -.9, .9, 0, .28); q.build("bed", bed, coll=sun); q = Mesh(); q.quad((-.3, -.9, .38), (.3, -.9, .38), (.3, .35, .4), (-.3, .35, .4)); q.quad((-.3, .35, .4), (.3, .35, .4), (.3, .98, .78), (-.3, .98, .78)); q.quad((-.3, .98, .78), (.3, .98, .78), (.3, .4, .3), (-.3, .4, .3)); q.build("pad", cloth, coll=sun)
umb = library("umbrella"); q = Mesh(); K = 48
for i in range(K):
    a0, a1 = i / K * 2 * math.pi, (i + 1) / K * 2 * math.pi; rr = lambda a: 1.75 - .12 * abs(math.sin(a * 4)); sg = lambda a: 2.18 + .05 * abs(math.sin(a * 4)); p0, p1 = (math.cos(a0) * rr(a0), math.sin(a0) * rr(a0), sg(a0)), (math.cos(a1) * rr(a1), math.sin(a1) * rr(a1), sg(a1)); q.ngon([p0, p1, (0, 0, 2.72)]); q.quad((*p0[:2], p0[2] - .16), (*p1[:2], p1[2] - .16), p1, p0)
q.build("top", cloth, coll=umb); q = Mesh(); flora.tube(q, np.zeros(3), np.array([0, 0, 2.75]), .028, .028, 10); q.build("pole", towers.M["alu"], True, umb)
for pl in pools:
    D = pl.buffer(2.6); town.flat(D.difference(pl), deck, .13, "deck"); town.kerb(D, .0, .13, cc, "deck_edge"); town.kerb(pl, -1.4, .13, tilep, "pool_wall"); town.flat(pl, tilep, -1.35, "pool_floor"); town.flat(pl, water, .03, "pool_water"); r = pl.buffer(1.5).exterior; c = pl.centroid
    for i in range(int(r.length / 2.1)):
        if rng.random() < .75: a = r.interpolate(i * 2.1); instance(sun, (a.x, a.y, .13), math.atan2(c.y - a.y, c.x - a.x) + math.pi / 2, 1, misc)
        if i % 4 == 1: a = pl.buffer(2.2).exterior.interpolate(i * 2.1 * 1.04); instance(umb, (a.x, a.y, .13), rng.uniform(0, 6), 1, misc)
# --- детска площадка, перголи, пейки, лампи
epdm = simple("epdm", "#8a4f3a", .95, bump=.6, scale=80, vary=.15); play = [town.geom(r) for r in town.load("land_use") if r["class"] == "playground" and town.geom(r).distance(Point(0, 0)) < 130]; tub = Mesh(); red = Mesh(); yl = Mesh()
for g in play:
    town.flat(g, epdm, .09, "epdm"); c = np.array(g.centroid.coords[0]); A = np.array([1, 0]); f = lambda x, y, z: np.array([c[0] + x, c[1] + y, z])
    for x in (-3, 0, 3) if g.area > 60 else (0,):
        for s in (-.9, .9): flora.tube(tub, f(x, s, .1), f(x, s * .1, 2.3), .04, .04)
    if g.area > 60:
        flora.tube(tub, f(-3, 0, 2.3), f(3, 0, 2.3), .045, .045)
        for x in (-2, -1, 1, 2): flora.tube(tub, f(x - .2, 0, 2.3), f(x - .2, 0, .55), .008, .008, 4); flora.tube(tub, f(x + .2, 0, 2.3), f(x + .2, 0, .55), .008, .008, 4); red.box(c + [x, 0], (1, 0), (0, 1), -.24, .24, -.09, .09, .5, .54)
        for x, y in ((4, 2), (5.4, 2), (4, 3.4), (5.4, 3.4)): flora.tube(tub, f(x, y, .1), f(x, y, 2.9), .05, .05)
        yl.box(c + [4.7, 2.7], (1, 0), (0, 1), -.75, .75, -.75, .75, 1.35, 1.42); red.ngon([tuple(f(3.7, 1.7, 2.9)), tuple(f(5.7, 1.7, 2.9)), tuple(f(4.7, 2.7, 3.7))]); red.ngon([tuple(f(5.7, 1.7, 2.9)), tuple(f(5.7, 3.7, 2.9)), tuple(f(4.7, 2.7, 3.7))]); red.ngon([tuple(f(5.7, 3.7, 2.9)), tuple(f(3.7, 3.7, 2.9)), tuple(f(4.7, 2.7, 3.7))]); red.ngon([tuple(f(3.7, 3.7, 2.9)), tuple(f(3.7, 1.7, 2.9)), tuple(f(4.7, 2.7, 3.7))]); yl.quad(tuple(f(4.4, 2, 1.38)), tuple(f(5, 2, 1.38)), tuple(f(5, -.6, .3)), tuple(f(4.4, -.6, .3)))
tub.build("tubes", towers.M["steel"], True); red.build("swing", simple("pred", "#b5402f", .45)); yl.build("slide", simple("pyel", "#d6a637", .4))
wood = towers.M["wood"]; pg = Mesh(); pw = Mesh()
for r in town.load("building"):
    for g in town.polys(town.geom(r)):
        if 14 < g.area < 45 and inner.contains(g.centroid):
            e = np.array(g.minimum_rotated_rectangle.exterior.coords); a, u = e[0], e[1] - e[0]; L = math.hypot(*u); u = u / L; w = e[2] - e[1]; W = math.hypot(*w); w = w / W
            for x in (.1, L - .1):
                for y in (.1, W - .1): pg.box(a + u * x + w * y, u, w, -.07, .07, -.07, .07, .1, 2.6)
            for y in (.1, W - .1): pg.box(a + w * y, u, w, -.2, L + .2, -.05, .05, 2.6, 2.8)
            for x in np.arange(0, L + .1, .28): pg.box(a + u * x, u, w, -.03, .03, -.25, W + .25, 2.8, 2.93)
            pg.box(a + w * .7, u, w, .4, L - .4, -.25, .25, .5, .56)
bench = library("bench"); q = Mesh(); [q.box((0, 0), (1, 0), (0, 1), -.9, .9, y, y + .1, .43, .47) for y in (-.24, -.12, 0, .12)]; [q.box((0, .24), (1, 0), (0, 1), -.9, .9, 0, .035, z, z + .1) for z in (.58, .72)]; q.build("slats", wood, coll=bench); q = Mesh(); [q.box((x, 0), (1, 0), (0, 1), -.03, .03, -.25, .28, 0, .43) for x in (-.7, .7)]; q.build("legs", towers.M["frame"], coll=bench)
lamp = library("lamp"); q = Mesh(); flora.tube(q, np.zeros(3), np.array([0, 0, 3.8]), .05, .04, 12); q.box((0, 0), (1, 0), (0, 1), -.09, .09, -.55, .05, 3.8, 3.86); q.build("post", towers.M["frame"], coll=lamp); q = Mesh(); q.quad((-.07, -.05, 3.795), (-.07, -.5, 3.795), (.07, -.5, 3.795), (.07, -.05, 3.795)); q.build("led", towers.M["lampn"], coll=lamp); LAMPS = []
for g, d in foot:
    if not inner.contains(g.centroid): continue
    for t in np.arange(6, g.length, 17):
        a, b = np.array(g.interpolate(t).coords[0]), np.array(g.interpolate(min(t + 1, g.length)).coords[0]); u = b - a; u = u / (math.hypot(*u) or 1); o = np.array([u[1], -u[0]]); q = a + o * 1.8; an = math.atan2(-o[1], -o[0]) + math.pi / 2
        if walk.contains(Point(*q)) or blocks.buffer(1).contains(Point(*q)) or pool_zone.contains(Point(*q)): continue
        instance(lamp, (*q, .08), an, 1, misc); LAMPS.append((*(q - o * .3), 3.75))
        if rng.random() < .55: q = a + o * 1.95 + u * 2.5; instance(bench, (*q, .08), an, 1, misc)
pg.build("pergola", wood); log("park", len(LAMPS))

# --- зеленина: дърветата са на местата си от OpenStreetMap
ex, ey = world(8.6, 6.9); eye = Point(ex, ey); tr = [(town.geom(r).x, town.geom(r).y) for r in town.load("land") if r["class"] == "tree" and town.geom(r).distance(Point(0, 0)) < 2500]; N = 0; CARD = []
road_p, oth_p = prep(hard.buffer(.4)), prep(others.buffer(1.2))
for x, y in tr:
    d = math.hypot(x - ex, y - ey); inside = site.union(inner).contains(Point(x, y))
    if oth_p.contains(Point(x, y)): continue
    k = rng.choices(("lime", "maple", "plum", "col", "pine"), (4, 3, 1.5, 1, 1.2) if inside else (4, 5, .6, 1, .8))[0]; c = rng.choice(F[k]); s = rng.uniform(.72, .98) if inside else rng.uniform(1., 1.7); o = instance(c, (x, y, float(height(x, y)) + .05), rng.uniform(0, 6.28), s, cards if d < 48 else misc); N += 1
    if d < 48: o["card"] = len(CARD); CARD.append(o)
# храсти и жив плет край входовете и терасите на партера
gp = prep(green.buffer(-.55))
for q in T:
    r = q.buffer(3.4).exterior
    for t in np.arange(0, r.length, 1.5):
        a = r.interpolate(t); b = r.interpolate(t + .5)
        if gp.contains(a) and int(t / 21) % 3 != 2: instance(F["hedge"][0], (a.x, a.y, .05), math.atan2(b.y - a.y, b.x - a.x), (1.02, 1, rng.uniform(.93, 1.05)), misc)
        elif gp.contains(a) and rng.random() < .5: instance(rng.choice(F["bush"]), (a.x, a.y, .05), rng.uniform(0, 6), rng.uniform(.7, 1.2), misc)
for _ in range(260):
    x, y = rng.uniform(-110, 60), rng.uniform(-40, 130)
    if gp.contains(Point(x, y)) and inner.contains(Point(x, y)) and walk.distance(Point(x, y)) < 3 and not pool_zone.contains(Point(x, y)):
        for _ in range(rng.randint(2, 6)):
            a, b = x + rng.gauss(0, .8), y + rng.gauss(0, .8)
            if gp.contains(Point(a, b)): instance(rng.choice(F["bush"]), (a, b, .05), rng.uniform(0, 6), rng.uniform(.5, 1.05), misc)
g1 = prep(green.buffer(-.75).difference(pool_zone)); k = 0
for x in np.arange(ex - 46, ex + 46, .86):
    for y in np.arange(ey - 46, ey + 46, .86):
        q = Point(x + rng.uniform(-.4, .4), y + rng.uniform(-.4, .4))
        if q.distance(eye) < 46 and g1.contains(q): instance(rng.choice(F["grass"]), (q.x, q.y, .055), rng.uniform(0, 6.28), 1, misc); k += 1
log("trees", N, "cards", len(CARD), "grass", k)
# градска зеленина: там, където спътникът вижда тъмнозелено
from PIL import Image
I = np.asarray(Image.open(GEO + "/tci.png")).astype(float); allr = unary_union([near, *far]).buffer(1.5); rp = prep(allr); from shapely.strtree import STRtree
bl = [q for r in town.load("building") for q in town.polys(town.geom(r)) if q.area > 14 and q.distance(Point(0, 0)) < 3300]; tree = STRtree(bl); k = 0
for _ in range(90000):
    d = 3200 * rng.random() ** .75; a = rng.uniform(0, 6.2832); x, y = d * math.cos(a), d * math.sin(a); c = I[min(2599, int(1300 - y / 10)), min(2599, int(1300 + x / 10))]
    if d < 130 or c[1] < c[0] * .98 or c.sum() > 330 and rng.random() < .75: continue
    p = Point(x, y); z = float(height(x, y))
    if z < -BASE + .6 or site.contains(p) or rp.contains(p) or len(tree.query(p.buffer(2.2), "intersects")): continue
    kk = rng.choices(("lime", "maple", "col", "pine", "bush"), (4, 6, 1, .7, 3))[0]; instance(rng.choice(F[kk]), (x, y, z - .3), rng.uniform(0, 6.28), rng.uniform(1.0, 1.9) if kk != "bush" else rng.uniform(1.5, 3.5), misc); k += 1
log("city trees", k)
S["lamps"] = [float(v) for q in LAMPS for v in q]
bpy.ops.wm.save_as_mainfile(filepath=sys.argv[-1], compress=False); log("saved")
