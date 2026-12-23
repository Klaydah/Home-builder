"""Височината на плота на масите и шкафовете: лъч отгоре. Записва top в каталога само когато се различава от височината."""
import bpy, json, os, sys, collections, subprocess, tempfile
from mathutils import Vector
R = os.path.dirname(os.path.abspath(__file__)) + "/../../"; C = R + "catalog/catalog.json"; d = json.load(open(C)); G = sys.argv[1]
T = tempfile.mkdtemp()
for i in d["items"]:
    if i.get("family") not in ("table", "coffee_table", "desk", "tv_unit", "nightstand", "side_table") or i["model"]["type"] != "gltf": continue
    f = f"{T}/{i['id']}.glb"; subprocess.run([G, "dequantize", R + "frontend/public" + i["model"]["url"], f + ".q.glb"], capture_output=True); subprocess.run([G, "cp", f + ".q.glb", f], capture_output=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try: bpy.ops.import_scene.gltf(filepath=f if os.path.exists(f) else f + ".q.glb")
    except Exception as e: print(i["id"], "?", str(e)[:80]); continue
    bpy.context.view_layer.update(); P = [o.matrix_world @ Vector(c) for o in bpy.data.objects if o.type == "MESH" for c in o.bound_box]
    lo, hi = [min(p[k] for p in P) for k in range(3)], [max(p[k] for p in P) for k in range(3)]; dg = bpy.context.evaluated_depsgraph_get(); hits = collections.Counter()
    for a in range(1, 20):
        for b in range(1, 20):
            ok, p, *_ = bpy.context.scene.ray_cast(dg, Vector((lo[0] + (hi[0] - lo[0]) * a / 20, lo[1] + (hi[1] - lo[1]) * b / 20, hi[2] + 1)), Vector((0, 0, -1)))
            if ok: hits[round((p.z - lo[2]) * 100)] += 1
    z, n = hits.most_common(1)[0]; h = round((hi[2] - lo[2]) * 100); print(i["id"], h, "→", z, n)
    if abs(z - h) > 1: i["top"] = z
    else: i.pop("top", None)
json.dump(d, open(C, "w"), ensure_ascii=False, indent=2)
