"""Небето за всяка светлина, със същото слънце като пластовете: python sky.py папка-worlds day noon gold night"""
import math, os, sys, tempfile
import bpy, numpy as np, OpenEXR
from PIL import Image
import render_light
from lib import U, V

OUT, LIGHTS = sys.argv[1], sys.argv[2:]; W, H = 2048, 512; K = dict(day=.105, noon=.105, gold=.25, night=1.15)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; S["lamps"] = [0., 0., 0.]
cam = bpy.data.cameras.new("c"); co = bpy.data.objects.new("c", cam); S.collection.objects.link(co); S.camera = co; cam.type = "PANO"; cam.panorama_type = "EQUIRECTANGULAR"; cam.latitude_min = 0; cam.latitude_max = math.pi / 2; co.rotation_euler = (math.pi / 2, 0, math.atan2(-V[1], -V[0]) - math.pi / 2)
R = S.render; R.engine = "CYCLES"; S.cycles.device = "CPU"; S.cycles.samples = 16; R.resolution_x, R.resolution_y = W, H; S.view_settings.view_transform = "Raw"; R.image_settings.file_format = "OPEN_EXR"; R.image_settings.color_depth = "32"
rng = np.random.default_rng(4)


def fbm(x, y, octaves=6):
    out, amp = 0, .5
    for o in range(octaves):
        g = rng.random((256, 256)); ix, iy = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = x - ix, y - iy; fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy); at = lambda a, b: g[(iy + b) % 256, (ix + a) % 256]
        out = out + amp * ((at(0, 0) * (1 - fx) + at(1, 0) * fx) * (1 - fy) + (at(0, 1) * (1 - fx) + at(1, 1) * fx) * fy); x, y, amp = x * 2.03, y * 2.03, amp / 2
    return out


u, v = np.meshgrid((np.arange(W) + .5) / W, 1 - (np.arange(H) + .5) / H); az, el = (u - .5) * 2 * math.pi, v * math.pi / 2; px, py = np.sin(az) / np.tan(np.maximum(el, .02)), np.cos(az) / np.tan(np.maximum(el, .02))
warp = fbm(px * .9 + 9, py * .9, 3) * 2.4; cirrus = np.clip((fbm(px * 1.1 + warp, py * 3. + warp * .6) - .5) * 3.2, 0, 1) ** 1.5 * np.clip(fbm(px * .5 + 40, py * .5 + 7, 3) * 3.4 - 1.35, 0, 1) * np.clip((el - .05) / .25, 0, 1)
for L in LIGHTS:
    render_light.set_light(L); f = tempfile.mktemp(suffix=".exr"); R.filepath = f; bpy.ops.render.render(write_still=True); ch = OpenEXR.File(f).channels(); c = (ch["RGB"] if "RGB" in ch else ch["RGBA"]).pixels[..., :3].astype(np.float32) * K[L]; os.remove(f)
    if L == "night":                                                                 # зарево от града ниско долу и звезди
        c = c * (.55 + .45 * np.exp(-el * 2.2))[..., None] + np.array((.055, .036, .022)) * np.exp(-el * 7)[..., None]; st = rng.random((H, W)); c += (np.where(st > .99935, (st - .99935) / .00065, 0) ** 3 * .35 * np.clip((el - .15) * 3, 0, 1))[..., None] * np.array((.9, .95, 1.1)); cl = np.array((.012, .012, .016))
    else:
        low = c[int(H * .86):int(H * .97)].mean((0, 1)); cl = low * 1.5 if L != "gold" else np.array((1.15, .8, .55)); print(L, "хоризонт", np.median(c[int(H * .96):], (0, 1)).round(3), "зенит", c[:20].mean((0, 1)).round(3))
    a = (cirrus * (.55 if L != "night" else .25))[..., None]; c = c * (1 - a) + cl * a; e = np.sqrt(c / (1 + c)) * 255 + rng.random((H, W, 1)); Image.fromarray(np.clip(e, 0, 255).astype(np.uint8)).save(f"{OUT}/citypark_{L}_sky.webp", quality=90, method=5)
