"""
StroyGen студио: фотореалистична снимка от изнесения .glb с Blender Cycles.

    blender -b -P tools/studio_render.py -- дом.glb снимка.png --cam 390,165,300 --look 120,75,740

--cam и --look са x,височина,y в сантиметри, в координатите на plan.json (виждат се в 2D плана).
Ползва RTX картата (OptiX/CUDA), ако има; иначе процесора.
"""
import argparse
import math
import sys

import bpy
import mathutils

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
# отрицателно начало (--cam -350,190,1550) argparse го бърка с опция: слепваме го с =
for k in ("--cam", "--look"):
    if k in argv:
        i = argv.index(k)
        argv[i:i + 2] = [f"{k}={argv[i + 1]}"]
ap = argparse.ArgumentParser()
ap.add_argument("glb")
ap.add_argument("out")
ap.add_argument("--cam", default="-350,190,1550")
ap.add_argument("--look", default="360,150,750")
ap.add_argument("--lens", type=float, default=22)
ap.add_argument("--exposure", type=float, default=0.0)
ap.add_argument("--samples", type=int, default=256)
ap.add_argument("--size", default="1920x1080")
ap.add_argument("--sun", type=float, default=38, help="височина на слънцето в градуси")
ap.add_argument("--azimuth", type=float, default=205)
a = ap.parse_args(argv)


def point(text):
    x, h, y = (float(v) / 100 for v in text.split(","))
    return mathutils.Vector((x, -y, h))  # планът гледа надолу по y, Blender нагоре


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=a.glb)
sc = bpy.context.scene

world = bpy.data.worlds.new("sky")
sc.world = world
world.use_nodes = True
nt = world.node_tree
sky = nt.nodes.new("ShaderNodeTexSky")
sky.sun_elevation, sky.sun_rotation = math.radians(a.sun), math.radians(a.azimuth)
nt.links.new(sky.outputs[0], nt.nodes["Background"].inputs[0])
nt.nodes["Background"].inputs[1].default_value = 0.16

bpy.ops.mesh.primitive_plane_add(size=600, location=(5, -5, -0.03))
grass = bpy.data.materials.new("grass")
grass.use_nodes = True
grass.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.09, 0.17, 0.04, 1)
bpy.context.object.data.materials.append(grass)

cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.location = point(a.cam)
cam.rotation_euler = (point(a.look) - point(a.cam)).to_track_quat("-Z", "Y").to_euler()
cam.data.lens = a.lens
cam.data.clip_start = 0.05

sc.render.engine = "CYCLES"
sc.cycles.samples = a.samples
sc.cycles.use_denoising = True
sc.cycles.max_bounces = 8
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL"):
        try:
            prefs.compute_device_type = kind
        except TypeError:
            continue
        prefs.get_devices()
        gpus = [d for d in prefs.devices if d.type == kind]
        if gpus:
            for d in prefs.devices:
                d.use = d.type == kind
            sc.cycles.device = "GPU"
            print("StroyGen: рендер на", gpus[0].name)
            break
except Exception as exc:
    print("StroyGen: рендер на процесора", exc)
sc.view_settings.view_transform = "AgX"
sc.view_settings.exposure = a.exposure
sc.render.resolution_x, sc.render.resolution_y = (int(v) for v in a.size.split("x"))
sc.render.filepath = a.out
bpy.ops.render.render(write_still=True)
print("StroyGen: готово", a.out)
