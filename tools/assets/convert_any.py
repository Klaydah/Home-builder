# Внася glb/fbx, свързва липсващите текстури, по желание мащабира до реален размер и изнася .glb.
# Аргументи: src out [target_cm: най-голямото измерение в cm, 0 = без мащабиране]
import bpy, sys, os, mathutils
a = sys.argv[sys.argv.index('--') + 1:]
src, out, target = a[0], a[1], float(a[2]) if len(a) > 2 else 0
bpy.ops.wm.read_factory_settings(use_empty=True)
if src.lower().endswith('.fbx'):
    bpy.ops.import_scene.fbx(filepath=src)
else:
    bpy.ops.import_scene.gltf(filepath=src)
root = os.path.dirname(os.path.dirname(src))
try:
    bpy.ops.file.find_missing_files(directory=root)
except Exception as e:
    print("WARN find_missing", e)
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT'):
        bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
def bounds():
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ mathutils.Vector(c) for o in meshes for c in o.bound_box]
    mn = mathutils.Vector([min(p[i] for p in pts) for i in range(3)]); mx = mathutils.Vector([max(p[i] for p in pts) for i in range(3)])
    return mn, mx
mn, mx = bounds()
dims = mx - mn
print("DIMS_CM(x,y,z_up)", [round(d * 100, 1) for d in dims], "meshes", len(meshes),
      "tris", sum(len(o.data.polygons) for o in meshes),
      "missing_images", [i.name for i in bpy.data.images if i.source == 'FILE' and not i.has_data and not os.path.exists(bpy.path.abspath(i.filepath))][:5])
if target > 0:
    s = (target / 100) / max(dims)
    roots = [o for o in bpy.context.scene.objects if o.parent is None]
    for o in roots:
        o.scale *= s
        o.location *= s
    mn, mx = bounds()
    print("SCALED_CM", [round(d * 100, 1) for d in (mx - mn)])
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_cameras=False, export_lights=False, export_yup=True)
