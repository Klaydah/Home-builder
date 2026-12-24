"""Колата за гледане отвън: истинският модел, опростен до няколко хиляди триъгълника, с гладки нормали и вид на материала в точките."""
import math
import bpy, numpy as np

# части, които се виждат отвън: дял от лицата, цвят, вид (0 матово, 1 боя, 2 хром, 3 стъкло)
PARTS = dict(body=(1., (0, 0, 0), 1), glass=(1., (.012, .015, .018), 3), lens=(1., (.55, .56, .58), 2), redlens=(1., (.32, .015, .015), 3), black=(.8, (.018,) * 3, 0), chrome=(.18, (.55,) * 3, 2), rim=(.2, (.32,) * 3, 2), rubber=(.035, (.02,) * 3, 0), leather=(.08, (.03,) * 3, 0))


def car_model(coll, keep=1.):
    """(върхове, нормали, цвят + вид), по три на триъгълник, в система с Y нагоре; keep намалява детайла за далечните коли."""
    W, out = {}, []
    def mw(o):
        if o.name not in W: W[o.name] = ((mw(o.parent) @ o.matrix_parent_inverse) if o.parent else o.matrix_basis.Identity(4)) @ o.matrix_basis
        return W[o.name]
    tmp = bpy.data.scenes.new("tmp"); vl = tmp.view_layers[0]
    for o in [o for o in coll.objects if o.type == "MESH"]:
        name = next((m.name.split(".")[0] for m in o.data.materials if m), ""); name = "body" if name.startswith("paint") else name
        if name not in PARTS: continue
        ratio, color, kind = PARTS[name]; x = bpy.data.objects.new("t", o.data.copy()); tmp.collection.objects.link(x)
        w = x.modifiers.new("w", "WELD"); w.merge_threshold = .0008; d = x.modifiers.new("d", "DECIMATE"); d.ratio = ratio * keep if len(o.data.polygons) * ratio > 300 else ratio; vl.update(); me = bpy.data.meshes.new_from_object(x.evaluated_get(vl.depsgraph)); bpy.data.objects.remove(x)
        me.set_sharp_from_angle(angle=math.radians(38)); me.polygons.foreach_set("use_smooth", np.ones(len(me.polygons), bool)); me.calc_loop_triangles(); M = np.array(mw(o)); R = np.linalg.inv(M[:3, :3]).T
        P = np.array([v.co for v in me.vertices]) @ M[:3, :3].T + M[:3, 3]; N = np.array([n.vector for n in me.corner_normals]) @ R.T; N /= np.linalg.norm(N, axis=1, keepdims=True); L = np.array([t.loops for t in me.loop_triangles]).ravel(); V = np.array([lp.vertex_index for lp in me.loops])[L]
        out.append((P[V], N[L], np.tile([*(math.sqrt(c) for c in color), kind / 3], (len(L), 1))))
    bpy.data.scenes.remove(tmp); P, N, C = (np.concatenate(a) for a in zip(*out)); up = lambda a: np.stack([a[:, 0], a[:, 2], -a[:, 1]], 1); return up(P), up(N), C
