"""Триизмерните сгради за „Макет“, „Отвън“ и дрона: същите очертания с по-леки детайли; светлината е изпечена в точките.
python outside.py сцена.blend папка noon,gold,night 40   пише outside.npz, outside.json, ground_<светлина>.exr, sprite_<i>.exr"""
import json, math, os, random, sys, time
import bpy, numpy as np
from shapely.geometry import Point, Polygon
from shapely.ops import unary_union
import town
from lightcar import light_car
from lib import FLOOR, GROUND, HOME, Mesh, O, REPO, U, V, height, lin, world
from towers import normals, ring

T0 = time.time(); log = lambda *a: print(f"{time.time() - T0:.0f}s", *a, flush=True)
BLEND, OUT, LIGHTS = sys.argv[1], sys.argv[2], sys.argv[3].split(","); SPP = int(sys.argv[4]) if len(sys.argv) > 4 else 48; os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=BLEND); S = bpy.context.scene; app = lambda x, y: ((x - O[0]) * U[0] + (y - O[1]) * U[1], (x - O[0]) * V[0] + (y - O[1]) * V[1])
C = {k: lin(v) for k, v in dict(white="#e6e4df", soffit="#dcdad4", tile="#a9a8a5", wood="#8d745c", dark="#3b3d40", panel="#4d5054", plaster="#d9d6cf", frame="#2c2e31", alu="#8d9195", roof="#8f8d88", steel="#b9bcbf").items()}
solid, glass = Mesh(), Mesh(); GL = []                                             # GL: тон на пердето и дали свети нощем


def pane(q, tone, lit, rail=0): glass.quad(*q, col=(tone, lit, rail))


