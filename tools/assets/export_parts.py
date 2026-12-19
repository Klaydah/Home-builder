# Изнася избрани обекти от .blend като отделни .glb: name=obj1+obj2 ...
import bpy, sys
args = sys.argv[sys.argv.index('--') + 1:]
src, outdir, specs = args[0], args[1], args[2:]
bpy.ops.wm.open_mainfile(filepath=src)
for spec in specs:
    name, objs = spec.split('=')
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs.split('+'):
        bpy.data.objects[o].select_set(True)
    bpy.ops.export_scene.gltf(filepath=f"{outdir}/{name}.glb", export_format='GLB', use_selection=True, export_apply=True, export_cameras=False, export_lights=False, export_yup=True)
    print("EXPORTED", name)
