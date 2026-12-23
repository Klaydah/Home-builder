"""Меки мебели, направени от нас в Blender: симулация на плат за завивки, възглавници, дивани и пердета.
Пуска се с: python make_soft.py <папка с текстури> <изходна папка> [имена]
Материалите се казват body/linen/blanket/frame/leg: сайтът ги пребоядисва по варианта от каталога."""
import bpy, bmesh, math, sys, random
from mathutils import Vector, noise

TEX, OUT = sys.argv[1], sys.argv[2]
ONLY = sys.argv[3:]
S = bpy.context.scene

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    global S
    S = bpy.context.scene
    S.frame_start, S.frame_end = 1, 90

def material(name, color, tex=None, rough=0.9):
    m = bpy.data.materials.get(name)
    if m: return m
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1); b.inputs["Roughness"].default_value = rough
    if tex:
        c = nt.nodes.new("ShaderNodeTexImage"); c.image = bpy.data.images.load(f"{TEX}/{tex}/color.webp")
        mul = nt.nodes.new("ShaderNodeMix"); mul.data_type = "RGBA"; mul.blend_type = "MULTIPLY"; mul.inputs[0].default_value = 1
        nt.links.new(c.outputs[0], mul.inputs[6]); mul.inputs[7].default_value = (*color, 1)
        nt.links.new(mul.outputs[2], b.inputs["Base Color"])
        n = nt.nodes.new("ShaderNodeTexImage"); n.image = bpy.data.images.load(f"{TEX}/{tex}/normal.webp"); n.image.colorspace_settings.name = "Non-Color"
        nm = nt.nodes.new("ShaderNodeNormalMap"); nt.links.new(n.outputs[0], nm.inputs["Color"]); nt.links.new(nm.outputs[0], b.inputs["Normal"])
    return m

def apply(o):
    """Замразява модификаторите в самата мрежа."""
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
    o.modifiers.clear(); o.data = me
    for p in me.polygons: p.use_smooth = True
    return o

def link(name, me, mat):
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o)
    if mat: me.materials.append(mat)
    return o

def block(name, size, at, mat, r=0.02, seg=3, cuts=0):
    """Кутия със заоблени ръбове; at = център на дъното."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    r = min(r, min(size) * .49)
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=.5, affect="EDGES")
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(name, me, mat); o.location = (at[0], at[1], at[2] + size[2] / 2)
    for p in me.polygons: p.use_smooth = True
    return o

def collide(o, thick=.004):
    o.modifiers.new("c", "COLLISION"); o.collision.thickness_outer = thick; o.collision.cloth_friction = 30

def cloth(o, mass=.4, bend=.6, tension=12, pressure=0, quality=8, self_c=False, shrink=0, gravity=1.0, thick=.004):
    c = o.modifiers.new("cl", "CLOTH"); s = c.settings
    s.quality = quality; s.mass = mass; s.tension_stiffness = s.compression_stiffness = tension; s.shear_stiffness = tension / 2; s.bending_stiffness = bend
    s.tension_damping = s.compression_damping = 8; s.bending_damping = 1; s.air_damping = 2; s.effector_weights.gravity = gravity
    if pressure: s.use_pressure = True; s.uniform_pressure_force = pressure
    s.shrink_min = shrink
    k = c.collision_settings; k.collision_quality = 4; k.distance_min = thick; k.use_self_collision = self_c; k.self_distance_min = thick
    c.point_cache.frame_end = 90
    return c

def run(n=60):
    for f in range(1, n + 1): S.frame_set(f)

def puff(name, w, d, h, at, mat, rot=(0, 0, 0), cut=26, pressure=6, shrink=-.06, frames=26, gravity=.15, seam=True):
    """Възглавница: калъф, надут отвътре. shrink < 0 дава излишен плат, от него идват гънките."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    n = max(w, d) / cut
    for ax, L in ((0, w), (1, d), (2, h)):
        for i in range(1, max(2, round(L / n))):
            co = [0, 0, 0]; no = [0, 0, 0]; co[ax] = -L / 2 + L * i / max(2, round(L / n)); no[ax] = 1
            bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    for v in bm.verts:
        e = min(1, 1.35 * (1 - max(abs(v.co.x) / w, abs(v.co.y) / d) * 2) + .35) if h < .2 else 1
        v.co.z *= e
        v.co += noise.noise_vector(v.co * 7 + Vector(at)) * .004
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = link(name, me, mat)
    cloth(o, mass=.25, bend=.25, tension=20, pressure=pressure, shrink=shrink, gravity=0)
    run(frames); apply(o)
    # връща се в зададения размер
    b = [Vector(c) for c in o.bound_box]; sz = [max(p[i] for p in b) - min(p[i] for p in b) for i in range(3)]; mid = [(max(p[i] for p in b) + min(p[i] for p in b)) / 2 for i in range(3)]
    for v in o.data.vertices: v.co = Vector(((v.co.x - mid[0]) * w / sz[0], (v.co.y - mid[1]) * d / sz[1], (v.co.z - mid[2]) * min(1, h * 1.25 / sz[2])))
    o.modifiers.new("s", "SUBSURF").levels = 1; apply(o)
    o.rotation_euler = rot; o.location = at; return o

