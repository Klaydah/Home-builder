"""Съдове, мивка, баня и колело, направени от нас в Blender. Тела на въртене, тръби и заоблени кутии.
python make_ware.py <изходна папка> [имена]   Материалът се казва body/accent, за да го пребоядисва каталогът."""
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix

OUT, ONLY = sys.argv[1], sys.argv[2:]
MATS = {
    "ceramic": dict(c=(.93, .92, .89), r=.18, coat=.6), "body": dict(c=(.93, .92, .89), r=.2, coat=.6), "accent": dict(c=(.12, .13, .14), r=.4),
    "steel": dict(c=(.72, .73, .74), r=.22, m=1), "brushed": dict(c=(.6, .61, .62), r=.38, m=1), "black": dict(c=(.02, .02, .022), r=.45), "rubber": dict(c=(.018, .018, .02), r=.85),
    "wood": dict(c=(.42, .24, .12), r=.5), "glass": dict(c=(.93, .97, .97), r=.03, a=.22), "wine": dict(c=(.19, .005, .02), r=.05), "coffee": dict(c=(.06, .025, .012), r=.15),
    "white": dict(c=(.9, .9, .9), r=.35), "cloth": dict(c=(.75, .74, .7), r=.95), "copper": dict(c=(.72, .33, .2), r=.25, m=1), "red": dict(c=(.5, .03, .02), r=.3), "gloss": dict(c=(.95, .95, .94), r=.08, coat=1),
}

def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
def mat(n):
    m = bpy.data.materials.get(n)
    if m: return m
    k = MATS[n]; m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*k["c"], 1); b.inputs["Roughness"].default_value = k["r"]; b.inputs["Metallic"].default_value = k.get("m", 0); b.inputs["Coat Weight"].default_value = k.get("coat", 0); b.inputs["Coat Roughness"].default_value = .08
    if "a" in k: b.inputs["Alpha"].default_value = k["a"]; m.surface_render_method = "BLENDED"
    return m

def obj(name, bm, m, at=(0, 0, 0), rot=(0, 0, 0), smooth=40):
    me = bpy.data.meshes.new(name); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(mat(m)); o.location = at; o.rotation_euler = rot
    for p in me.polygons: p.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(smooth)); return o

def spline(pts, n=6):
    """Catmull-Rom през точките (r, z); тройка (r, z, 1) е остър ръб."""
    out = []
    for i in range(len(pts) - 1):
        p1, p2 = pts[i], pts[i + 1]; p0 = pts[i - 1] if i and len(p1) < 3 else p1; p3 = pts[i + 2] if i + 2 < len(pts) and len(p2) < 3 else p2
        for k in range(n):
            t = k / n; f = lambda a: .5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t ** 3)
            out.append((max(0, f(0)), f(1)))
    return out + [pts[-1][:2]]

def lathe(name, pts, m, seg=48, n=6, sx=1, sy=1, power=2, **kw):
    """Тяло на въртене; sx/sy и power правят овал или заоблен правоъгълник."""
    prof = spline(pts, n); bm = bmesh.new(); rings = []
    for r, z in prof:
        if r < 1e-5: rings.append([bm.verts.new((0, 0, z))]); continue
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg; c, s = math.cos(a), math.sin(a); k = (abs(c) ** power + abs(s) ** power) ** (-1 / power); ring.append(bm.verts.new((r * k * c * sx, r * k * s * sy, z)))
        rings.append(ring)
    for a, b in zip(rings, rings[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            q = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]; q = list(dict.fromkeys(q))
            if len(q) > 2: bm.faces.new(q)
    return obj(name, bm, m, **kw)

def tube(name, pts, r, m, seg=12, n=8, closed=False, **kw):
    P = [Vector(p) for p in pts]; path = []
    if n > 1:
        N = len(P)
        for i in range(N if closed else N - 1):
            g = lambda k: P[k % N] if closed else P[max(0, min(N - 1, k))]
            for k in range(n):
                t = k / n; a, b, c, d = g(i - 1), g(i), g(i + 1), g(i + 2); path.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
        if not closed: path.append(P[-1])
    else: path = P
    bm = bmesh.new(); rings = []; up = Vector((0, 0, 1)); L = len(path)
    for i, p in enumerate(path):
        t = ((path[(i + 1) % L] if closed or i < L - 1 else p) - (path[i - 1] if closed or i else p)).normalized()
        if abs(t.dot(up)) > .95: up = Vector((0, 1, 0)) if abs(t.y) < .9 else Vector((1, 0, 0))
        x = t.cross(up).normalized(); y = x.cross(t).normalized(); up = y; rr = r(i / max(1, L - 1)) if callable(r) else r
        rings.append([bm.verts.new(p + x * math.cos(2 * math.pi * k / seg) * rr + y * math.sin(2 * math.pi * k / seg) * rr) for k in range(seg)])
    for i in range(L if closed else L - 1):
        a, b = rings[i], rings[(i + 1) % L]
        for k in range(seg): bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
    if not closed: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    return obj(name, bm, m, **kw)

def box(name, size, at, m, r=.004, seg=3, rot=(0, 0, 0)):
    """at = център"""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=size, verts=bm.verts); r = min(r, min(size) * .48)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=.5, affect="EDGES"); return obj(name, bm, m, at=at, rot=rot)

