# Отваря .blend от Poly Haven и го изнася като .glb (размери, брой триъгълници, материали).
import bpy, sys, os
src, out = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.open_mainfile(filepath=src)
# без камери и светлини
for o in list(bpy.data.objects):
    if o.type in ('CAMERA', 'LIGHT'):
        bpy.data.objects.remove(o, do_unlink=True)
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
deps = bpy.context.evaluated_depsgraph_get()
tris = 0
for o in meshes:
    m = o.evaluated_get(deps).to_mesh()
    m.calc_loop_triangles(); tris += len(m.loop_triangles)
    o.evaluated_get(deps).to_mesh_clear()
import mathutils
pts = [o.matrix_world @ mathutils.Vector(c) for o in meshes for c in o.bound_box]
mn = [min(p[i] for p in pts) for i in range(3)]; mx = [max(p[i] for p in pts) for i in range(3)]
print(f"INFO {os.path.basename(src)} objects={len(meshes)} tris={tris} size_cm(x,y,z_up)={[round((mx[i]-mn[i])*100) for i in range(3)]} mats={sorted({s.material.name for o in meshes for s in o.material_slots if s.material})}")
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_apply=True, export_image_format='AUTO', export_cameras=False, export_lights=False, export_yup=True)
