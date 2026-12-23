"""Лека кола за гледане отдалеч: една затворена обвивка вместо стотици части; всяко лице взима материала на най-близкото истинско."""
import math
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

SKIP = ("interior", "seat", "steer", "brake", "engine", "leather")


def light_car(coll, target=1300, voxel=.05):
    """Връща [(върхове на лице, име на материал)]."""
    inst = [o for o in coll.objects if o.type == "MESH"]; W, V, F, N = {}, [], [], []
    def mw(o):
        if o.name not in W: W[o.name] = ((mw(o.parent) @ o.matrix_parent_inverse) if o.parent else o.matrix_basis.Identity(4)) @ o.matrix_basis
        return W[o.name]
    for o in inst:
        if any(x in o.name.lower() for x in SKIP): continue
        M = mw(o); k = len(V); V += [tuple(M @ v.co) for v in o.data.vertices]; nm = [m.name.split(".")[0] if m else "" for m in o.data.materials] or [""]
        F += [tuple(k + i for i in p.vertices) for p in o.data.polygons]; N += [nm[min(p.material_index, len(nm) - 1)] for p in o.data.polygons]
    tmp = bpy.data.scenes.new("tmp"); vl = tmp.view_layers[0]
    def run(me, *mods):
        x = bpy.data.objects.new("t", me); tmp.collection.objects.link(x)
        for kind, a in mods:
            q = x.modifiers.new(kind, kind)
            for k, v in a.items(): setattr(q, k, v)
        vl.update(); out = bpy.data.meshes.new_from_object(x.evaluated_get(vl.depsgraph)); bpy.data.objects.remove(x); return out
    me = bpy.data.meshes.new("t"); me.from_pydata(V, [], F); shell = run(me, ("SOLIDIFY", dict(thickness=voxel * 1.7, offset=0.)), ("REMESH", dict(mode="VOXEL", voxel_size=voxel)))
    # вътрешните стени на обвивката не се виждат: остават лицата, от които поне един лъч излиза навън
    tree = BVHTree.FromPolygons([v.co for v in shell.vertices], [p.vertices for p in shell.polygons]); rays = [Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) for e in (.05, .5, 1.) for a in [i * math.pi / 5 + e for i in range(10)]] + [Vector((0, 0, 1))]
    keep = [tuple(p.vertices) for p in shell.polygons if any(p.normal.dot(d) > .15 and tree.ray_cast(p.center + p.normal * .004, d)[0] is None for d in rays)]
    used = sorted({i for f in keep for i in f}); at = {v: i for i, v in enumerate(used)}; me = bpy.data.meshes.new("t"); me.from_pydata([shell.vertices[i].co for i in used], [], [tuple(at[i] for i in f) for f in keep])
    ev = run(me, ("DECIMATE", dict(ratio=min(1., target / (2 * len(keep)))))); real = BVHTree.FromPolygons(V, F); bpy.data.scenes.remove(tmp)
    return [([tuple(ev.vertices[i].co) for i in p.vertices], N[real.find_nearest(p.center + p.normal * .03)[2]]) for p in ev.polygons]
