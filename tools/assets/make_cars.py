"""Две коли от сцените на pbrt-v4 (github.com/mmp/pbrt-v4-scenes) → GLB с истинска дължина, без надписи.
python make_cars.py <папка pbrt-v4-scenes> <изход>   Купе: tyrant monkey, CC0. Спортна: Yasutoshi Mori, CC BY."""
import bpy, bmesh, math, re, sys
from mathutils import Matrix, Vector
SRC, OUT = sys.argv[1:3]
K = {"body": ((.6, .6, .6), .28, .35), "glass": ((.05, .06, .065), .04, 0, .45), "lens": ((.9, .93, .95), .05, 0, .25), "redlens": ((.6, .01, .01), .12, 0), "orange": ((.8, .25, .02), .15, 0), "chrome": ((.8, .8, .8), .1, 1), "rim": ((.55, .56, .57), .25, 1), "disc": ((.4, .4, .4), .4, 1),
     "black": ((.015, .015, .016), .45, 0), "gloss": ((.012, .012, .013), .08, 0), "rubber": ((.02, .02, .021), .85, 0), "leather": ((.06, .055, .05), .6, 0), "white": ((.75, .75, .75), .4, 0), "red": ((.45, .015, .012), .45, 0), "gold": ((.7, .45, .15), .3, 1)}
BMW = {"CarPaint": "body", "HeadLight": "chrome", "HeadLightGlass": "lens", "HeadLightGlass01": "lens", "LEATHER": "leather", "LightGlass": "redlens", "Seal": "black", "WheelRim": "rim", "WindowSeal": "black", "WindscreenGlass": "glass", "brakeDisc": "disc", "brake_clipper": "disc", "carbonfibre": "black", "grillmetal": "chrome", "shinychrome": "chrome", "tire": "rubber", "tiresidewall": "rubber", "None": "black"}
SP = {"StopLightBK": "chrome", "Interior_White": "white", "Interior_Silver": "chrome", "HeadLightBK": "chrome", "StopLightRed": "redlens", "Exhaust": "chrome", "LightReflec": "chrome", "MirrorMat": "chrome", "CarbonBlack": "black", "StopLightCover": "redlens", "SusArm": "disc", "Pedals": "disc", "WindowGlass": "glass", "Chassis": "black", "HeadLight_LED": "white", "WheelHub": "rim", "LightSilver": "chrome", "Suspention_Black": "black", "Winker": "orange", "Bolt": "disc", "Engine": "disc", "Gold": "gold", "Wheel2": "rim", "initialShading": "red", "GlassMat": "glass", "Seat_Black": "leather", "BodyMat_BK": "gloss", "BodyMat_phong": "body", "Interior_Black": "black", "Interior_Red": "red", "HeadlightLens": "lens", "GomBlack": "rubber", "Suspention_Red": "red", "CamCover": "red", "Interior_Gloss": "gloss", "Interior_LineColor": "white", "BrakeRotar": "disc", "SeatColor": "red", "Interior_Monitor": "gloss", "Interior_Gom": "rubber", "suspension_silver": "disc", "BodyGloss": "gloss", "MeshBlack": "black", "TireMat": "rubber"}

def mat(n):
    m = bpy.data.materials.get(n)
    if m: return m
    c, r, me, *a = K[n]; m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = r; b.inputs["Metallic"].default_value = me
    if n == "body": b.inputs["Coat Weight"].default_value = 1; b.inputs["Coat Roughness"].default_value = .04
    if a: b.inputs["Alpha"].default_value = a[0]; m.surface_render_method = "BLENDED"
    return m

def shapes(txt):
    M, stack, m = Matrix(), [], None
    for t in re.finditer(r'AttributeBegin|AttributeEnd|(Concat)?Transform \[([^\]]*)\]|\n\s*NamedMaterial "([^"]*)"|\n\s*Shape "plymesh"\s*"string filename" \[ "([^"]*)"', txt):
        s = t.group(0)
        if s == "AttributeBegin": stack.append((M, m))
        elif s == "AttributeEnd": M, m = stack.pop()
        elif t.group(2): v = [float(x) for x in t.group(2).split()]; X = Matrix([v[i:i + 4] for i in range(0, 16, 4)]).transposed(); M = M @ X if t.group(1) else X
        elif t.group(3): m = t.group(3)
        else: yield t.group(4), m, M

def car(name, folder, file, table, length, budget, skip, turn):
    bpy.ops.wm.read_factory_settings(use_empty=True); groups = {}; seen = set()
    for f, m, M in shapes(re.sub(r"^\s*#.*$", "", open(f"{SRC}/{folder}/{file}").read(), flags=re.M)):
        key = next((table[k] for k in sorted(table, key=len, reverse=True) if (m == k if folder == "bmw-m6" else m.startswith(k))), None)
        if any(s in m for s in skip): continue
        if not key: seen.add(m); key = "black"
        bpy.ops.wm.ply_import(filepath=f"{SRC}/{folder}/{f}"); o = bpy.context.object; o.data.transform(M); o.matrix_world = Matrix(); groups.setdefault(key, []).append(o)
    if seen: print("без материал:", seen)
    for k, L in groups.items():
        bpy.ops.object.select_all(action="DESELECT"); [o.select_set(True) for o in L]; bpy.context.view_layer.objects.active = L[0]
        if len(L) > 1: bpy.ops.object.join()
        o = bpy.context.object; o.name = k; o.data.materials.clear(); o.data.materials.append(mat(k)); groups[k] = o
        while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.to_mesh(o.data); bm.free()
        if o.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
    tris = {k: sum(len(p.vertices) - 2 for p in o.data.polygons) for k, o in groups.items()}; print(name, tris)
    T = sum(tris.values())
    for k, o in groups.items():
        r = min(1, budget / T * (1.8 if k in ("body", "glass", "gloss") else .8))
        if r < 1: o.modifiers.new("d", "DECIMATE").ratio = r
        bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action="DESELECT"); o.select_set(True)
        for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
        bpy.ops.object.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(38))
    P = [v.co for o in groups.values() for v in o.data.vertices]; lo, hi = [min(p[i] for p in P) for i in range(3)], [max(p[i] for p in P) for i in range(3)]; print("bbox", lo, hi)
    d = [hi[i] - lo[i] for i in range(3)]; s = length / max(d); up = 1 if d.index(min(d)) == 1 else 2
    X = Matrix.Scale(s, 4) @ Matrix.Translation(-Vector([(lo[i] + hi[i]) / 2 for i in range(3)]))
    if up == 1: X = Matrix.Rotation(math.pi / 2, 4, "X") @ X
    X = Matrix.Rotation(math.radians(turn), 4, "Z") @ X
    for o in groups.values(): o.data.transform(X)
    P = [v.co for o in groups.values() for v in o.data.vertices]; z = min(p.z for p in P)
    for o in groups.values(): o.data.transform(Matrix.Translation((0, 0, -z)))
    print("SIZE", name, [round((max(p[i] for p in P) - min(p[i] for p in P)) * 100) for i in range(3)])
    bpy.ops.export_scene.gltf(filepath=f"{OUT}/{name}.glb", export_apply=True, export_animations=False)

car("car_coupe", "bmw-m6", "bmw-m6.pbrt", BMW, 4.87, 230000, ("Logo", "floor"), 90)
car("car_sport", "sportscar", "geometry/geometry.pbrt", SP, 4.55, 300000, ("Material",), 0)