def uv_metres(o, scale):
    """UV в метри по най-близката ос, за да е платът с истински размер."""
    me = o.data; bpy.context.view_layer.update(); mw = o.matrix_world
    uv = (me.uv_layers.active or me.uv_layers.new()).data
    for p in me.polygons:
        n = mw.to_3x3() @ p.normal; ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            v = mw @ me.vertices[me.loops[li].vertex_index].co
            a, b = ((v.y, v.z), (v.x, v.z), (v.x, v.y))[ax]; uv[li].uv = (a / scale, b / scale)

def export(name, scale=.27):
    for o in S.objects:
        if o.type == "MESH": uv_metres(o, scale)
        for m in list(o.modifiers): o.modifiers.remove(m)
    lo = min((o.matrix_world @ Vector(c)).z for o in S.objects if o.type == "MESH" for c in o.bound_box)
    for o in S.objects: o.location.z -= lo
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/{name}.glb", export_apply=True, export_image_format="WEBP", export_animations=False)
    print(name, sum(len(o.data.polygons) for o in S.objects if o.type == "MESH"))

LINEN, BLANKET, FRAME, BODY = (.93, .92, .9), (.62, .6, .56), (.5, .33, .2), (.55, .55, .53)

def bed(name, w, L=2.0):
    """Главата е към +Y (в сайта −Z)."""
    reset()
    linen, blanket, frame = material("linen", LINEN, "linen"), material("blanket", BLANKET, "linen"), material("body", BODY, "fabric")
    leg = material("leg", (.05, .05, .05), rough=.5)
    # основата стига до пода: върху скрити крачета леглото изглеждаше като висящо
    base = block("base", (w, L - .06, .3), (0, -.03, 0), frame, .03)
    head = block("head", (w + .06, .1, 1.0), (0, L / 2 - .05, 0), frame, .045, 6)
    n = 2 if w > 1.2 else 1
    for i in range(n): block("pad", (w / n - .02, .05, .52), ((i - (n - 1) / 2) * (w / n), L / 2 - .115, .5), frame, .024, 6)
    mat = block("mattress", (w - .05, L - .17, .24), (0, -.045, .3), linen, .06, 6)
    collide(mat, .006); collide(base); collide(head)
    # завивка: пада върху матрака и виси отстрани
    dw, dl = w + .5, L - .32; nx = int(dw / .035); ny = int(dl / .035)
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=nx, y_segments=ny, size=.5)
    for v in bm.verts:
        v.co.x *= dw; v.co.y *= dl
        v.co.z = .6 + .02 * noise.noise(Vector((v.co.x * 2.2, v.co.y * 2.2, 1))) + .012 * noise.noise(Vector((v.co.x * 6, v.co.y * 5, 4)))
        v.co.y += -.3
    me = bpy.data.meshes.new("duvet"); bm.to_mesh(me); bm.free(); du = link("duvet", me, blanket)
    cloth(du, mass=.5, bend=2.5, tension=25, shrink=-.012, thick=.012, quality=8)
    run(60); apply(du)
    s = du.modifiers.new("so", "SOLIDIFY"); s.thickness = .028; s.offset = 1; s.use_even_offset = False
    du.modifiers.new("b", "SUBSURF").levels = 1; apply(du)
    # леки гънки като на истинска завивка
    for v in du.data.vertices:
        q = Vector((v.co.x * 3.1, v.co.y * 1.7, 3)) + noise.noise_vector(v.co * 2.3) * .7
        v.co.z += .045 * (1 - abs(noise.noise(q)) * 2.2) ** 3 + .02 * noise.noise(v.co * 4)
    # обърнат край на завивката
    block("fold", (w + .06, .3, .045), (0, L / 2 - .66, .56), linen, .022, 6)
    for i in range(n):
        x = (i - (n - 1) / 2) * (w / n)
        pw = min(.68, w / n - .1)
        puff(f"pil{i}", pw, .44, .17, (x, L / 2 - .3, .655), linen, rot=(math.radians(24), 0, math.radians(random.uniform(-3, 3))), pressure=5)
        if n == 2: puff(f"dec{i}", .45, .45, .14, (x * .8, L / 2 - .47, .73), blanket, rot=(math.radians(58), 0, math.radians(4 - 8 * i)), pressure=5)
    export(name)

