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
        if o.type == "MESH" and not o.get("uv"): uv_metres(o, .32 if o.data.materials and o.data.materials[0].name == "blanket" else scale)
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

def drapes(name, w=.95, h=2.47, F=8):
    """Перде на вълни (ripple fold): равни дълбоки гънки горе, които надолу се отпускат неравно; леко събрано на пода."""
    reset(); m = material("body", (.86, .85, .83), "linen"); bm = bmesh.new(); nx, nz = F * 26 + 1, 40; vs = []
    for k in range(nz):
        t = k / (nz - 1); low = 1 - t; row = []
        for i in range(nx):
            u = i / (nx - 1); f = u * F; j = math.floor(f); drift = noise.noise(Vector((u * 4.1, 3.3, 1))) * .55 * low; ph = (f + drift) * math.tau
            amp = .058 * (1 + low * .42 * noise.noise(Vector((f * .73, 5.1, 2)))); omega = .021 * (1 + .5 * low * noise.noise(Vector((f * .9, 1.7, 9))))
            x = (u - .5) * w * (1 - .05 * math.sin(math.pi * t) * abs(u - .5) * 2) + omega * math.sin(2 * ph) + drift * .02; y = amp * math.sin(ph) + .010 * noise.noise(Vector((u * 11, t * 2.2, 5))) * low + .012 * low * low * math.sin(j * 2.1)
            row.append(bm.verts.new((x, y, t * h + .004 * low * math.sin(ph * .5 + j))))
        vs.append(row)
    for k in range(nz - 1):
        for i in range(nx - 1): bm.faces.new((vs[k][i], vs[k][i + 1], vs[k + 1][i + 1], vs[k + 1][i]))
    me = bpy.data.meshes.new("c"); bm.to_mesh(me); bm.free(); o = link("curtain", me, m); q = o.modifiers.new("s", "SOLIDIFY"); q.thickness = .0025; apply(o); m.use_backface_culling = False
    export(name)

def ribs(name, w, path, n, amp, mat, seg=14, ends=(.05, .05), tex=1.1):
    """Кадифе на вертикални канали: път (x, z, нормала) по дълбочина, n пълни валяка по ширина; краищата им са заоблени."""
    bm = bmesh.new(); uvl = bm.loops.layers.uv.new(); cum = [0]
    for a, b in zip(path, path[1:]): cum.append(cum[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    L = cum[-1]; rows = []
    for (y, z, ny, nz), s in zip(path, cum):
        row = []
        for i in range(n * seg + 1):
            k = min(i // seg, n - 1); f = i / seg - k; e = min(1, s / ends[0]) if ends[0] else 1; e2 = min(1, (L - s) / ends[1]) if ends[1] else 1
            cap = math.sqrt(max(0, 1 - (1 - e) ** 2)) * math.sqrt(max(0, 1 - (1 - e2) ** 2)); r = (1 - abs(2 * f - 1) ** 2.6) ** .62
            q = Vector((i / seg * w / n * 5, s * 3.5, 3.1)); h = amp * r * (.18 + .82 * cap) * (1 + .10 * noise.noise(q)) + .0035 * noise.noise(q * 2.7) * r + .0022 * (1 - r) * noise.noise(Vector((k * 3.3, s * 26, 1)))
            row.append(bm.verts.new(((i / (n * seg) - .5) * w, y + ny * h, z + nz * h)))
        rows.append(row)
    for j in range(len(rows) - 1):
        for i in range(n * seg):
            f = bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i])); k = i // seg
            for l, (a, b) in zip(f.loops, ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))): l[uvl].uv = ((a / (n * seg) * w + k * .37) / tex, (cum[b] + k * .21) / tex)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = link(name, me, mat)
    for p in me.polygons: p.use_smooth = True
    o["uv"] = 1; return o

def flat(a, b, n, normal): return [(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, *normal) for i in range(n + 1)]
VELVET, SATIN = (.36, .325, .285), (.245, .140, .124)
def velvet():
    m = material("body", VELVET, "velvet", rough=.62); b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Sheen Weight"].default_value = .55; b.inputs["Sheen Roughness"].default_value = .35; b.inputs["Sheen Tint"].default_value = (.72, .69, .65, 1); return m