def export(name):
    S = bpy.context.scene; bpy.context.view_layer.update()
    lo = min((o.matrix_world @ v.co).z for o in S.objects if o.type == "MESH" for v in o.data.vertices)
    for o in S.objects:
        if o.parent is None: o.location.z -= lo
    bpy.context.view_layer.update(); P = [o.matrix_world @ v.co for o in S.objects if o.type == "MESH" for v in o.data.vertices]
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/{name}.glb", export_apply=True, export_animations=False)
    print("SIZE", name, *[round((max(p[i] for p in P) - min(p[i] for p in P)) * 100, 1) for i in range(3)], flush=True)

# ---------- съдове ----------
PLATE = lambda R, h=.022: [(0, 0), (R * .58, 0, 1), (R * .6, .003), (R * .72, h * .45), (R, h, 1), (R * .995, h + .003, 1), (R * .72, h * .45 + .005), (R * .6, .007), (0, .006)]
BOWL = lambda R, h: [(0, .004), (R * .4, .004, 1), (R * .42, 0, 1), (R * .48, 0, 1), (R * .5, .006), (R * .8, h * .4), (R, h, 1), (R - .004, h + .001, 1), (R * .77, h * .42), (R * .45, .012), (0, .01)]
def plate(R, z=0, x=0, y=0, m="body", h=.022): lathe("plate", PLATE(R, h), m, 64, at=(x, y, z))
def bowl(R, h, z=0, x=0, y=0, m="body"): lathe("bowl", BOWL(R, h), m, 56, at=(x, y, z))
def mug(x=0, y=0, rot=0, m="body", R=.041, h=.095, fill=True):
    lathe("mug", [(0, .003), (R * .8, .003, 1), (R * .84, 0, 1), (R * .95, .004), (R, .02), (R, h, 1), (R - .0035, h + .001, 1), (R - .004, .02), (R * .7, .009), (0, .009)], m, 48, at=(x, y, 0))
    c, s = math.cos(rot), math.sin(rot); q = [(R * .97, h * .82), (R + .024, h * .8), (R + .032, h * .5), (R + .02, h * .24), (R * .97, h * .2)]
    tube("handle", [(a * c, a * s, b) for a, b in q], .0052, m, at=(x, y, 0))
    if fill: lathe("drink", [(0, h * .84), (R - .004, h * .84)], "coffee", 32, 1, at=(x, y, 0))
def wine(x=0, y=0, fill=False, s=1):
    lathe("glass", [(0, 0), (.036, 0, 1), (.036, .0015), (.008, .006), (.004, .02), (.0038, .085), (.012, .097), (.034, .12), (.041, .15), (.033, .21, 1), (.032, .21, 1), (.0398, .15), (.033, .122), (.011, .1), (0, .098)], "glass", 48, at=(x, y, 0))
    if fill: lathe("w", [(0, .1), (.012, .102), (.033, .123), (.0385, .143, 1), (0, .143)], "wine", 32, at=(x, y, 0))
