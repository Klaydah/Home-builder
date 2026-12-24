"""Маха зърното от тъмната земя в нощната панорама: python night.py папка-worlds
Редките лъчи от прозорците остават като точки. Дневната снимка е от същото място и там тази земя е в равна сянка, затова дава чистите фуги и трева;
от нощната остава само светлината, изгладена. Силно осветеното не се пипа. Областите са в точки от панорамата (8190 x 2776)."""
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

Image.MAX_IMAGE_PIXELS = None; P = sys.argv[1] + "/citypark_"
AREAS = [  # правоъгълник, контур, радиус на изглаждане, от коя яркост нагоре остава оригиналът, и ако трябва: само този дневен цвят (асфалтът, без колите)
    ((5060, 1600, 8190, 2776), [(5185, 1806), (5460, 1899), (5660, 1941), (5860, 1966), (6060, 1981), (6260, 1976), (6460, 1956), (6710, 1911), (6910, 1851), (7110, 1761), (7260, 1676), (7410, 1631), (7560, 1616), (7785, 1626), (7960, 1649), (8190, 1664), (8190, 2776), (5085, 2776), (5085, 2576)], 16, (.012, .03), None),
    ((0, 1150, 2100, 2300), [(0, 1168), (2016, 1168), (2002, 1672), (1976, 1906), (1953, 2212), (1908, 2284), (0, 2284)], 9, (.012, .04), None),
    ((5000, 1120, 8190, 1860), [(5000, 1120), (8190, 1120), (8190, 1650), (7785, 1610), (7410, 1610), (6910, 1830), (5000, 1830)], 10, (.02, .05), (35, 44, 59))]


def light(v): e = v.astype(np.float32) / 255; return e * e / np.maximum(1 - e * e, 1e-3)


def blur(a, s):
    """Гаус от три кутии."""
    r = max(1, round(s * .94))
    for ax in (0, 1):
        n = a.shape[ax]
        for _ in range(3):
            c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(3)], mode="edge"), axis=ax, dtype=np.float64)
            a = ((np.take(c, np.arange(2 * r + 1, 2 * r + 1 + n), axis=ax) - np.take(c, np.arange(n), axis=ax)) / (2 * r + 1)).astype(np.float32)
    return a


night, day = np.asarray(Image.open(P + "night_bg.webp")).copy(), Image.open(P + "day_bg.webp").convert("RGB"); assert night.shape[:2] == (2776, 8190), "областите са за панорама 8190 x 2776"
for box, poly, s, (lo, hi), only in AREAS:
    x0, y0, x1, y1 = box; m = Image.new("L", (x1 - x0, y1 - y0)); ImageDraw.Draw(m).polygon([(x - x0, y - y0) for x, y in poly], fill=255); near = day.crop(box)
    if only: m = Image.fromarray(np.asarray(m) * (np.abs(np.asarray(near).astype(int) - only).max(-1) < 7))
    M = (np.asarray(m) > 0).astype(np.float32)[..., None]; part = np.maximum(blur(M, s), 1e-3); n, d = light(night[y0:y1, x0:x1, :3]), np.maximum(light(np.asarray(near)), 2e-3)
    clean = blur(n / d * M, s) / part * d; k = np.clip((hi - blur(n.mean(-1, keepdims=True) * M, s) / part) / (hi - lo), 0, 1)
    t = np.asarray(m.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.GaussianBlur(2))).astype(np.float32)[..., None] / 255 * k * k * (3 - 2 * k)
    o = n * (1 - t) + clean * t; night[y0:y1, x0:x1, :3] = np.clip(np.sqrt(o / (1 + o)) * 255 + np.random.default_rng(1).random(o.shape), 0, 255).astype(np.uint8)
Image.fromarray(night).save(P + "night_bg.webp", quality=88, alpha_quality=90, method=5, exact=True); print("нощта е изчистена")