def throw(name, w, l, at, mat, over, thick, wrinkle, frames=60, tile=.32):
    """Завивка: плат, който пада върху over; UV е по самия плат, за да вървят ивиците по гънките."""
    nx, ny = int(w / .03), int(l / .03); bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=nx, y_segments=ny, size=.5); uvl = bm.loops.layers.uv.new()
    for v in bm.verts:
        v.co.x *= w; v.co.y *= l
    for f in bm.faces:
        for lp in f.loops: lp[uvl].uv = (lp.vert.co.x / tile, lp.vert.co.y / tile)
    for v in bm.verts:
        c = v.co.copy(); v.co.z = at[2] + .012 * noise.noise(Vector((c.x * 2.2, c.y * 2.2, 1))) + .008 * noise.noise(Vector((c.x * 6, c.y * 5, 4))); v.co.x += at[0]; v.co.y += at[1]
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = link(name, me, mat)
    for x in over: collide(x, .006)
    cloth(o, mass=.5, bend=2.2, tension=25, shrink=-.014, thick=.012, quality=8); run(frames); apply(o)
    s = o.modifiers.new("so", "SOLIDIFY"); s.thickness = thick; s.offset = 1; s.use_even_offset = False; o.modifiers.new("b", "SUBSURF").levels = 1; apply(o)
    for v in o.data.vertices:
        q = Vector((v.co.x * 1.5, v.co.y * 3.4, 3)) + noise.noise_vector(v.co * 2.3) * .7; up = max(0, min(1, (v.co.z - .42) * 8)); v.co.z += up * (wrinkle * max(0, 1 - abs(noise.noise(q)) * 5) ** 2 * (.4 + noise.noise(v.co * 1.7 + Vector((4, 4, 4)))) + .010 * noise.noise(v.co * 3))
    o["uv"] = 1; return o

def bed_velvet(name, w=1.6, L=2.0):
    """Тапицирано легло с канали на таблата, сатенено бельо на ивици. Главата е към +Y."""
    reset(); body, linen = velvet(), material("blanket", SATIN, "satin_stripe", rough=.7); steel = material("leg", (.55, .55, .55), rough=.35); H, hw = 1.12, w + .12; yb = L / 2 + .06
    base = block("base", (w + .07, L + .02, .31), (0, 0, .025), body, .014, 4); lift = block("lift", (w + .072, L + .022, .004), (0, 0, .272), material("seam", (.12, .11, .1)), .001, 1); plinth = block("plinth", (w - .05, L - .1, .03), (0, 0, 0), material("seam", (.12, .11, .1)), .003, 1)
    back = block("head", (hw, .085, H), (0, yb, 0), body, .018, 5); fr = .055
    for x in (-1, 1): block("rim", (fr, .05, H - .3), (x * (hw / 2 - fr / 2), yb - .058, .3), body, .018, 5)
    block("rimt", (hw - 2 * fr + .012, .049, fr), (0, yb - .058, H - fr - .0005), body, .018, 5)
    ribs("channels", hw - 2 * fr - .006, [(yb - .044, z, -1, 0) for z in [.30 + (H - fr - .305) * i / 54 for i in range(55)]], 10, .052, body, ends=(0, .07))
    bed_h = .52; mat = block("mattress", (w - .02, L - .05, .225), (0, -.03, .30), linen, .06, 6); mat["uv"] = 0
    dw, dl = w + .60, L - .30; du = throw("duvet", dw, dl, (0, -.40, .57), linen, (mat, base, back), .030, .030)
    fold = throw("fold", dw - .03, .30, (0, L / 2 - .62, .615), linen, (mat, base, du), .034, .016, 45)
    for i in (-1, 1): puff(f"pil{i}", .66, .46, .17, (i * .40, L / 2 - .235, .70), linen, rot=(math.radians(52), 0, math.radians(-3 * i)), pressure=5, shrink=-.05)
    for x in (-1, 1): block("handle", (.012, .10, .016), (x * (w / 2 + .046), -.55, .235), steel, .004, 3)
    export(name, 1.1)