def tumbler(x=0, y=0, R=.036, h=.1): lathe("glass", [(0, 0), (R * .9, 0, 1), (R * .93, .003), (R, h, 1), (R - .002, h, 1), (R * .88, .012), (0, .01)], "glass", 40, at=(x, y, 0))
def flat(name, pts, th, m, at, rot=0):
    """плосък прибор по контур (x, y)"""
    bm = bmesh.new(); f = bm.faces.new([bm.verts.new((a, b, 0)) for a, b in pts]); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, th), verts=[v for v in e["geom"] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.bevel(bm, geom=[x for x in bm.edges if len(x.link_faces) == 2 and abs(x.verts[0].co.z - x.verts[1].co.z) < 1e-6], offset=th * .35, segments=2, affect="EDGES"); return obj(name, bm, m, at=at, rot=(0, 0, rot))
def cutlery(x, y, z=0):
    H = [(-.004, -.1), (.004, -.1), (.0055, -.06), (.003, .01), (.003, .03)]; L = [(-a, b) for a, b in H[::-1] if a > 0]
    flat("fork", H[1:] + [(.011, .045), (.0115, .095), (.0085, .095), (.008, .055), (.0045, .055), (.004, .095), (.0012, .095), (.0008, .055), (-.0008, .055), (-.0012, .095), (-.004, .095), (-.0045, .055), (-.008, .055), (-.0085, .095), (-.0115, .095), (-.011, .045)] + L, .0022, "steel", (x - .165, y, z))
    flat("knife", H[1:] + [(.0085, .035), (.0095, .09), (.006, .118), (-.003, .122), (-.004, .03)] + L[1:], .002, "steel", (x + .155, y, z))
    s = [(math.sin(a) * .017, .07 - math.cos(a) * .028) for a in [math.radians(20 + 32 * i) for i in range(11)]]
    flat("spoon", H[1:-1] + s + L[1:], .0022, "steel", (x + .185, y, z))

def place_setting(): plate(.14); plate(.105, .008); bowl(.075, .05, .016); cutlery(0, 0); wine(.13, .19, True); tumbler(.05, .2)
def dinner_for_four():
    for x, y, r in ((-.36, 0, -90), (.36, 0, 90), (0, -.36, 0), (0, .36, 180)):
        before = set(bpy.data.objects); plate(.135); plate(.1, .008); cutlery(0, 0); wine(.12, .17, True)
        for o in set(bpy.data.objects) - before: o.matrix_world = Matrix.Translation((x, y, 0)) @ Matrix.Rotation(math.radians(r), 4, "Z") @ Matrix.LocRotScale(o.location, o.rotation_euler, None)
    bowl(.12, .075)
def plate_stack():
    for i in range(6): plate(.135, i * .0085)
    for i in range(4): bowl(.075, .055, i * .017, .24)
def mugs():
    mug(-.07, 0, 2.4); mug(.05, .03, -.4); mug(-.01, -.09, -1.2, fill=False)
def glasses():
    for i in range(3): wine(-.1 + i * .1, .04, i == 1)
    for i in range(3): tumbler(-.1 + i * .1, -.07)
def pot():
    R, h = .11, .13
    lathe("pot", [(0, 0), (R * .97, 0, 1), (R, .004), (R, h, 1), (R + .004, h + .002, 1), (R - .003, h + .002, 1), (R - .003, .006), (0, .005)], "steel", 64)
    lathe("lid", [(R + .002, h + .002), (R + .001, h + .006), (R * .8, h + .02), (R * .3, h + .031), (0, h + .032)], "glass", 64); lathe("rim", [(R - .004, h + .002, 1), (R + .005, h + .002, 1), (R + .005, h + .007, 1), (R - .004, h + .008, 1), (R - .004, h + .002)], "steel", 64, 1)
    lathe("knob", [(0, h + .03), (.008, h + .031), (.007, h + .04), (.018, h + .047), (.018, h + .056), (0, h + .059)], "black", 32)
    for s in (-1, 1): tube("ear", [(s * R * .97, -.034, h * .78), (s * (R + .03), -.03, h * .8), (s * (R + .035), 0, h * .8), (s * (R + .03), .03, h * .8), (s * R * .97, .034, h * .78)], .006, "black")
def pan():
    R = .135
    lathe("pan", [(0, 0), (R * .78, 0, 1), (R * .82, .003), (R, .045, 1), (R - .003, .046, 1), (R * .8, .008), (0, .005)], "black", 64)
    tube("h", [(0, -R * .97, .038), (0, -R - .04, .052), (0, -R - .12, .066), (0, -R - .2, .068)], lambda t: .007 + .005 * math.sin(t * 2.6), "wood")
def pots_set():
    pot(); before = set(bpy.data.objects); pan()
    for o in set(bpy.data.objects) - before: o.location = (.31, .05, 0)
    k = set(bpy.data.objects); R, h = .08, .085; lathe("sauce", [(0, 0), (R * .97, 0, 1), (R, .004), (R, h, 1), (R - .003, h + .001, 1), (R - .003, .006), (0, .005)], "copper", 56, at=(-.24, .02, 0)); tube("sh", [(-.24, -.055, .07), (-.24, -.12, .08), (-.24, -.22, .086)], .007, "steel")
def knife_block():
    box("b", (.1, .16, .2), (0, 0, .12), "wood", .012, rot=(math.radians(-22), 0, 0))
    for i in range(6): box("k", (.018, .028, .1), (-.03 + (i % 3) * .03, .055 - (i // 3) * .07 + .045, .245 - (i // 3) * .012 + .03), "black", .006, rot=(math.radians(-22), 0, 0))
def toaster():
    box("t", (.29, .17, .19), (0, 0, .105), "body", .045, 8)
    for y in (-.035, .035): box("s", (.2, .026, .01), (0, y, .198), "black", .004)
    box("l", (.012, .03, .03), (.152, 0, .15), "black"); lathe("k", [(0, 0), (.016, 0, 1), (.015, .014), (0, .015)], "steel", 32, at=(.145, 0, .06), rot=(0, math.pi / 2, 0))
    for x in (-.11, .11):
        for y in (-.055, .055): box("f", (.02, .02, .014), (x, y, .007), "black")
def espresso():
    box("base", (.26, .3, .05), (0, 0, .025), "body", .015); box("back", (.26, .14, .33), (0, .08, .19), "body", .02); box("top", (.26, .3, .1), (0, 0, .34), "body", .02); box("tray", (.2, .13, .008), (0, -.07, .052), "steel", .003)
    lathe("head", [(0, .24), (.034, .24, 1), (.034, .29, 1), (0, .29)], "steel", 40, 1, at=(0, -.07, 0)); lathe("pf", [(0, .222), (.028, .222, 1), (.03, .24, 1), (0, .24)], "steel", 40, 1, at=(0, -.07, 0)); tube("ph", [(0, -.1, .232), (0, -.16, .228), (0, -.22, .222)], .012, "black")
    tube("wand", [(.1, -.09, .29), (.112, -.12, .24), (.118, -.125, .12)], .004, "steel"); lathe("gauge", [(0, 0), (.024, 0, 1), (.024, .008, 1), (.02, .009), (0, .009)], "steel", 40, at=(0, -.151, .345), rot=(math.pi / 2, 0, 0))
    for x in (-.075, .075): lathe("kn", [(0, 0), (.017, 0, 1), (.015, .018), (0, .019)], "black", 32, at=(x, -.15, .345), rot=(math.pi / 2, 0, 0))
    before = set(bpy.data.objects); mug(R=.03, h=.055, m="ceramic")
    for o in set(bpy.data.objects) - before: o.location = (0, -.07, .056)
def kettle_modern():
    lathe("b", [(0, .02), (.082, .02, 1), (.085, .03), (.078, .13), (.064, .21), (.055, .225, 1), (0, .235)], "body", 56); lathe("base", [(0, 0), (.088, 0, 1), (.088, .016, 1), (0, .018)], "black", 48, 1); lathe("k", [(0, .233), (.01, .234), (.009, .246), (.014, .252), (0, .258)], "black", 28)
    tube("h", [(0, .062, .2), (0, .12, .215), (0, .135, .16), (0, .12, .07), (0, .08, .055)], .0095, "black"); tube("sp", [(0, -.06, .16), (0, -.09, .19), (0, -.115, .215)], lambda t: .017 - .009 * t, "body")
def carafe():
    lathe("g", [(0, 0), (.05, 0, 1), (.055, .008), (.056, .09), (.036, .16), (.028, .2), (.036, .245, 1), (.034, .245, 1), (.0265, .2), (.034, .16), (.053, .09), (.05, .012), (0, .01)], "glass", 48); tumbler(.11, .02); tumbler(.1, -.075)
def dish_rack():
    for z, k in ((.02, 1), (.1, 1.06)): tube("r", [(x * .2 * k, y * .15 * k, z) for x, y in ((-1, -1), (0, -1.02), (1, -1), (1.01, 0), (1, 1), (0, 1.02), (-1, 1), (-1.01, 0))], .0035, "steel", closed=True)
    for i in range(12): x = -.18 + i * .033; tube("w", [(x, -.155, .1), (x, -.15, .02), (x, .15, .02), (x, .155, .1)], .002, "steel", 8, 3)
    for i in range(5): lathe("p", PLATE(.125), "body", 56, at=(-.15 + i * .033, 0, .145), rot=(0, math.radians(82), 0))
    for i in range(2): before = set(bpy.data.objects); mug(fill=False); [setattr(o, "location", (.08 + i * .09, .06 - i * .1, .12)) or setattr(o, "rotation_euler", (math.pi, 0, .8 * i)) for o in set(bpy.data.objects) - before]
def soap_set():
    lathe("d", [(0, 0), (.034, 0, 1), (.036, .004), (.036, .12), (.03, .135), (.014, .14, 1), (.014, .152, 1), (0, .152)], "body", 48); tube("n", [(0, 0, .15), (0, 0, .172), (0, -.012, .18), (0, -.045, .176)], .0045, "accent"); lathe("c", [(0, 0), (.034, 0, 1), (.036, .1, 1), (.032, .1, 1), (.031, .008), (0, .007)], "body", 48, at=(.1, .01, 0))
    for i, m in enumerate(("red", "accent")): tube("b", [(.1 + i * .008, .01, .01), (.112 - i * .03, .02, .17)], .0035, m, n=1); box("bh", (.01, .009, .026), (.1145 - i * .035, .014, .175), "white", .002)
def towels():
    for i, m in enumerate(("body", "cloth", "body")): box("t", (.34, .24, .055), (0, 0, .03 + i * .056), m, .026, 6); box("t2", (.34, .235, .018), (0, -.004, .03 + i * .056), m, .009, 4)
def toilet_paper():
    tube("a", [(-.02, .05, .09), (-.02, 0, .09), (.0, -.01, .09), (.13, -.01, .09)], .006, "accent"); box("pl", (.05, .01, .05), (-.02, .055, .09), "accent", .003); lathe("r", [(.02, 0, 1), (.055, 0, 1), (.055, .1, 1), (.02, .1, 1), (.02, 0)], "white", 48, 1, at=(.015, -.01, .09), rot=(0, math.pi / 2, 0)); box("s", (.1, .001, .1), (.065, -.066, .045), "white", .0004)
def trash_bin():
    lathe("b", [(0, 0), (.13, 0, 1), (.135, .01), (.135, .56, 1), (.137, .565), (.137, .6), (.1, .625), (0, .632)], "body", 64); box("p", (.09, .06, .014), (0, -.15, .02), "accent", .005); lathe("ring", [(.136, .553, 1), (.139, .555), (.139, .562), (.136, .564, 1)], "accent", 64, 2)
def laundry_basket():
    lathe("b", [(0, 0), (.17, 0, 1), (.19, .02), (.215, .52, 1), (.205, .52, 1), (.18, .02), (0, .012)], "cloth", 48, sy=.75); lathe("c", [(0, .5), (.12, .52), (.2, .49)], "body", 48, sy=.75)
    for s in (-1, 1): tube("h", [(s * .2, -.05, .5), (s * .235, 0, .56), (s * .2, .05, .5)], .008, "wood")
def iron_board():
    s = [(math.sin(a) * .19, 0) for a in ()]; bm = bmesh.new(); P = [(-.19, -.6), (.19, -.6), (.19, .2), (.12, .5), (0, .66), (-.12, .5), (-.19, .2)]; pp = [Vector((x, y, 0)) for x, y in P]; f = bm.faces.new([bm.verts.new(p) for p in pp]); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, .035), verts=[v for v in e["geom"] if isinstance(v, bmesh.types.BMVert)]); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.015, segments=3, affect="EDGES"); obj("top", bm, "body", at=(0, 0, .87))
    for x in (-.12, .12): tube("l", [(x, -.5, .01), (x * .4, .4, .87)], .011, "steel", n=1); tube("l", [(x * .9, .5, .01), (x * .5, -.4, .87)], .011, "steel", n=1)
    for y in (-.5, .5): tube("f", [(-.19, y, .012), (.19, y, .012)], .012, "steel", n=1)
    lathe("i", [(0, 0), (.055, 0, 1), (.055, .012), (.04, .06), (0, .068)], "red", 40, sy=2.1, power=2.3, at=(.03, -.35, .905)); tube("ih", [(.03, -.44, .955), (.03, -.42, 1.01), (.03, -.32, 1.015), (.03, -.27, .955)], .011, "black")
def slippers():
    for s in (-1, 1):
        x = s * .065; lathe("sole", [(0, 0), (.045, 0, 1), (.047, .008), (.045, .022, 1), (0, .022)], "accent", 48, sy=2.9, power=2.5, at=(x, 0, 0))
        bm = bmesh.new(); g = [[bm.verts.new((math.cos(math.pi * i / 16) * (.045 - .012 * k / 8), -.01 - k * .0142, .02 + math.sin(math.pi * i / 16) * (.055 - .032 * (k / 8) ** 1.5))) for i in range(17)] for k in range(9)]
        for k in range(8):
            for i in range(16): bm.faces.new((g[k][i], g[k][i + 1], g[k + 1][i + 1], g[k + 1][i]))
        o = obj("up", bm, "body", at=(x, 0, 0)); o.modifiers.new("s", "SOLIDIFY").thickness = .006
# ---------- баня и кухня ----------
def faucet(x, y, z, h=.3, reach=.2, m="steel"):
    lathe("fb", [(0, 0), (.026, 0, 1), (.026, .008), (.02, .014), (.02, .08, 1), (0, .082)], m, 32, at=(x, y, z)); tube("fs", [(x, y, z + .07), (x, y, z + h * .8), (x, y - reach * .22, z + h), (x, y - reach * .75, z + h * .97), (x, y - reach, z + h * .72)], .012, m, 16)
    tube("fl", [(x + .015, y, z + .055), (x + .06, y, z + .07), (x + .1, y, z + .1)], .0065, m)
def sink_inset():
    """Мивка за вграждане: ръбът ляга на плота, коритото е надолу (z < 0)."""
    lathe("bowl", [(.262, 0, 1), (.262, .003), (.236, .003), (.23, -.004), (.224, -.02), (.218, -.16), (.2, -.182), (.03, -.186, 1), (0, -.188)], "brushed", 64, sx=1, sy=.8, power=7); lathe("dr", [(.04, -.1855, 1), (.038, -.183), (.012, -.1865), (0, -.1865)], "steel", 40); faucet(0, .178, .0, .34, .2)
def bathtub():
    lathe("t", [(0, 0), (.3, 0, 1), (.325, .012), (.35, .2), (.385, .52), (.4, .575), (.39, .585), (.37, .578), (.345, .5), (.315, .2), (.27, .15), (0, .145)], "gloss", 96, 7, sx=1, sy=2.12, power=2.6)
    lathe("d", [(0, 0), (.025, 0, 1), (.024, .004), (0, .005)], "steel", 32, at=(0, .3, .146)); tube("sp", [(.44, 0, 0), (.44, 0, .78), (.42, 0, .84), (.32, 0, .84), (.28, 0, .8)], .014, "steel", 16); lathe("fp", [(0, 0), (.04, 0, 1), (.04, .01), (0, .012)], "steel", 32, at=(.44, 0, 0)); tube("lv", [(.44, 0, .7), (.44, -.07, .72)], .008, "steel"); tube("hs", [(.44, .03, .66), (.44, .06, .74), (.43, .065, .8)], .013, "steel")
def toilet():
    # лофт през напречни сечения: основа → чаша → ръб
    S = [(0, .115, .19, -.0), (.03, .115, .19, 0), (.2, .125, .2, -.01), (.33, .165, .235, -.035), (.385, .182, .255, -.05), (.4, .184, .257, -.05)]
    bm = bmesh.new(); N = 64; rings = []
    def ring(z, a, b, cy): return [bm.verts.new((math.copysign(abs(math.cos(t)) ** .85, math.cos(t)) * a, cy + math.sin(t) * b * (1 if math.sin(t) < 0 else .86), z)) for t in [2 * math.pi * i / N for i in range(N)]]
    for z, a, b, cy in S: rings.append(ring(z, a, b, cy))
    for z, k in ((.402, .8), (.38, .74), (.3, .6), (.24, .3)): rings.append(ring(z, .184 * k, .257 * k, -.05))
    for p, q in zip(rings, rings[1:]):
        for i in range(N): bm.faces.new((p[i], p[(i + 1) % N], q[(i + 1) % N], q[i]))
    bm.faces.new(rings[-1]); o = obj("bowl", bm, "gloss", smooth=60); o.modifiers.new("s", "SUBSURF").levels = 1
    box("tank", (.37, .17, .38), (0, .245, .59), "gloss", .03, 6); box("lid", (.385, .185, .03), (0, .245, .79), "gloss", .012, 4); box("back", (.24, .2, .4), (0, .2, .2), "gloss", .03, 5); lathe("btn", [(0, 0), (.024, 0, 1), (.023, .006), (0, .007)], "steel", 32, at=(0, .245, .805))
    for z, m, t in ((.408, "gloss", .014), (.424, "gloss", .016)):
        bm = bmesh.new(); r1 = [bm.verts.new((math.copysign(abs(math.cos(t2)) ** .85, math.cos(t2)) * .185, -.05 + math.sin(t2) * .258 * (1 if math.sin(t2) < 0 else .8), 0)) for t2 in [2 * math.pi * i / N for i in range(N)]]; f = bm.faces.new(r1); e = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, 0, t), verts=[v for v in e["geom"] if isinstance(v, bmesh.types.BMVert)]); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.005, segments=3, affect="EDGES"); obj("seat", bm, m, at=(0, 0, z - .006))