def sofa(name, w, seats, d=.95, chaise=False):
    """Лице към −Y (в сайта +Z)."""
    reset()
    body = material("body", BODY, "fabric"); leg = material("leg", (.06, .05, .045), rough=.45); pil = material("pillow", (.8, .74, .64), "linen")
    aw = .2
    block("base", (w, d - .02, .18), (0, 0, .12), body, .035, 5)
    block("back", (w - .02, .2, .52), (0, d / 2 - .11, .28), body, .06, 7)
    for x in (-1, 1):
        block("arm", (aw, d, .46), (x * (w / 2 - aw / 2), 0, .13), body, .055, 7)
        for y in (-1, 1): block("leg", (.045, .045, .125), (x * (w / 2 - .12), y * (d / 2 - .12), 0), leg, .006)
    cw = (w - 2 * aw) / seats
    for i in range(seats):
        x = (i - (seats - 1) / 2) * cw
        c = puff(f"seat{i}", cw - .004, d - .24, .17, (x, -.1, .375), body, cut=24, pressure=9, shrink=-.03, frames=22)
        puff(f"back{i}", cw - .01, .44, .19, (x, d / 2 - .27, .64), body, rot=(math.radians(78), 0, 0), cut=24, pressure=7, shrink=-.05, frames=24)
    for x, r in ((-1, 14), (1, -10)):
        puff("cush", .44, .44, .15, (x * (w / 2 - aw - .24), -.06, .67), pil, rot=(math.radians(62), 0, math.radians(r)), pressure=5, frames=26)
    export(name)

def corner(name, w=2.2, d=.95, reach=1.6, cw=.95):
    """Ъглов диван, лице към −Y (в сайта +Z). Лежанката е отдясно, гледано отпред към дивана: x < 0 тук, −X в сайта."""
    reset()
    body = material("body", BODY, "fabric"); leg = material("leg", (.06, .05, .045), rough=.45); pil = material("pillow", (.8, .74, .64), "linen")
    aw, y1 = .2, reach / 2; y0 = y1 - d  # гърбът е при y1, предният ръб на дивана при y0, на лежанката при −y1
    L, R = -w / 2, w / 2
    block("base", (w, d - .02, .18), (0, y1 - d / 2, .12), body, .035, 5)
    block("base2", (cw, reach - d + .06, .18), (L + cw / 2, (y0 + .03 - y1) / 2, .12), body, .035, 5)
    block("back", (w - .02, .2, .52), (0, y1 - .11, .28), body, .06, 7)
    block("armL", (aw, d, .46), (L + aw / 2, y1 - d / 2, .13), body, .055, 7)
    block("armR", (aw, d, .46), (R - aw / 2, y1 - d / 2, .13), body, .055, 7)
    for x, y in ((L + .1, y1 - .1), (R - .1, y1 - .1), (R - .1, y0 + .1), (L + .1, -y1 + .1), (L + cw - .1, -y1 + .1)): block("leg", (.045, .045, .125), (x, y, 0), leg, .006)
    # седалките: дълга на лежанката и две обикновени
    sw = (w - aw - cw) / 2
    puff("chaise", cw - aw - .004, reach - .24, .17, (L + aw + (cw - aw) / 2, -.12 , .375), body, cut=30, pressure=9, shrink=-.03, frames=22)
    puff("chaise_side", aw - .004, reach - d - .004, .17, (L + aw / 2, (y0 - y1) / 2, .375), body, cut=20, pressure=9, shrink=-.03, frames=18)
    for i in range(2): puff(f"seat{i}", sw - .004, d - .24, .17, (L + cw + sw * (i + .5), y1 - d / 2 - .1, .375), body, cut=24, pressure=9, shrink=-.03, frames=22)
    for i, (x, bw) in enumerate(((L + aw + (cw - aw) / 2, cw - aw), (L + cw + sw / 2, sw), (L + cw + sw * 1.5, sw))):
        puff(f"back{i}", bw - .01, .44, .19, (x, y1 - .27, .64), body, rot=(math.radians(78), 0, 0), cut=24, pressure=7, shrink=-.05, frames=24)
    for x, r in ((L + aw + .26, 14), (R - aw - .24, -10)):
        puff("cush", .44, .44, .15, (x, y1 - d / 2 - .06, .67), pil, rot=(math.radians(62), 0, math.radians(r)), pressure=5, frames=26)
    export(name)