def bench_velvet(name, w=1.4, d=.44, h=.46):
    """Ракла пред леглото: сандък с капак на напречни канали, черни кръгли крачета. Лице към −Y."""
    reset(); body, seam, leg = velvet(), material("seam", (.12, .11, .1)), material("leg", (.03, .03, .03), rough=.45); foot = .055; box = .245
    block("box", (w - .02, d - .02, box), (0, 0, foot), body, .012, 4); block("gap", (w - .04, d - .04, .012), (0, 0, foot + box - .002), seam, .002, 1); lid0 = foot + box + .008; block("lid", (w - .012, d - .012, .06), (0, 0, lid0), body, .014, 4)
    r = .06; z0, z1 = lid0 + .045, h - .040; p = flat((-d / 2 + .012, z0), (-d / 2 + .012, z1 - r), 6, (-1, 0)) + [(-d / 2 + .012 + r - r * math.cos(a), z1 - r + r * math.sin(a), -math.cos(a), math.sin(a)) for a in [math.pi / 2 * i / 12 for i in range(1, 13)]]
    p += flat((-d / 2 + .012 + r, z1), (d / 2 - .012 - r, z1), 26, (0, 1))[1:] + [(d / 2 - .012 - r + r * math.sin(a), z1 - r + r * math.cos(a), math.sin(a), math.cos(a)) for a in [math.pi / 2 * i / 12 for i in range(1, 13)]] + flat((d / 2 - .012, z1 - r), (d / 2 - .012, z0), 6, (1, 0))[1:]
    top = ribs("channels", w - .016, p, 9, .036, body, ends=(.02, .02))
    core = block("core", (w - .03, d - .06, z1 - z0 + .02), (0, 0, z0 - .02), body, .05, 5)
    for x in (-1, 1): block("end", (.012, d - .05, z1 - z0 + .01), (x * (w / 2 - .012), 0, z0 - .005), body, .0058, 4)
    for x in (-1, 1):
        for y in (-1, 1):
            bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=.018, radius2=.026, depth=foot + .004); l = bpy.context.object; l.data.materials.append(leg); l.location = (x * (w / 2 - .09), y * (d / 2 - .08), (foot + .004) / 2)
            for q in l.data.polygons: q.use_smooth = len(q.vertices) < 5
    export(name, 1.1)

def tube(name, pts, r, mat, closed=False, res=2):
    cu = bpy.data.curves.new(name, "CURVE"); cu.dimensions = "3D"; cu.bevel_depth = r; cu.bevel_resolution = res; sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1); sp.use_cyclic_u = closed
    for a, p in zip(sp.points, pts): a.co = (*p, 1)
    o = bpy.data.objects.new(name, cu); S.collection.objects.link(o); dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); bpy.data.objects.remove(o); me.materials.clear(); q = link(name, me, mat)
    for p in me.polygons: p.use_smooth = True
    return q

def cushion(name, a, b, z0, z1, at, mat, k=.32):
    """Седалка: заоблен квадрат с мек ръб, леко изпъкнала отгоре."""
    bm = bmesh.new(); sec = [(.0, z1), (.3, z1 - .001), (.6, z1 - .005), (.8, z1 - .012), (.9, z1 - .020), (.96, z1 - .031), (.99, z1 - .043), (1, z1 - .058), (.995, z0 + .04), (.98, z0 + .018), (.94, z0 + .004), (.86, z0), (0, z0)]; M = 72; rows = []
    for r, z in sec: rows.append([bm.verts.new((at[0] + a * r * math.copysign(abs(math.cos(t)) ** k, math.cos(t)), at[1] + b * r * math.copysign(abs(math.sin(t)) ** k, math.sin(t)), z + (.0025 * noise.noise(Vector((math.cos(t) * r * 3, math.sin(t) * r * 3, 1))) if z > z1 - .03 else 0))) for t in [math.tau * i / M for i in range(M)]] if r else [bm.verts.new((*at, z))] * M)
    for p, q in zip(rows, rows[1:]):
        for i in range(M):
            f = list(dict.fromkeys((p[i], q[i], q[(i + 1) % M], p[(i + 1) % M])))
            if len(f) > 2: bm.faces.new(f)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = link(name, me, mat)
    for p in me.polygons: p.use_smooth = True
    return o

