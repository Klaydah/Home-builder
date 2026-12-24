"""Събира изпечените сгради, земята и дърветата за браузъра: python pack_outside.py папка-на-outside изход-worlds изход-json"""
import json, os, sys
import numpy as np, OpenEXR
from PIL import Image

SRC, OUT, DATA = sys.argv[1:4]; d = np.load(SRC + "/outside.npz"); j = json.load(open(SRC + "/outside.json")); LOOK = dict(noon=.105, gold=.25, night=3.6); os.makedirs(SRC + "/bin", exist_ok=True)
enc = lambda L: np.sqrt(np.maximum(L, 0) / (1 + np.maximum(L, 0))); own_v, own_g = j["own"]
def neutral(E, k=.5):
    """Баланс на бялото: сянката се свети само от синьото небе и без това белите ивици стават сини."""
    g = E @ np.array((.3, .6, .1), np.float32); return np.maximum(g[..., None] + (E - g[..., None]) * k, 0)
rgba = lambda c: np.c_[(np.clip(enc(c), 0, 1) * 255 + .5).astype(np.uint8), d["kind"] * 50]                 # четвъртият канал е материалът
def dump(name, P, I, **attr):
    f = lambda k, a: a.tofile(f"{SRC}/bin/{name}.{k}"); f("pos", P.astype(np.float32)); f("idx", I.astype(np.uint32)); [f(k, a.astype(np.uint8)) for k, a in attr.items()]; print(name, len(P), "verts", np.size(I) // 3, "tris")
I = d["index"].reshape(-1, 3); isown = (I < own_v).all(1); A = np.maximum(d["albedo"], 1e-3); L = {k: rgba(neutral(d["b_" + k] / A) * A * v) for k, v in LOOK.items()}
dump("own", d["solid"][:own_v], I[isown], **{k: v[:own_v] for k, v in L.items()}); dump("solid", d["solid"][own_v:], I[~isown] - own_v, **{k: v[own_v:] for k, v in L.items()})
G, tone = d["glass"], d["tone"]; Q = np.arange(len(G) // 4); own = Q < own_g // 4; rail = tone[::4, 2] > .5; T = np.c_[(tone * 255).astype(np.uint8), np.full(len(tone), 255, np.uint8)]
for n, m in (("own_win", own & ~rail), ("own_rail", own & rail), ("win", ~own & ~rail), ("rail", ~own & rail)):
    q = Q[m]; v = (q[:, None] * 4 + np.arange(4)).ravel(); i = (np.arange(len(q))[:, None] * 4 + [0, 1, 2, 0, 2, 3]).ravel(); dump(n, G[v], i, tone=T[v])
def exr(f): return next(p for p in OpenEXR.File(f).parts if "Combined" in p.name()).channels["ViewLayer.Combined"].pixels.astype(np.float32)
tint = {}
for k, v in LOOK.items():
    f = f"{SRC}/ground_{k}.exr"
    if not os.path.exists(f): continue
    c = exr(f); a = np.maximum(c[..., 3:4], 1e-3); S = len(c); y, x = np.mgrid[:S, :S] / S * 2 - 1; r = np.hypot(x, y) * 150; al = np.clip((149 - r) / 8, 0, 1) * np.clip(c[..., 3], 0, 1); g = r < 140; tint[k] = (c[g][:, :3].mean(0) * v).tolist(); q = c[..., :3] / a; q[..., 2] = np.minimum(q[..., 2], q[..., 1] + np.maximum(q[..., 2] - q[..., 1], 0) * .3); q[..., 0] = np.maximum(q[..., 0], q[..., 1] - np.maximum(q[..., 1] - q[..., 0], 0) * np.where(q[..., 2] > q[..., 1] * .95, .3, 1)); im = np.dstack([(np.clip(enc(q * v), 0, 1) * 255 + .5).astype(np.uint8), (al * 255).astype(np.uint8)]); Image.fromarray(im, "RGBA").save(f"{OUT}/citypark_{k}_ground.webp", quality=82, method=5); print("ground", k, os.path.getsize(f"{OUT}/citypark_{k}_ground.webp") // 1024, "KB")
n = len(j["species"]); W = int(np.ceil(np.sqrt(n))); sheet = np.zeros((W * 512, W * 512, 4), np.float32)
for i in range(n): c = exr(f"{SRC}/sprite_{i}.exr"); y, x = divmod(i, W); sheet[y * 512:y * 512 + 512, x * 512:x * 512 + 512] = c
a = sheet[..., 3:4]; col = sheet[..., :3] / np.maximum(a, 1e-3) * LOOK["noon"]; col = np.where(a > .02, col, np.array([.03, .05, .015])); Image.fromarray((np.clip(np.dstack([enc(col), a]), 0, 1) * 255 + .5).astype(np.uint8), "RGBA").save(f"{OUT}/citypark_sprites.webp", quality=88, alpha_quality=92, method=5, exact=True); K = np.load(SRC + "/car.npz")
for n in ("car", "car_lo"): dump(n, K[n + "_pos"], np.arange(len(K[n + "_pos"])), tone=(K[n + "_tone"] * 255 + .5).astype(np.uint8)); K[n + "_nrm"].astype(np.float32).tofile(f"{SRC}/bin/{n}.nrm")
light = {k: (np.clip(enc(neutral(d["b_car_" + k]) * v), 0, 1) * 255 + .5).astype(int).reshape(len(j["cars"]), 15).tolist() for k, v in LOOK.items() if "b_car_" + k in d}
json.dump(dict(cars=j["cars"], carlight=light, n=W, own=j["ring"], tint={k: [round(a / b, 3) for a, b in zip(t, tint["noon"])] for k, t in tint.items()}, trees=j["trees"]), open(DATA, "w"), separators=(",", ":"))