def tower(poly, seed, floors=12, home=None):
    """home: контурът на апартамента; на неговия етаж фасадата пред него се пропуска."""
    R = random.Random(seed); P = ring(poly, 1.); N = normals(P); n = len(P); at = lambda i, d: tuple(P[i % n] + N[i % n] * d); units = max(6, round(n / 9.5)); zone = []
    for u in range(units): a, b = round(u * n / units), round((u + 1) * n / units); c = a + round((b - a) * R.choice((.6, .66, .72))); zone += [(a, c, 1.75, u), (c, b, .4, u)]
    pal = [[R.choice(("panel", "win", "win", "win", "dark")) for _ in range(8)] for _ in range(units * 2)]; own = home.buffer(1.) if home else None; mine = lambda *p: own is not None and any(own.contains(Point(q)) for q in p)
    for f in range(floors + 1):
        z = f * FLOOR; ph = seed * 1.7 + f * .55; e = .1 + .2 * np.sin(np.arange(n) * 2 * math.pi * 3 / n + ph) + .1 * np.sin(np.arange(n) * 2 * math.pi * 7 / n - f * .9); lo, hi = -.34, .09
        if home and f == 2: hi = -.03
        if home and f == 3: lo = -.26
        if f:
            for i in range(n):
                j = (i + 1) % n; q = lambda k, d, h: (*at(k, d), z + h)
                solid.quad(q(i, e[i], lo), q(j, e[j], lo), q(j, e[j], hi), q(i, e[i], hi), col=C["white"]); solid.quad(q(i, e[i], hi), q(j, e[j], hi), q(j, e[j] - .16, hi), q(i, e[i] - .16, hi), col=C["white"])
                solid.quad(q(i, -.38, lo), q(j, -.38, lo), q(j, e[j], lo), q(i, e[i], lo), col=C["soffit"]); solid.quad(q(i, -1.73, lo), q(j, -1.73, lo), q(j, -.38, lo), q(i, -.38, lo), col=C["soffit"])
                if f < floors and not (home and f == 2 and mine(P[i])): solid.quad(q(i, e[i] - .16, .02), q(j, e[j] - .16, .02), q(j, -.38, .02), q(i, -.38, .02), col=C["tile"]); solid.quad(q(i, -.38, .02), q(j, -.38, .02), q(j, -1.73, .02), q(i, -1.73, .02), col=C["tile"])
        if f == floors: break
        zz, top = z + .02, z + FLOOR - .34; H = top - zz
        for zi, (a, b, dep, u) in enumerate(zone):
            k = max(1, round((b - a) / 1.35)); cut = [a + (b - a) * q / k for q in range(k + 1)]; pt = lambda t, d: tuple((np.array(at(int(t), d)) * (1 - t % 1) + np.array(at(int(t) + 1, d)) * (t % 1))); lit = R.random() < (.42 if f else .7); warm = R.random(); cur = R.random(); q0 = zone[zi - 1][2]
            if abs(q0 - dep) > .1:
                A, B = at(a, -min(q0, dep)), at(a, -max(q0, dep)); col = C["panel" if (u + f) % 3 == 0 else "plaster"]
                if not (f == 2 and mine(A)): solid.quad((*A, zz), (*B, zz), (*B, top), (*A, top), col=col); solid.quad((*B, zz), (*A, zz), (*A, top), (*B, top), col=col)
            for q in range(k):
                A, B = np.array(pt(cut[q], -dep)), np.array(pt(cut[q + 1], -dep)); w = math.hypot(*(B - A)); t = (B - A) / w; o = np.array([t[1], -t[0]]); kind = pal[zi][q % 8] if f else ("win" if q % 4 else "dark"); p = lambda x, y, h: (A[0] + t[0] * x + o[0] * y, A[1] + t[1] * x + o[1] * y, h); draw = R.random()
                if dep < 1 and kind == "dark": kind = "win"
                if f == 2 and mine((A + B) / 2): continue
                if kind != "win": solid.quad(p(0, 0, zz), p(w, 0, zz), p(w, 0, top), p(0, 0, top), col=C[kind]); continue
                for x0, x1, h0, h1 in ((0, w, zz, zz + .09), (0, w, top - .1, top), (0, .07, zz + .09, top - .1), (w - .07, w, zz + .09, top - .1)): solid.quad(p(x0, 0, h0), p(x1, 0, h0), p(x1, 0, h1), p(x0, 0, h1), col=C["frame"])
                m = .5 if cur < .8 and draw < .78 else 1.; tone = (.55 if cur < .62 else .3) if m < 1 else 0; em = (.45 + .5 * warm) if lit else 0
                if m < 1: pane((p(.07, -.05, zz + .09), p(w * m, -.05, zz + .09), p(w * m, -.05, top - .1), p(.07, -.05, top - .1)), tone, em)
                pane((p(.07 if m == 1 else w * m, -.05, zz + .09), p(w - .07, -.05, zz + .09), p(w - .07, -.05, top - .1), p(.07 if m == 1 else w * m, -.05, top - .1)), 0, em)
            if f:
                for s in range(a, b, 2):
                    j = min(s + 2, b); A, B = at(s, e[s % n] - .2), at(j, e[j % n] - .2)
                    if f == 2 and mine(A, B): continue
                    pane(((*A, zz + .06), (*B, zz + .06), (*B, zz + 1.02), (*A, zz + 1.02)), 0, 0, 1.); A2, B2 = at(s, e[s % n] - .25), at(j, e[j % n] - .25); solid.quad((*A, zz + 1.02), (*B, zz + 1.02), (*B, zz + 1.07), (*A, zz + 1.07), col=C["alu"]); solid.quad((*A, zz + 1.07), (*B, zz + 1.07), (*B2, zz + 1.07), (*A2, zz + 1.07), col=C["alu"])
    z = floors * FLOOR; pts = [(*at(i, -.5), z + .3) for i in range(n)]; solid.ngon(pts, col=C["roof"])
    for i in range(n):
        j = (i + 1) % n
        for d0, z0, d1, z1 in ((-.2, .02, -.2, .75), (-.2, .75, -.5, .75), (-.5, .75, -.5, .3)): solid.quad((*at(i, d0), z + z0), (*at(j, d0), z + z0), (*at(j, d1), z + z1), (*at(i, d1), z + z1), col=C["white"])
    c = P.mean(0); d = P - c; ax = np.linalg.eigh(d.T @ d)[1][:, 1]; o = np.array((-ax[1], ax[0])); ln = abs(d @ ax).max()
    for k in (-.45, .3): solid.box(c + ax * ln * k, ax, o, -2.6, 2.6, -2.2, 2.2, z, z + 2.7, C["dark"]); solid.box(c + ax * ln * k, ax, o, -2.8, 2.8, -2.4, 2.4, z + 2.7, z + 2.9, C["white"])
    for k in np.linspace(-.8, .8, 12):
        if R.random() < .7: solid.box(c + ax * ln * k + o * R.uniform(-3, 3), ax, o, -.5, .5, -.2, .2, z + .3, z + 1.2, C["steel"])