def basin_vanity():
    box("cab", (.78, .46, .5), (0, .01, .55), "body", .006)
    for z in (.43, .67): box("dr", (.77, .02, .235), (0, -.228, z), "body", .004)
    box("pl", (.72, .38, .31), (0, .03, .155), "black", .004)
    box("gap", (.77, .03, .008), (0, -.215, .55), "black", .002); box("top", (.8, .48, .03), (0, 0, .815), "accent", .004)
    lathe("bas", [(0, .006), (.12, .0, 1), (.15, .012), (.2, .09), (.212, .125), (.208, .129), (.2, .126), (.186, .09), (.13, .024), (0, .016)], "gloss", 72, power=2.5, sy=.8, at=(0, -.02, .83)); lathe("d", [(0, 0), (.022, 0, 1), (.02, .004), (0, .005)], "steel", 32, at=(0, -.02, .848)); faucet(0, .19, .83, .27, .17)
def bicycle():
    R, W = .345, .53
    def V(x, z, y=0): return (y, x, z)
    A, F, BB, ST, HT, HB = V(W, R), V(-W, R), V(.1, .29), V(.24, .82), V(-.36, .84), V(-.395, .7)
    for c in (W, -W):
        tube("tyre", [V(c + math.cos(a) * R * .955, R + math.sin(a) * R * .955) for a in [2 * math.pi * i / 24 for i in range(24)]], .017, "rubber", 12, 3, True); tube("rim", [V(c + math.cos(a) * R * .9, R + math.sin(a) * R * .9) for a in [2 * math.pi * i / 24 for i in range(24)]], .009, "steel", 10, 3, True)
        lathe("hub", [(0, -.05), (.012, -.05, 1), (.012, -.035), (.02, -.03, 1), (.02, .03, 1), (.012, .035), (.012, .05, 1), (0, .05)], "steel", 20, 1, at=(0, c, R), rot=(0, math.pi / 2, 0))
        for i in range(28): a = 2 * math.pi * i / 28; s = 1 if i % 2 else -1; b = a + s * .5 * (1 if i % 4 < 2 else -1); tube("sp", [V(c + math.cos(b) * .018, R + math.sin(b) * .018, s * .028), V(c + math.cos(a) * R * .89, R + math.sin(a) * R * .89)], .0011, "steel", 5, 1)
    for a, b, r in ((BB, ST, .017), (BB, HB, .021), (ST, HT, .017), (HB, HT, .021)): tube("fr", [a, b], r, "body", 16, 1)
    for s in (-1, 1):
        tube("cs", [V(.1, .29, s * .03), V(.3, .31, s * .045), V(W, R, s * .062)], .01, "body"); tube("ss", [V(.225, .77, s * .018), V(.36, .59, s * .045), V(W, R, s * .062)], .008, "body"); tube("fk", [V(-.4, .69, s * .03), V(-.43, .62, s * .05), V(-.49, .45, s * .052), V(-W, R, s * .052)], .012, "body")
        tube("cr", [V(.1, .29, s * .06), V(.1 - s * .12, .29 - s * .12, s * .075)], .009, "steel", 10, 1); box("pd", (.09, .065, .018), (s * .125, .1 - s * .12, .29 - s * .12), "black", .004); tube("gr", [V(-.29, 1.0, s * .2), V(-.265, 1.0, s * .31)], .015, "accent")
    tube("sr", [ST, V(.265, .95)], .013, "steel", 12, 1); lathe("sad", [(0, 0), (.055, 0, 1), (.062, .012), (.05, .035), (0, .042)], "accent", 40, sy=2.1, power=2.2, at=(0, .25, .95)); tube("stem", [HT, V(-.375, .93), V(-.4, .97)], .015, "steel"); tube("bar", [V(-.29, 1.0, -.31), V(-.33, 1.0, -.18), V(-.4, .97, 0), V(-.33, 1.0, .18), V(-.29, 1.0, .31)], .0115, "steel")
    lathe("ring", [(.07, -.003, 1), (.09, -.003, 1), (.09, .003, 1), (.07, .003, 1), (.07, -.003)], "steel", 48, 1, at=(.05, .1, .29), rot=(0, math.pi / 2, 0)); lathe("cog", [(0, -.012), (.032, -.012, 1), (.026, .012, 1), (0, .012)], "steel", 24, 1, at=(.045, W, R), rot=(0, math.pi / 2, 0))
    for z0, z1 in ((.378, R + .03), (.202, R - .03)): tube("ch", [V(.1, z0, .05), V(W, z1, .046)], .003, "black", 6, 1)
    for a in range(5): t = a * 2 * math.pi / 5; tube("sr", [V(.1, .29, .05), V(.1 + math.cos(t) * .075, .29 + math.sin(t) * .075, .05)], .005, "steel", 8, 1)

JOBS = {f"own_{f.__name__}": f for f in (place_setting, dinner_for_four, plate_stack, mugs, glasses, pots_set, pan, knife_block, toaster, espresso, kettle_modern, carafe, dish_rack, soap_set, towels, toilet_paper, trash_bin, laundry_basket, iron_board, slippers, sink_inset, bathtub, toilet, basin_vanity, bicycle)}
for k, f in JOBS.items():
    if not ONLY or k in ONLY: reset(); f(); export(k)
