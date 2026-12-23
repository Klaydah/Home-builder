"""Снима сцената с Cycles: python render.py сцена.blend изход.npz --light day|noon|gold|night --layer full|back|mask|cards --width 8192 --spp 64 [--part i/n] [--view x,z,yaw,pitch,fov]"""
import argparse, math, os, sys, time
import bpy, numpy as np
from lib import EYE, FLOOR, GEO, V, world

p = argparse.ArgumentParser(); p.add_argument("blend"); p.add_argument("out")
for a, d in dict(light="day", layer="full", view="", part="0/1").items(): p.add_argument("--" + a, default=d)
for a, d in dict(width=8192, spp=64, floor=3, up=32).items(): p.add_argument("--" + a, type=int, default=d)
A = p.parse_args(); T0 = time.time(); bpy.ops.wm.open_mainfile(filepath=A.blend); S = bpy.context.scene
Z = (A.floor - 1) * FLOOR + EYE[2]


def sun(hour, decl=8., lat=43.2193, lon=27.878):
    """Истинското слънце над Варна (лятно часово време): посока изток, север, нагоре."""
    st = hour - 3 + lon / 15; H, d, f = math.radians((st - 12) * 15), math.radians(decl), math.radians(lat)
    return -math.cos(d) * math.sin(H), math.sin(d) * math.cos(f) - math.cos(d) * math.sin(f) * math.cos(H), math.sin(f) * math.sin(d) + math.cos(f) * math.cos(d) * math.cos(H)


HOURS = dict(day=11.0, noon=15.5, gold=18.75, night=21.5); s = sun(HOURS[A.light]); w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; t = w.node_tree; bg = t.nodes["Background"]
if A.light != "night":
    k = t.nodes.new("ShaderNodeTexSky"); k.sky_type = "MULTIPLE_SCATTERING"; k.sun_elevation = max(math.asin(s[2]), .02); k.sun_rotation = math.atan2(s[0], s[1]); k.altitude = 60; k.sun_size = math.radians(.8); k.sun_intensity = .8; t.links.new(k.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.
else:
    bg.inputs[0].default_value = (.16, .24, .5, 1); bg.inputs[1].default_value = .035
    for m in bpy.data.materials:
        if "power" in m and m.node_tree.nodes.get("E"): m.node_tree.nodes["E"].inputs["Strength"].default_value = m["power"]
    L = list(S["lamps"])
    for i in range(0, len(L), 3):
        l = bpy.data.lights.new("lamp", "SPOT"); l.energy = 260; l.color = (1, .82, .6); l.spot_size = 2.4; l.spot_blend = .8; l.shadow_soft_size = .12; o = bpy.data.objects.new("lamp", l); o.location = L[i:i + 3]; S.collection.objects.link(o)
C = bpy.context.view_layer.layer_collection.children
if A.layer != "scene": C["own"].indirect_only = True                                  # собствената сграда само хвърля сянка
if A.layer in ("full", "back", "mask"): C["cards"].indirect_only = True
if A.layer in ("back",): C["neigh"].indirect_only = True
if A.layer == "mask":
    for c in C:
        if c.name != "neigh": c.exclude = True
    for o in S.collection.objects: o.hide_render = True
    w.use_nodes = False; w.color = (0, 0, 0)
cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); S.collection.objects.link(co); S.camera = co; cam.clip_end = 90000; cam.clip_start = .05
R = S.render; R.engine = "CYCLES"; Y = S.cycles; Y.device = "CPU"; Y.samples = 16 if A.layer == "mask" else min(A.spp, 20) if A.layer == "cards" or A.light == "night" else A.spp; Y.use_adaptive_sampling = True; Y.adaptive_threshold = .025; Y.max_bounces = 7; Y.diffuse_bounces = 3; Y.glossy_bounces = 3; Y.transmission_bounces = 5; Y.transparent_max_bounces = 24; Y.sample_clamp_indirect = 6; Y.caustics_reflective = Y.caustics_refractive = False
Y.use_denoising = A.layer != "mask"; Y.denoiser = "OPENIMAGEDENOISE"; Y.denoising_prefilter = "FAST"; R.film_transparent = True; Y.film_transparent_glass = False; R.use_persistent_data = False; S.view_settings.view_transform = "Raw"; R.resolution_percentage = 100
bpy.context.view_layer.use_pass_z = True
if A.layer == "cards":                                                                 # близките дървета, всяко на отделна картинка
    for c in C:
        if c.name != "cards": c.indirect_only = True
    keep = set(C["cards"].collection.objects)
    for o in S.objects: o.visible_camera = o in keep                                    # земята и градът само осветяват дървото