def chair_shell(name):
    """Кресло за маса: мека черупка с ниски подлакътници, кант по ръба и четири скосени черни крака. Лице към −Y."""
    reset(); body, leg = material("body", (.80, .775, .735), "fabric"), material("leg", (.022, .022, .024), rough=.5); N, K = 61, 17; zs = .47
    def rim(u):
        """Височина на ръба по обиколката: u = 0 предният край на едната ръка, .5 средата на облегалката, 1 другият край."""
        e = abs(2 * u - 1); t = min(1, max(0, (e - .34) / .30)); t = t * t * (3 - 2 * t); return .84 - .20 * t - .035 * max(0, (e - .7) / .3)
    def plan(u, k):
        """Контур отгоре: прав гръб, меки ъгли, ръцете напред; k = 0 долу, 1 горе (горе се разтваря)."""
        a = (u - .5) * 2; s = 1 if a >= 0 else -1; a = abs(a); hw = .245 + .055 * k; dp = .225 + .07 * k; r = .13; p1 = hw - r; arc = r * math.pi / 2; p3 = .37 - r; L = p1 + arc + p3; q = a * L
        if q < p1: x, y = q, dp
        elif q < p1 + arc: b = (q - p1) / r; x, y = p1 + r * math.sin(b), dp - r + r * math.cos(b)
        else: x, y = hw - .012 * (q - p1 - arc) / p3, dp - r - (q - p1 - arc)
        return s * x, y
    bm = bmesh.new(); g = []
    for k in range(K):
        t = k / (K - 1); row = []
        for i in range(N):
            u = i / (N - 1); x, y = plan(u, t); z = .395 + (rim(u) - .395) * t; mid = math.exp(-((u - .5) * N / 1.6) ** 2); y -= .010 * mid * t; row.append(bm.verts.new((x, y + .02 * math.sin(math.pi * t) * (1 - abs(2 * u - 1)), z)))
        g.append(row)
    for k in range(K - 1):
        for i in range(N - 1): bm.faces.new((g[k][i], g[k][i + 1], g[k + 1][i + 1], g[k + 1][i]))
    edge = [tuple(v.co) for v in [g[k][0] for k in range(K)] + g[-1][1:-1] + [g[k][-1] for k in range(K - 1, -1, -1)]]
    me = bpy.data.meshes.new("shell"); bm.to_mesh(me); bm.free(); o = link("shell", me, body); s = o.modifiers.new("s", "SOLIDIFY"); s.thickness = .052; s.offset = 0; s.use_even_offset = True; b = o.modifiers.new("b", "BEVEL"); b.width = .022; b.segments = 5; b.limit_method = "ANGLE"; apply(o)
    # кант по двата ръба на черупката
    c = Vector((0, .02, .6))
    for sgn in (1, -1):
        pts = []
        for j, p in enumerate(edge):
            q = Vector(p); a, z = Vector(edge[max(0, j - 1)]), Vector(edge[min(len(edge) - 1, j + 1)]); tan = (z - a).normalized(); inward = Vector((c.x - q.x, c.y - q.y, 0)).normalized(); nrm = (inward - tan * inward.dot(tan)).normalized(); out = tan.cross(nrm).normalized(); out = out if out.dot(q - Vector((0, 0, .45))) > 0 else -out; pts.append(tuple(q + nrm * sgn * .0245 + out * .001))
        tube("piping", pts, .0042, body)
    cushion("seat", .245, .262, .378, .492, (0, -.052), body)
    tube("seatpipe", [(x * .246, y - .052, .452) for x, y in [(math.copysign(abs(math.cos(a)) ** .32, math.cos(a)), .263 * math.copysign(abs(math.sin(a)) ** .32, math.sin(a))) for a in [math.tau * i / 72 for i in range(72)]]], .0040, body, True)
    bpy.ops.mesh.primitive_cylinder_add(vertices=40, radius=.075, depth=.03, location=(0, -.01, .362)); bpy.context.object.data.materials.append(leg)
    for sx in (-1, 1):
        for sy in (-1, 1):
            a, b = Vector((sx * .035, -.01 + sy * .035, .352)), Vector((sx * .245, -.01 + sy * .235, .012)); v = b - a; l = block("leg", (.034, .017, v.length), (0, 0, 0), leg, .003, 2); l.location = (a + b) / 2; l.rotation_mode = "QUATERNION"; l.rotation_quaternion = v.to_track_quat("Z", "Y")
            f = block("foot", (.036, .036, .008), (b.x, b.y, 0), leg, .003, 2)
    export(name)

