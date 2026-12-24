"""Камък и плочки, направени от нас: мрамор с жилки и сив гранитогрес с по-тъмна сива шарка.
python make_stone.py ../../frontend/public/catalog/textures
Шумът е периодичен (събран от вълни), затова картинката се повтаря без шев. Всяка плочка е отделен къс от по-голяма плоча."""
import os, sys
import numpy as np
from PIL import Image

OUT = sys.argv[1]


def noise(n, seed, beta=2.0, lo=1, hi=1e9, ax=1.0):
    """Периодичен облачен шум със спектър 1/f^beta, честоти lo..hi, нормиран до средно 0 и отклонение 1; ax разтяга по x."""
    r = np.random.default_rng(seed); f = np.fft.fftfreq(n) * n; fx, fy = np.meshgrid(f * ax, f); k = np.hypot(fx, fy); k[0, 0] = 1
    a = k ** (-beta / 2 - .5) * ((k >= lo) & (k <= hi)); a[0, 0] = 0; x = np.fft.ifft2(a * np.exp(2j * np.pi * r.random((n, n)))).real; return ((x - x.mean()) / x.std()).astype(np.float32)


def warp(img, dx, dy):
    n = len(img); y, x = np.mgrid[:n, :n].astype(np.float32); x = (x + dx) % n; y = (y + dy) % n; x0, y0 = np.floor(x).astype(int) % n, np.floor(y).astype(int) % n; fx, fy = (x - np.floor(x))[...], (y - np.floor(y))[...]; x1, y1 = (x0 + 1) % n, (y0 + 1) % n
    return (img[y0, x0] * (1 - fx) + img[y0, x1] * fx) * (1 - fy) + (img[y1, x0] * (1 - fx) + img[y1, x1] * fx) * fy


def veins(n, seed, scale, width, angle=.6, rough=1.):
    """Жилки: нулевите линии на изкривен шум; дебелината и силата им се менят по дължина."""
    base = noise(n, seed, 3.2, 1, scale); w1, w2 = noise(n, seed + 1, 2.4, 2, 60), noise(n, seed + 2, 2.4, 2, 60); f1, f2 = noise(n, seed + 3, 1.6, 40, 400), noise(n, seed + 4, 1.6, 40, 400); m = n / 2048
    b = warp(base, (w1 * 46 * angle + f1 * 3.2 * rough) * m, (w2 * 46 + f2 * 3.2 * rough) * m); gy, gx = np.gradient(b); g = np.hypot(gx, gy) + 1e-6; d = abs(b) / g                 # разстояние до линията в пиксели
    t = np.clip(.5 + .5 * noise(n, seed + 5, 2.6, 1, 14), 0, 1.6); core = np.exp(-(d / (width * m * (.35 + t))) ** 1.4); halo = np.exp(-d / (width * m * 9 * (.3 + t))); return core * np.clip(t * 1.25, 0, 1), halo * t