T = [q for b in town.load("building") if b["num_floors"] == 12 for q in town.polys(town.geom(b)) if math.hypot(q.centroid.x, q.centroid.y) < 170]; mine = min(T, key=lambda q: math.hypot(q.centroid.x - HOME[0], q.centroid.y - HOME[1]))
plan = json.load(open(REPO + "/plans/city-park/plan.json"))["levels"][0]; cm = lambda p: world(p[0] / 100, p[1] / 100); flat = unary_union([Polygon([cm(p) for p in r["polygon"]]).buffer(.14) for r in plan["rooms"]]).buffer(.3).buffer(-.3); flat = max(town.polys(flat), key=lambda p: p.area)
order = sorted(range(len(T)), key=lambda i: T[i] is not mine); OWN_N = None
for i in order:
    q = T[i]
    if q is not mine:
        OWN_N = OWN_N or [solid.n, glass.n]; tower(list(q.exterior.coords), 3 + i); continue
    # апартаментът е до ръба: пред прозорците му и встрани от крайната стена няма нищо от сградата
    side = Polygon([world(*p) for p in ((10.98, 60), (60, 60), (60, -.4), (10.98, -.4))]); s = unary_union([q.difference(side), flat.buffer(.15)]).buffer(1.2).buffer(-1.2); s = max(town.polys(s), key=lambda p: p.area); front = Polygon([world(*p) for p in ((-.1, 30), (12, 30), (12, 7.14), (-.1, 7.14))]); s = max(town.polys(s.difference(front).union(flat.buffer(.15)).buffer(0)), key=lambda p: p.area); tower(list(s.simplify(.05).segmentize(1.).exterior.coords), 3 + i, home=flat); OWN = s
log("towers", len(solid.f), len(glass.f))
# --- съседните ниски сгради до 230 m: цветът на стената и прозорци по 3 m
rng = random.Random(9)
for r in town.load("building"):
    for p in town.polys(town.geom(r)):
        c = p.centroid; d = math.hypot(c.x + 12, c.y + 9)
        if d > 235 or p.area < 45 or (r["num_floors"] == 12 and d < 190): continue
        fl = r["num_floors"] or 0; hh = fl * 2.9 + .5 if fl else rng.choice((6, 7.5, 9)); z0 = float(height(c.x, c.y)) - .5; q = rng.uniform(.36, .62); col = (q, q * .96, q * .9); E = np.array(p.exterior.coords)[:-1, :2]; E = E if p.exterior.is_ccw else E[::-1]
        for A, B in zip(E, np.roll(E, -1, 0)):
            L = math.hypot(*(B - A)); k = max(1, round(L / 3)); t = (B - A) / (L or 1); o = np.array([t[1], -t[0]])
            for i in range(k):
                a, b = A + t * L * i / k, A + t * L * (i + 1) / k; solid.quad((*a, z0), (*b, z0), (*b, z0 + .5 + hh), (*a, z0 + .5 + hh), col=col)
                for f in range(max(1, fl)):
                    if L > 5 and (fl or i % 3 == 1): h0 = z0 + (1.4 + f * 2.9 if fl else hh * .55); x, y = a + (b - a) * .22 + o * .03, b - (b - a) * .22 + o * .03; pane(((*x, h0), (*y, h0), (*y, h0 + 1.4), (*x, h0 + 1.4)), .3 * (rng.random() < .4), .7 * (rng.random() < .35))
        for t in town.constrained_delaunay_triangles(Polygon(E)).geoms: q = np.array(t.exterior.coords)[:3, :2]; q = q if np.cross(np.append(q[1] - q[0], 0), np.append(q[2] - q[0], 0))[2] > 0 else q[::-1]; solid.ngon([(*x, z0 + .5 + hh) for x in q], col=tuple(x * .55 for x in col))
log("low", len(solid.f))
# --- дребното в парка и колите: от копията в сцената
trees, hedges = [], []
def base(m):
    b = m.node_tree.nodes.get("Principled BSDF") if m else None; c = tuple(b.inputs["Base Color"].default_value)[:3] if b and not b.inputs["Base Color"].is_linked else None; return c or {"cloth": (.76, .74, .67), "slats": C["wood"], "bwood": C["wood"]}.get(m.name.split(".")[0] if m else "", (.3, .3, .3))
cache = {}
def car(c):
    key = tuple(o.name.split(".")[0] for o in c.objects if o.type == "MESH")
    if key not in cache: cache[key] = light_car(c); log("car", c.name, len(cache[key]))
    paint = next((base(m) for o in c.objects if o.type == "MESH" for m in o.data.materials if m and m.name.startswith("paint")), (.3,) * 3); TONE = dict(glass=(.012, .015, .018), black=(.02,) * 3, chrome=(.5,) * 3, rim=(.35,) * 3, disc=(.2,) * 3, lens=(.6,) * 3, redlens=(.3, .02, .02))
    return [f for f, _ in cache[key]], [paint if n.startswith("paint") or n == "body" else TONE.get(n.lower(), (.08,) * 3) for _, n in cache[key]]
