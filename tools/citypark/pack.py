"""Сглобява панорамите за приложението: python pack.py папка-с-рендери изход day noon gold night
bg: земя, град и далечни дървета (без съседните сгради, за да има какво да се види зад тях); near: съседните сгради с прозрачност; trees: близките дървета в един лист."""
import json, math, os, sys
import numpy as np, OpenEXR
from PIL import Image, ImageFilter
from place import FLOOR, O, U, V

SRC, OUT, LIGHTS = sys.argv[1], sys.argv[2], sys.argv[3:]
# яркост и цвят на въздуха към хоризонта за всяка светлина
LOOK = dict(day=(.105, (1.2, 1.33, 1.36), .75), noon=(.105, (1.2, 1.33, 1.35), .75), gold=(.25, (1.3, 1.05, .78), .75), night=(1.15, (.032, .026, .023), .3))
os.makedirs(OUT, exist_ok=True)


def load(f):
    p = {x.name(): x for x in OpenEXR.File(f).parts}; c = p["ViewLayer.Combined"].channels["ViewLayer.Combined"].pixels; z = p.get("ViewLayer.Depth")
    return c.astype(np.float32), (z.channels["ViewLayer.Depth.Z"].pixels.astype(np.float32) if z else None)


def haze(c, z, k, air, dens):
    """Въздушна перспектива: далечното избледнява към цвета на хоризонта."""
    a = c[..., 3:4]; t = np.exp(-np.minimum(np.where(np.isfinite(z), z, 1e5), 1e5) / 9000 * dens)[..., None]
    rgb = c[..., :3] * k; return np.concatenate([rgb * t + np.array(air, np.float32) * (1 - t) * a, a], -1)


def save(img, name, q):
    """Кодиране като небесната снимка: e = sqrt(L / (1 + L)); цветът е разделен на прозрачността, без тъмен ръб."""
    a = np.clip(img[..., 3:4], 0, 1); L = np.maximum(img[..., :3] / np.maximum(a, 1e-3), 0); e = np.sqrt(L / (1 + L)); v = (np.concatenate([e, a], -1) * 255 + .5).astype(np.uint8); m = v[..., 3] > 0
    im = Image.fromarray(v, "RGBA")
    if not m.all():                                                                  # цветът продължава под прозрачното
        rgb = im.convert("RGB"); base = rgb.copy(); W, H = im.size
        for r in (4, 16):
            s = (max(1, W // r), max(1, H // r)); w = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize(s, Image.BOX)).astype(np.float32)[..., None] / 255; c = np.asarray(Image.fromarray((v[..., :3] * m[..., None]).astype(np.uint8)).resize(s, Image.BOX)).astype(np.float32); f = Image.fromarray(np.clip(c / np.maximum(w, 1e-3), 0, 255).astype(np.uint8)).resize((W, H), Image.BILINEAR); k = np.asarray(Image.fromarray((w[..., 0] > .02)).convert("L").resize((W, H), Image.NEAREST)) > 0
            miss = ~m & k; b = np.asarray(base).copy(); b[miss] = np.asarray(f)[miss]; base = Image.fromarray(b); m = m | k
        im = Image.fromarray(np.dstack([np.asarray(base), v[..., 3]]), "RGBA")
    im.save(f"{OUT}/{name}.webp", quality=q, alpha_quality=90, method=5, exact=True); print(name, im.size, os.path.getsize(f"{OUT}/{name}.webp") // 1024, "KB", flush=True)


turn = lambda p: [round(p[0] * U[0] + p[1] * U[1], 4), round(p[2], 4), round(p[0] * V[0] + p[1] * V[1], 4)]                    # от карта в метри по плана
up = lambda x, s: np.dstack([np.asarray(Image.fromarray(x[..., i]).resize(s, Image.BICUBIC)) for i in range(x.shape[-1])])
mask = load(f"{SRC}/mask.exr")[0][..., 3]; H, W = mask.shape
for L in LIGHTS:
    k, air, dens = LOOK[L]; back = haze(*load(f"{SRC}/back_{L}.exr"), k, air, dens); bg = np.maximum(up(back, (W, H)), 0); full = np.zeros_like(bg); have = np.zeros(W, bool)
    for i in range(6):
        f = f"{SRC}/full_{L}_{i}.exr"
        if not os.path.exists(f): continue
        c = haze(*load(f), k, air, dens); x0 = round(W * i / 6); full[:, x0:x0 + c.shape[1]] = c[:, :W - x0]; have[x0:x0 + c.shape[1]] = True
    m = np.asarray(Image.fromarray((mask > .01).astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(5))) > 0; use = have[None] & ~m; bg[use] = full[use]; save(np.clip(bg, 0, 1e3), f"citypark_{L}_bg", 86)
    a = mask[..., None] * have[None, :, None]; near = np.concatenate([full[..., :3] * a, a], -1); save(near, f"citypark_{L}_near", 86)
    cards = json.load(open(f"{SRC}/cards_{L}.exr.json")); n = math.ceil(math.sqrt(len(cards))); S = 512; sheet = np.zeros((n * S, n * S, 4), np.float32)
    for i in range(len(cards)): c = load(f"{SRC}/cards_{L}.exr_{i}.exr")[0].copy(); c[..., :3] *= k; y, x = divmod(i, n); sheet[y * S:(y + 1) * S, x * S:(x + 1) * S] = c
    save(sheet, f"citypark_{L}_trees", 88); json.dump(dict(n=n, cards=[dict(c=turn((q["c"][0] - O[0], q["c"][1] - O[1], q["c"][2] - 2 * FLOOR)), r=turn(q["r"]), u=turn(q["u"]), half=round(q["half"], 4)) for q in cards]), open(f"{OUT}/citypark_trees.json", "w"))