def save(name, rgb, height, rough, ns=2048):
    d = f"{OUT}/{name}"; os.makedirs(d, exist_ok=True); q = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8); Image.fromarray(q(rgb)).save(d + "/color.webp", quality=88, method=5)
    gx = np.roll(height, -1, 1) - np.roll(height, 1, 1); gy = np.roll(height, -1, 0) - np.roll(height, 1, 0); v = np.stack([-gx, gy, np.ones_like(gx)], -1); v /= np.linalg.norm(v, axis=-1, keepdims=True)
    Image.fromarray(q(v * .5 + .5)).resize((ns, ns), Image.LANCZOS).save(d + "/normal.webp", quality=90 if ns > 1024 else 80, method=5); r = q(rough); Image.fromarray(np.dstack([r, r, r])).resize((1024, 1024), Image.LANCZOS).save(d + "/rough.webp", quality=85, method=5); print(name, [os.path.getsize(f"{d}/{x}.webp") // 1024 for x in ("color", "normal", "rough")], "KB", "средно #%02x%02x%02x" % tuple(q(rgb.mean((0, 1)))))


mix = lambda a, b, t: a + (b - a) * t[..., None]; C = lambda h: np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)


def marble(n, seed, base, cloud, vein, k=1.):
    c1, c2 = noise(n, seed, 2.8, 1, 90), noise(n, seed + 50, 2.2, 4, 500); a, ah = veins(n, seed + 10, 3, 5.5, .5); b, bh = veins(n, seed + 20, 7, 2.2, .8); f, _ = veins(n, seed + 30, 16, 1.1, 1.)
    img = np.ones((n, n, 3), np.float32) * C(base); img = mix(img, C(cloud), np.clip(.30 + .22 * c1 + .10 * c2, 0, .85)); img = mix(img, C(cloud), np.clip(ah * .5 + bh * .22, 0, .75) * k); img = mix(img, C(vein), np.clip(a * .78 + b * .42 + f * .16, 0, .92) * k)
    return img * (1 + .012 * noise(n, seed + 60, .4, 200, 1000))[..., None]


def statuario(n=2048): img = marble(n, 11, "#f1f1f0", "#cfd1d3", "#7f8488"); save("marble_statuario", img, .02 * noise(n, 90, 2, 1, 40), np.full((n, n), .16) + .02 * noise(n, 91, 2, 2, 200))


def stone_grey(n=2048): img = marble(n, 77, "#a8a9aa", "#87898b", "#dedfdf", .7); save("stone_grey", img, .015 * noise(n, 92, 1.6, 4, 300), np.full((n, n), .3) + .03 * noise(n, 93, 2, 2, 200))


def grey_stone(n=2048, tiles=(2, 4), m=2.4, grout=.002):
    """Плоча 2,4 × 2,4 m от осем плочки 120 × 60: четири къса от една сива плоча, завъртяни различно."""
    slab = marble(n, 211, "#adadad", "#828384", "#676869", .8); fine = noise(n, 300, 1.1, 60, 1000); slab *= (1 + .03 * fine)[..., None]; img = np.zeros_like(slab); hgt = np.zeros((n, n), np.float32); r = np.random.default_rng(5); cx, cy = tiles; W, H = n // cx, n // cy; g = max(1, round(grout / 2 / m * n)); rough = np.full((n, n), .34, np.float32) + .03 * noise(n, 301, 1.8, 8, 300)
    for j in range(cy):
        for i in range(cx):
            y, x = np.mgrid[:H, :W]; ox, oy = r.integers(0, n, 2); p = slab[(y + oy) % n, (x + ox) % n]; p = p[::-1, ::-1] if r.random() < .5 else p; img[j * H:(j + 1) * H, i * W:(i + 1) * W] = p * r.uniform(.965, 1.035)
    y, x = np.mgrid[:n, :n]; ex = np.minimum(x % W, W - 1 - x % W); ey = np.minimum(y % H, H - 1 - y % H); e = np.minimum(ex, ey); q = np.clip((e - g + .5), 0, 1); img = mix(np.ones_like(img) * C("#737475"), img, q); hgt = np.clip((e - g) / 2., -1, 0) * .5 + .012 * fine; rough = np.where(e < g, .9, rough); save("tiles_grey_stone", img, hgt, rough)


def rug_grey(n=2048):
    """Килим с къс косъм: избледняла сива шарка, видими снопчета. Една картина за целия килим, не се повтаря."""
    a, b, c = noise(n, 401, 2.4, 1, 40, 1.6), noise(n, 402, 2.0, 2, 90, .5), noise(n, 403, 1.6, 6, 300); w1, w2 = noise(n, 404, 2.6, 1, 20), noise(n, 405, 2.6, 1, 20); band = warp(a, w1 * 60, w2 * 60)
    t = np.clip(.5 + .20 * band + .11 * b + .08 * c, 0, 1); img = mix(np.ones((n, n, 3), np.float32) * C("#7e7f80"), C("#c3c2bf"), t); wear = np.clip(.5 * noise(n, 406, 1.2, 10, 700) + .35 * band - .55, 0, .8); img = mix(img, C("#d9d7d2"), wear); ink = np.clip(.5 * noise(n, 407, 1.4, 6, 500) - .4 * band - .95, 0, .5); img = mix(img, C("#58595b"), ink)
    tuft = noise(n, 408, -.6, 170, 420, 1.35); fib = noise(n, 409, .2, 300, 1000, .45); h = np.clip(tuft, -2, 2); img *= (1 + .085 * h + .05 * fib)[..., None]; save("rug_grey", img, 1.15 * h + .35 * fib, np.full((n, n), .97, np.float32), 1024)


if __name__ == "__main__":
    for k, f in dict(rug_grey=rug_grey, marble_statuario=statuario, stone_grey=stone_grey, tiles_grey_stone=grey_stone).items():
        if len(sys.argv) < 3 or k in sys.argv[2:]: f()