def put(o, faces):
    M = np.array(o.matrix_world); 
    for f, k in zip(*faces): p = np.c_[np.array(f), np.ones(len(f))] @ M.T; solid.ngon([tuple(x[:3]) for x in p], col=k)
bpy.context.view_layer.update(); simple = {}; SP = []; ncar = 0
for o in [x for c in ("cards", "misc") for x in bpy.data.collections[c].objects]:
    c = o.instance_collection
    if not c: continue
    n = c.name; d = math.hypot(o.location.x + 12, o.location.y + 9); kind = n.rstrip("0123456789").split(".")[0]
    if kind in ("lime", "maple", "plum", "col", "pine", "thuja"):
        o.visible_camera = d > 165
        if d < 165: SP.append(n) if n not in SP else None; a = app(o.location.x, o.location.y); trees.append([round(a[0], 2), round(o.location.z, 2), round(a[1], 2), SP.index(n), round(o.scale[0], 2)])
    elif kind == "car" and d < 165: o.hide_render = True; put(o, car(c)); ncar += 1
    elif kind in ("sunbed", "umbrella", "bench", "lamp"):
        o.hide_render = True
        if n not in simple: simple[n] = ([[tuple(v) for v in (q.data.vertices[i].co for i in p.vertices)] for q in c.objects for p in q.data.polygons], [base(q.data.materials[0]) for q in c.objects for p in q.data.polygons])
        put(o, simple[n])
    elif kind == "hedge" and d < 165: o.hide_render = True; R = random.Random(n + str(o.location)); M = np.array(o.matrix_world); hedges.append(solid.n); solid.box(M[:2, 3], M[:2, 0], M[:2, 1], -.78, .78, -.3, .3, .05, .98, tuple(x * R.uniform(.85, 1.15) for x in (.075, .125, .04)))
for n in ("pergola", "tubes", "swing", "slide"):
    q = bpy.data.objects.get(n)
    if q: q.hide_render = True; k = base(q.data.materials[0]) if n != "pergola" else C["wood"]; [solid.ngon([tuple(q.data.vertices[i].co) for i in p.vertices], col=k) for p in q.data.polygons]
log("cars", ncar, "trees", len(trees), "faces", len(solid.f))
# --- светлина
for n in ("own", "neigh"):
    for o in list(bpy.data.collections[n].objects): bpy.data.objects.remove(o)
for o in S.collection.objects:
    if o.name.startswith("town_"): o.hide_render = True
at = bpy.data.materials.new("solid"); at.use_nodes = True; b = at.node_tree.nodes["Principled BSDF"]; b.inputs["Roughness"].default_value = .8; a = at.node_tree.nodes.new("ShaderNodeAttribute"); a.attribute_name = "col"; at.node_tree.links.new(a.outputs[0], b.inputs["Base Color"]); so = solid.build("solid", at)
# светлината се мери малко навътре от ръба и на 1,5 cm пред всяко лице: точно в ъгъла лъчите тръгват от съседната стена и всичко почернява
probe = Mesh(); probe.c, probe.n = solid.c, solid.n; probe.uv = solid.uv; probe.f = solid.f; SV = np.array(solid.v)
for f in solid.f: p = SV[list(f)]; c = p.mean(0); m = np.cross(p[1] - p[0], p[2] - p[0]); probe.v += [tuple(x) for x in p + (c - p) * .14 + m / max(np.linalg.norm(m), 1e-9) * .015]
pr = probe.build("probe", at)
for k in ("camera", "diffuse", "glossy", "transmission", "volume_scatter", "shadow"): setattr(pr, "visible_" + k, False)
from towers import M as TM, materials; gm = bpy.data.materials.get("glass"); go = glass.build("glassm", gm); go.visible_shadow = False
R = S.render; R.engine = "CYCLES"; Y = S.cycles; Y.device = "CPU"; Y.samples = SPP; Y.max_bounces = 4; Y.diffuse_bounces = 3; Y.use_denoising = False; Y.sample_clamp_indirect = 6
import render_light
ONLY = os.environ.get("ONLY")                                                      # bake: само сградите; ground: само земята (пести памет)
data = {}
for L in LIGHTS if ONLY != "ground" else []:
    render_light.set_light(L); k = pr.data.color_attributes.new("b_" + L, "FLOAT_COLOR", "POINT"); pr.data.color_attributes.active_color = k; S.world.light_settings.distance = 10
    for o in bpy.context.selected_objects: o.select_set(False)
    pr.select_set(True); bpy.context.view_layer.objects.active = pr; bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT", "COLOR"}, target="VERTEX_COLORS"); v = np.zeros(len(pr.data.vertices) * 4, np.float32); pr.data.color_attributes["b_" + L].data.foreach_get("color", v); data[L] = v.reshape(-1, 4)[:, :3]; log("bake", L, "без светлина", round(float((data[L].max(1) <= 0).mean()), 3), np.percentile(data[L], [5, 50, 95]))