def garment(name, mat, at, w, L, th, seed, sleeve=.56, neck=.065, flat_rot=0.0):
    """Дреха, която виси: рамена, тяло с гънки и ръкави. Ширината е по Y, дебелината по X; at е най-горната точка."""
    bm = bmesh.new(); M, K = 56, 30
    def loft(rows):
        for a, b in zip(rows, rows[1:]):
            for i in range(M): bm.faces.new((a[i], a[(i + 1) % M], b[(i + 1) % M], b[i]))
        for r in (rows[0], rows[-1]): bm.faces.new(r)
    rows = []
    for k in range(K + 1):
        t = k / K; s = min(1, t / .10); hw = neck + (w / 2 - neck) * math.sin(s * math.pi / 2) ** .9 + .02 * t; z = -t * L; tk = th * (.55 + .45 * min(1, t / .15)) * (1 + .25 * t); row = []
        for i in range(M):
            a = math.tau * i / M; y = hw * math.copysign(abs(math.cos(a)) ** .85, math.cos(a)); fold = noise.noise(Vector((y * 9 + seed * 3.1, t * 1.6, seed))) * .5 + noise.noise(Vector((y * 21, t * 2.5, seed + 4))) * .22
            row.append(bm.verts.new((tk * math.sin(a) + (.026 * fold * min(1, t * 2.2)) * (1 if math.sin(a) >= 0 else .8), y, z - .012 * noise.noise(Vector((y * 7, seed, 2))) * (t > .97))))
        rows.append(row)
    loft(rows)
    for side in (-1, 1):
        rows = []
        for k in range(20):
            t = k / 19; r = .058 - .022 * t; cy = side * (w / 2 - .028 + .030 * math.sin(t * 1.9)); cz = -.055 - t * sleeve; cx = .016 * math.sin(t * 2.6 + seed); row = []
            for i in range(M):
                a = math.tau * i / M; cr = 1 + .10 * noise.noise(Vector((math.cos(a) * 1.4, math.sin(a) * 1.4 + seed, t * 7)))
                row.append(bm.verts.new((cx + r * .72 * cr * math.sin(a), cy + r * cr * math.cos(a), cz + r * .5 * side * math.cos(a) * (1 - t))))
            rows.append(row)
        loft(rows)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = link(name, me, mat); o.location = at; o.rotation_euler = (0, 0, flat_rot); o.modifiers.new("s", "SUBSURF").levels = 1; apply(o); return o

def clothes(name):
    """Закачени дрехи на релса по X: 92 cm, с дървени закачалки. Най-горното е куката, най-долното е на 106 cm под нея."""
    reset(); tones = [(.05, .055, .065), (.62, .58, .52), (.16, .13, .11), (.33, .30, .27), (.09, .11, .15), (.45, .39, .32), (.75, .73, .69)]; wood, steel = material("wood", (.35, .22, .13), rough=.45), material("steel", (.6, .6, .6), rough=.3); x = -.44; i = 0
    while x < .43:
        c = i * 3 % 7; L = [.72, .74, .92, .70, .78, .96, .73][i % 7]; m = material(f"cloth{c}", tones[c], "linen" if i % 2 else "fabric", rough=.95); garment(f"g{i}", m, (x, 0, -.105), .42 + .02 * (i % 3), L, .020 + .008 * (i % 2), i * 1.7 + 2, flat_rot=math.radians(random.uniform(-5, 5)))
        tube("hang", [(x, y, -.088 - .55 * abs(y) ** 1.35) for y in [(-.19 + .38 * k / 16) for k in range(17)]], .0065, wood); tube("hook", [(x, 0, -.088), (x, 0, -.045), (x, .012, -.030), (x, .020, -.016), (x, .014, -.002), (x, 0, .003), (x, -.012, -.004)], .0018, steel); x += [.082, .070, .098, .074, .088, .104, .078][i % 7]; i += 1
    low = block("low", (.001, .001, .001), (0, 0, -1.057), wood, .0001, 1); export(name)