if A.view:
    x, z, yaw, pitch, fov = map(float, A.view.split(",")); X, Yy = world(x, z); vx, vz = -math.sin(math.radians(yaw)), -math.cos(math.radians(yaw)); q = world(x + vx, z + vz); az = math.atan2(q[1] - Yy, q[0] - X); co.location = (X, Yy, Z); co.rotation_euler = (math.pi / 2 + math.radians(pitch), 0, az - math.pi / 2); cam.angle = math.radians(fov); R.resolution_x = A.width; R.resolution_y = A.width * 6 // 10
else:                                                                                  # цяла панорама; ляв край = посоката +v на плана
    cam.type = "PANO"; cam.panorama_type = "EQUIRECTANGULAR"; X, Yy = world(EYE[0], EYE[1]); co.location = (X, Yy, Z); co.rotation_euler = (math.pi / 2, 0, math.atan2(-V[1], -V[0]) - math.pi / 2); cam.latitude_min = -math.pi / 2; cam.latitude_max = math.radians(A.up); R.resolution_x = A.width; R.resolution_y = round(A.width / 360 * (90 + A.up)); i, n = map(int, A.part.split("/"))
    if n > 1: R.use_border = R.use_crop_to_border = True; R.border_min_x, R.border_max_x, R.border_min_y, R.border_max_y = i / n, (i + 1) / n, 0, 1
R.image_settings.media_type = "MULTI_LAYER_IMAGE"; R.image_settings.file_format = "OPEN_EXR_MULTILAYER"; R.image_settings.color_depth = "32"; R.filepath = A.out; print(f"ready {time.time() - T0:.0f}s", flush=True)
if A.layer == "cards":
    import json
    from mathutils import Vector
    ex, ey = world(EYE[0], EYE[1]); T = list(C["cards"].collection.objects); out = []; cam.type = "PERSP"; R.resolution_x = R.resolution_y = A.width; R.use_persistent_data = True
    for i, o in enumerate(T):
        for q in T: q.visible_camera = q is o
        pts = [o.matrix_world @ (m.matrix_world @ Vector(b)) for m in o.instance_collection.objects for b in m.bound_box]; lo, hi = min(p.z for p in pts), max(p.z for p in pts); x, y = o.location.x, o.location.y; r = max(math.hypot(p.x - x, p.y - y) for p in pts) * .8; mid = (lo + hi) / 2
        e = Vector((X, Yy, Z)); d = Vector((x, y, mid)) - e; co.location = e; co.rotation_euler = d.to_track_quat("-Z", "Y").to_euler(); half = max(r, (hi - lo) / 2) * 1.08 / d.length; cam.angle = 2 * math.atan(half); R.filepath = f"{A.out}_{i}.exr"
        bpy.ops.render.render(write_still=True); q = co.rotation_euler.to_matrix(); out.append(dict(c=[x, y, mid], r=list(q @ Vector((1, 0, 0))), u=list(q @ Vector((0, 1, 0))), half=half * d.length))
    json.dump(out, open(A.out + ".json", "w")); print(f"done {time.time() - T0:.0f}s {len(T)} cards", flush=True)
else:
    bpy.ops.render.render(write_still=True); print(f"done {time.time() - T0:.0f}s {R.resolution_x}x{R.resolution_y}", flush=True)