def chair(name):
    """Трапезен стол с тапицирана черупка и дървени крака; лице към −Y."""
    reset()
    body = material("body", BODY, "boucle"); leg = material("leg", (.42, .27, .16), "veneer_oak", rough=.5)
    puff("seat", .47, .46, .1, (0, -.01, .45), body, cut=20, pressure=8, shrink=-.01, frames=18)
    # извита облегалка
    bm = bmesh.new(); N, K = 28, 10; R = .27
    g = [[bm.verts.new((R * math.sin(a), .0 + R * math.cos(a) * .95, .5 + k / (K - 1) * .33 + (.03 * math.cos(a)))) for a in [math.radians(-98 + 196 * i / (N - 1)) for i in range(N)]] for k in range(K)]
    for k in range(K - 1):
        for i in range(N - 1): bm.faces.new((g[k][i], g[k][i + 1], g[k + 1][i + 1], g[k + 1][i]))
    for k in range(K):
        for i, v in enumerate(g[k]):
            e = abs(i / (N - 1) * 2 - 1); v.co.z = .47 + (v.co.z - .47) * (1 - .55 * max(0, e - .35) ** 1.5); v.co.y += (k / K) * .045 * (1 - e)
    me = bpy.data.meshes.new("shell"); bm.to_mesh(me); bm.free(); o = link("shell", me, body)
    s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .045; s.offset = 0
    b = o.modifiers.new("b", "BEVEL"); b.width = .02; b.segments = 4; b.limit_method = "ANGLE"
    o.modifiers.new("ss", "SUBSURF").levels = 1; apply(o)
    for sx in (-1, 1):
        for sy in (-1, 1):
            bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=.011, radius2=.018, depth=.43)
            l = bpy.context.object; l.data.materials.append(leg); l.rotation_euler = (sy * math.radians(8) , -sx * math.radians(8), 0); l.location = (sx * .195, sy * .185, .213)
            for p in l.data.polygons: p.use_smooth = True
    export(name, .33)

def curtain(name, w=.7, h=2.45):
    """Един плат с дълбоки гънки; виси от y = h."""
    reset(); m = material("body", (.86, .84, .8), "linen")
    bm = bmesh.new(); nx, nz = 180, 26
    vs = []
    for k in range(nz):
        t = k / (nz - 1); row = []
        for i in range(nx):
            u = i / (nx - 1); ph = u * math.pi * 2 * 5.5 + 2.2 * noise.noise(Vector((u * 3, t * 1.2, 2)))
            amp = .052 * (1 + .35 * noise.noise(Vector((u * 5, t * 2, 7))) + .3 * (1 - t))
            row.append(bm.verts.new((( u - .5) * w * (1 + .06 * (1 - t)) + .012 * math.sin(ph * 2), amp * math.sin(ph) + .01 * noise.noise(Vector((u * 9, t * 3, 5))), t * h)))
        vs.append(row)
    for k in range(nz - 1):
        for i in range(nx - 1): bm.faces.new((vs[k][i], vs[k][i + 1], vs[k + 1][i + 1], vs[k + 1][i]))
    me = bpy.data.meshes.new("c"); bm.to_mesh(me); bm.free(); o = link("curtain", me, m); apply(o); m.use_backface_culling = False
    export(name)

JOBS = {
    "own_bed_double": lambda: bed("own_bed_double", 1.8), "own_bed_queen": lambda: bed("own_bed_queen", 1.6), "own_bed_single": lambda: bed("own_bed_single", .9),
    "own_sofa_3": lambda: sofa("own_sofa_3", 2.3, 3), "own_sofa_2": lambda: sofa("own_sofa_2", 1.7, 2), "own_sofa_corner": lambda: corner("own_sofa_corner"), "own_armchair": lambda: sofa("own_armchair", .95, 1, .9),
    "own_chair": lambda: chair("own_chair"), "own_curtain": lambda: curtain("own_curtain"),
}
for k, f in JOBS.items():
    if not ONLY or k in ONLY: random.seed(3); f()