def hang(tag, mat, at, W, D, L, folds, seed):
    """Плат, метнат на кука: събира се горе и се разтваря надолу на дълбоки гънки. Гърбът е към +Y."""
    bm = bmesh.new(); M, K = 260, 60; rows = []
    for k in range(K + 1):
        t = k / K; w = .020 + W * min(1, t * 1.5) ** .62 * (1 - .08 * t); d = .016 + D * min(1, t * 2) ** .6; row = []
        for i in range(M):
            a = math.tau * i / M; q = Vector((math.cos(a) * 1.3 + seed, math.sin(a) * 1.3, t * .8)); ph = a * folds + 2.6 * noise.noise(q) + .8 * math.sin(t * 2 + seed); f = 1 + (.10 + .20 * min(1, t * 1.6)) * (.62 + .5 * noise.noise(q * 2.1)) * (abs(math.cos(ph / 2)) ** .7 * 2 - 1.25)
            y = d * f * math.sin(a); y = min(y, .030) if y > 0 else y; z = -L * t * (1 + .05 * noise.noise(Vector((math.cos(a) * 1.7, math.sin(a) * 1.7, seed)))) + .012 * math.sin(a * 2 + seed) * t; row.append(bm.verts.new((w * f * math.cos(a), y, z)))
        rows.append(row)
    for a, b in zip(rows, rows[1:]):
        for i in range(M): bm.faces.new((a[i], b[i], b[(i + 1) % M], a[(i + 1) % M]))
    bm.faces.new(rows[0]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); me = bpy.data.meshes.new(tag); bm.to_mesh(me); bm.free(); o = link(tag, me, mat); o.location = at; q = o.modifiers.new("t", "SOLIDIFY"); q.thickness = .004; apply(o); return o

def jacket(name):
    """Кожено яке с ръкави и ципове върху по-дълъг суичър, метнати на кука. Гърбът е към +Y."""
    reset(); leather, zipper = material("leather", (.034, .032, .034), None, .40), material("steel", (.62, .62, .64), None, .28); zipper.node_tree.nodes["Principled BSDF"].inputs["Metallic"].default_value = 1
    hang("inner", material("body", (.030, .030, .033), "fabric", rough=.85), (.012, .004, -.02), .125, .050, .80, 7, 2.4); coat = hang("coat", leather, (0, -.012, -.012), .165, .072, .58, 5, 4.1)
    for s, k in ((-1, 9.2), (1, 3.3)): hang("sleeve", leather, (s * .118, -.022, -.075), .058, .040, .565, 3, k)
    def line(pts, r=.0022):                                                                        # цип, легнал върху кожата
        out = []
        for x, z in pts:
            hit, at, n, _ = coat.ray_cast(Vector((x, -1, z)) - coat.location, Vector((0, 1, 0)))
            if hit: out.append(tuple(at + coat.location + n * .001))
        if len(out) > 3: tube("zip", out, r, zipper)
    line([(-.045 + .11 * t + .018 * math.sin(t * 3), -.09 - .47 * t) for t in [i / 40 for i in range(41)]]); line([(.03 + .06 * t, -.40 + .05 * t) for t in [i / 16 for i in range(17)]], .0018); export(name)

def towel_hook(name):
    """Хавлия на черна кука."""
    reset(); m = material("cloth", (.075, .066, .082), "boucle", rough=1.); hang("towel", m, (0, 0, -.015), .115, .048, .98, 6, 5.2); hang("under", m, (-.02, .012, -.03), .10, .030, .80, 5, 1.9)
    b = material("frame", (.012, .012, .014), None, .4); block("plate", (.024, .004, .05), (0, .036, -.01), b, .002, 2); tube("peg", [(0, .034, -.012), (0, .0, -.014), (0, -.03, -.008), (0, -.036, .008)], .006, b); export(name)

JOBS = {
    "own_clothes": lambda: clothes("own_clothes"), "own_jacket": lambda: jacket("own_jacket"), "own_towel_hook": lambda: towel_hook("own_towel_hook"),
    "own_bed_velvet": lambda: bed_velvet("own_bed_velvet"), "own_bench_velvet": lambda: bench_velvet("own_bench_velvet"), "own_chair_shell": lambda: chair_shell("own_chair_shell"),
    "own_drapes": lambda: drapes("own_drapes"), "own_drapes_side": lambda: drapes("own_drapes_side", .52, 2.62, 6),
    "own_bed_double": lambda: bed("own_bed_double", 1.8), "own_bed_queen": lambda: bed("own_bed_queen", 1.6), "own_bed_single": lambda: bed("own_bed_single", .9),
    "own_sofa_3": lambda: sofa("own_sofa_3", 2.3, 3), "own_sofa_2": lambda: sofa("own_sofa_2", 1.7, 2), "own_sofa_corner": lambda: corner("own_sofa_corner"), "own_sofa_corner_l": lambda: corner("own_sofa_corner_l", 2.6, .96, 1.75, 1.0), "own_armchair": lambda: sofa("own_armchair", .95, 1, .9),
    "own_chair": lambda: chair("own_chair"), "own_curtain": lambda: curtain("own_curtain"),
}
for k, f in JOBS.items():
    if not ONLY or k in ONLY: random.seed(3); f()