P = np.array(solid.v, np.float32); g = np.array(glass.v, np.float32); N = np.zeros(len(so.data.vertices) * 3, np.float32); go.data.calc_loop_triangles(); so.data.calc_loop_triangles(); I = np.zeros(len(so.data.loop_triangles) * 3, np.int32); so.data.loop_triangles.foreach_get("vertices", I)
toapp = lambda p: np.stack([(p[:, 0] - O[0]) * U[0] + (p[:, 1] - O[1]) * U[1], p[:, 2], (p[:, 0] - O[0]) * V[0] + (p[:, 1] - O[1]) * V[1]], 1)
SC = np.array(solid.c); kind = np.zeros(len(SC), np.uint8)                          # 1 дървени летви, 2 плочки, 3 жив плет, 4 покрив
for k, n in enumerate(("wood", "tile"), 1): kind[abs(SC - np.array(C[n])).max(1) < 1e-6] = k
kind[abs(SC - np.array(C["roof"])).max(1) < 1e-6] = 4
for k in hedges: kind[k:k + 24] = 3
if ONLY != "ground": np.savez(OUT + "/outside.npz", kind=kind, solid=toapp(P), index=I, glass=toapp(g), tone=np.array(glass.c, np.float32), **{"b_" + k: v for k, v in data.items()}); json.dump(dict(trees=trees, species=SP, own=OWN_N), open(OUT + "/outside.json", "w")); log("saved")
if ONLY == "bake": sys.exit()
# --- земята отгоре и дърветата като картинки
R.film_transparent = True; Y.use_denoising = True; Y.denoiser = "OPENIMAGEDENOISE"; S.view_settings.view_transform = "Raw"; R.image_settings.media_type = "MULTI_LAYER_IMAGE"; R.image_settings.file_format = "OPEN_EXR_MULTILAYER"; R.image_settings.color_depth = "32"; so.visible_camera = go.visible_camera = False; bpy.context.view_layer.use_pass_z = True
cam = bpy.data.cameras.new("top"); co = bpy.data.objects.new("top", cam); S.collection.objects.link(co); S.camera = co; cam.type = "ORTHO"; cam.clip_end = 900; ax, az = GROUND; co.location = (ax, az, 300); co.rotation_euler = (0, 0, math.atan2(U[1], U[0])); cam.ortho_scale = 300; bpy.data.collections["cards"].hide_render = False
for L in LIGHTS: render_light.set_light(L); Y.samples = 10; R.resolution_x = R.resolution_y = int(os.environ.get("GROUND", 3072)); R.resolution_percentage = 100; R.filepath = f"{OUT}/ground_{L}.exr"; bpy.ops.render.render(write_still=True); log("ground", L)
if ONLY == "ground": sys.exit()
render_light.set_light("day"); q = bpy.data.scenes.new("sprites"); q.world = S.world; q.render.engine = "CYCLES"; q.cycles.device = "CPU"; q.cycles.samples = 32; q.cycles.use_denoising = True; q.cycles.denoiser = "OPENIMAGEDENOISE"; q.render.film_transparent = True; q.render.resolution_x = q.render.resolution_y = 512; q.view_settings.view_transform = "Raw"; f = q.render.image_settings; f.media_type = "MULTI_LAYER_IMAGE"; f.file_format = "OPEN_EXR_MULTILAYER"; f.color_depth = "32"
cam = bpy.data.cameras.new("s"); co = bpy.data.objects.new("s", cam); q.collection.objects.link(co); q.camera = co; cam.type = "ORTHO"; cam.ortho_scale = 10; cam.clip_end = 200; s = render_light.sun(11.); az = math.atan2(s[1], s[0]) + .6; el = math.radians(22); co.location = (40 * math.cos(az) * math.cos(el), 40 * math.sin(az) * math.cos(el), 40 * math.sin(el) + 4.6); co.rotation_euler = (math.pi / 2 - el, 0, az + math.pi / 2)
for i, n in enumerate(SP):                                                          # 10 × 10 m картинка, основата е в средата долу
    e = bpy.data.objects.new("e", None); e.instance_type = "COLLECTION"; e.instance_collection = bpy.data.collections[n]; q.collection.objects.link(e); q.render.filepath = f"{OUT}/sprite_{i}.exr"; bpy.ops.render.render(write_still=True, scene="sprites"); bpy.data.objects.remove(e)
log("sprites", SP)
