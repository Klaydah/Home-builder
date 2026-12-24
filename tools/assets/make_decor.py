"""Тапет, платове, килим и под, направени от нас.
python make_decor.py ../../frontend/public/catalog/textures [имена]
Рисунките са наши: палмовите листа се чертаят перце по перце. Подът реже дъски от oak_veneer_01 (Poly Haven, CC0)."""
import math, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from make_stone import OUT, C, marble, mix, noise, save, veins, warp


def palm(n=2048, m=1.6):
    """Палмови листа в матово злато върху сиво-кафяво. Рисува се два пъти по-голямо и се смалява, за да са чисти перцата."""
    k = 2; N = n * k; px = N / m; r = np.random.default_rng(8)
    ink, hgt = Image.new("RGBA", (N, N), (0, 0, 0, 0)), Image.new("L", (N, N), 0); d, dh = ImageDraw.Draw(ink), ImageDraw.Draw(hgt)
    lo, mid, hi = (np.array(C(c)) * 255 for c in ("#66502f", "#9c7f50", "#c6ab7a"))
    tone = lambda t: tuple(int(v) for v in (lo + (mid - lo) * min(1, t * 2) if t < .5 else mid + (hi - mid) * min(1, t * 2 - 1))) + (255,)
    def poly(pts, col, z):
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                if max(xs) + ox < 0 or min(xs) + ox > N or max(ys) + oy < 0 or min(ys) + oy > N: continue
                q = [(x + ox, y + oy) for x, y in pts]; d.polygon(q, fill=col); dh.polygon(q, fill=z)
    def leaf(x, y, a, L, W, bend, light):
        """Дръжка от (x, y) по посока a; от нея тръгват перца, които се извиват към върха."""
        R = 36; P = []
        for i in range(R + 1):
            t = i / R; b = a + bend * t; P.append((x, y, b)); x += math.cos(b) * L / R; y += math.sin(b) * L / R
        jobs = []
        for i in range(2, R):
            t = i / R; px0, py0, b = P[i]; ln = W * min(1, .35 + t * 3.2) * (1 - t ** 2.2 * .86) * r.uniform(.84, 1.12); th = .0066 * px * (.8 + .4 * math.sin(math.pi * t))
            for s in (-1, 1):
                a0 = b + s * (math.radians(50) - math.radians(28) * t + r.uniform(-.05, .05)); cv = -s * .16; pts = []; seg = 7; qx, qy = px0, py0; spine = []
                for j in range(seg + 1): u = j / seg; spine.append((qx, qy, a0 + cv * u)); qx += math.cos(a0 + cv * u) * ln / seg; qy += math.sin(a0 + cv * u) * ln / seg
                wd = lambda u: th * (.35 + 1.0 * math.sin(math.pi * min(1, u * .8 + .12))) * (1 - u ** 5)
                left = [(sx - math.sin(sa) * wd(j / seg) / 2, sy + math.cos(sa) * wd(j / seg) / 2) for j, (sx, sy, sa) in enumerate(spine)]; right = [(sx + math.sin(sa) * wd(j / seg) / 2, sy - math.cos(sa) * wd(j / seg) / 2) for j, (sx, sy, sa) in enumerate(spine)]; axis = [(sx, sy) for sx, sy, _ in spine]
                lt = light + (.24 if s > 0 else -.16) + r.uniform(-.10, .10)
                jobs.append((left, right, axis, lt))
        # първо тъмната сянка под всяко перце: тя отделя листата едно от друго
        for left, right, axis, _ in jobs: grow = [(ax + (qx - ax) * 2.3 + .001 * px, ay + (qy - ay) * 2.3 + .0016 * px) for side in (left, right[::-1]) for (qx, qy), (ax, ay) in zip(side, axis if side is left else axis[::-1])]; poly(grow, (72, 60, 49, 255), 30)
        for left, right, axis, lt in jobs: poly(left + axis[::-1], tone(np.clip(lt + .13, 0, 1)), 215); poly(right + axis[::-1], tone(np.clip(lt - .13, 0, 1)), 165)
        for i in range(R): (x0, y0, b0), (x1, y1, _) = P[i], P[i + 1]; w = .0035 * px * (1.25 - i / R); nx, ny = -math.sin(b0) * w, math.cos(b0) * w; poly([(x0 + nx, y0 + ny), (x1 + nx, y1 + ny), (x1 - nx, y1 - ny), (x0 - nx, y0 - ny)], tone(np.clip(light + .3, 0, 1)), 240)
    cols, rows = 7, 4; todo = []
    for c in range(cols):
        for q in range(rows):
            up = r.random() < .9; lean = (1 if (c + q) % 2 else -1) * r.uniform(.12, .70); a = (-math.pi / 2 if up else math.pi / 2) + lean
            todo.append(((c + .5 + r.uniform(-.16, .16)) / cols * N, (q + (c % 2) * .5 + r.uniform(-.12, .12)) / rows * N, a, r.uniform(.56, .72) * px, r.uniform(.24, .31) * px, -lean * r.uniform(.4, 1.2), r.uniform(.26, .66)))
    for i in r.permutation(len(todo)): leaf(*todo[i])
    ink = np.asarray(ink.resize((n, n), Image.LANCZOS), np.float32) / 255; h = np.asarray(hgt.resize((n, n), Image.LANCZOS), np.float32) / 255; a = ink[..., 3]
    silk = noise(n, 501, .9, 30, 900, .07); cloud = noise(n, 502, 2.6, 1, 30); base = np.ones((n, n, 3), np.float32) * C("#6d6562") * (1 + .045 * silk + .05 * cloud)[..., None]
    foil = ink[..., :3] * (1 + .05 * noise(n, 503, 1.2, 8, 500) + .02 * silk)[..., None]; worn = np.clip(a * (1 - .16 * np.clip(noise(n, 504, 1.0, 20, 800), 0, 2)), 0, 1)
    save("wallpaper_palm", base * (1 - worn[..., None]) + foil * worn[..., None], 2.2 * h + .10 * silk, .82 - .42 * worn + .02 * silk)


def rug_ivory(n=2048):
    """Килим с тъкани редове: слонова кост, която се разпада на златисти, кафяви и сиви петна. Една картина за целия килим."""
    y, x = np.mgrid[:n, :n].astype(np.float32); fib = noise(n, 600, .2, 300, 1000, .5); big, med, fine = noise(n, 601, 2.7, 1, 14), noise(n, 602, 1.9, 4, 90, .55), noise(n, 603, 1.3, 20, 500, .5); row = noise(n, 604, 1.4, 18, 260, .16)
    edge = .42 * big + .62 * med + .30 * fine + .55 * row; img = np.ones((n, n, 3), np.float32) * C("#d9cfbf") * (1 + .025 * row + .03 * med)[..., None]
    hue = noise(n, 605, 2.4, 2, 30); spot = np.ones_like(img) * C("#8f7a5c"); spot = mix(spot, C("#8c8880"), np.clip(hue * 1.2, 0, 1)); spot = mix(spot, C("#9a7c48"), np.clip(-hue * 1.3 - .55, 0, .75)); spot *= (1 + .16 * fine + .12 * med)[..., None]
    t = np.clip((edge - .10) * 3.4, 0, 1); img = mix(img, spot, t * .88); lines = np.clip((noise(n, 606, 1.2, 40, 420, .12) - .9) * 2.2, 0, 1) * np.clip(1.1 - abs(edge - .15) * 1.3, 0, 1); img = mix(img, C("#b39f82"), lines * .7)
    tuft = np.clip(noise(n, 607, -.6, 170, 420, 1.3), -2, 2); img *= (1 + .06 * tuft + .04 * fib)[..., None]; save("rug_ivory", img, 1.0 * tuft + .35 * fib - 1.6 * t, np.full((n, n), .97, np.float32), 1024)


def rug_cream(n=2048):
    """Кремав килим за хола: рошави ивици с висок косъм между редове ниски бримки. Една картина за целия килим."""
    y, x = np.mgrid[:n, :n].astype(np.float32) / n; r = np.random.default_rng(12); w1, w2 = noise(n, 611, 2.2, 1, 24, .5) * .004, noise(n, 612, 1.6, 10, 200) * .0016; u = (x + w1 + w2) % 1; e = np.cumsum(r.uniform(.6, 1.9, 22)); e = e / e[-1]; k = np.searchsorted(e, u); lo = np.concatenate([[0], e])[k]; hi = e[np.minimum(k, 21)]; edge = np.minimum(u - lo, hi - u); high = (k % 2 == 0) * np.clip(edge / .004, 0, 1)
    loop = np.cos(x * n / 14 * math.tau) * np.cos(y * n / 14 * math.tau + (np.floor(x * n / 14) % 2) * math.pi); shag = np.clip(noise(n, 613, .6, 40, 300, 1.2), -2, 2); fib = noise(n, 614, .2, 300, 1000, .6); h = high * (.9 * shag + 1.6) + (1 - high) * .6 * loop
    img = np.ones((n, n, 3), np.float32) * C("#d6cfc3"); img = mix(img, C("#e4ded4"), high); img *= (1 + .07 * shag * high + .05 * loop * (1 - high) + .035 * fib + .02 * noise(n, 615, 2.4, 1, 30))[..., None]; save("rug_cream", img, 1.3 * h + .3 * fib, np.full((n, n), .97, np.float32), 1024)


def velvet(n=1024):
    """Кадифе: къс мъх, който лежи на различни страни и затова светлее и тъмнее на петна."""
    a, b, c = noise(n, 621, 2.3, 2, 40, 1.4), noise(n, 622, 1.8, 8, 200, .7), noise(n, 623, .1, 120, 500, .8); e = warp(a, b * 14, a * 10); t = np.tanh(e * 1.1) * .5 + .12 * b
    img = np.ones((n, n, 3), np.float32) * .78 * (1 + .15 * t + .05 * c)[..., None]; save("velvet", img, .22 * c + .25 * b, .62 - .10 * t, 1024)


def satin(n=1024, m=.32, stripe=.010):
    """Памучен сатен на ивици: матова и лъскава ивица през 1 cm, едва различим цвят."""
    y, x = np.mgrid[:n, :n].astype(np.float32) / n * m; k = round(m / (2 * stripe)); p = (y / m * k) % 1; s = np.clip((abs(p - .5) - .25) * 30 + .5, 0, 1); q = noise(n, 631, .3, 120, 500, .4); q2 = noise(n, 632, .3, 120, 500, 2.2)
    img = np.ones((n, n, 3), np.float32) * .80 * (1 + .075 * (s - .5) + .035 * q + .02 * q2)[..., None]; save("satin_stripe", img, .5 * s + .10 * q + .08 * q2, .74 - .24 * s, 1024)


def marble_beige(n=2048): img = marble(n, 141, "#ded3c4", "#c9b9a4", "#a58f76", .75); f = noise(n, 142, 1.2, 60, 900); img *= (1 + .035 * np.clip(f, -2, 2))[..., None]; save("marble_beige", img, .02 * f, np.full((n, n), .26) + .03 * noise(n, 143, 2, 2, 200))


def herringbone_oak(n=2048, W=.15, rep=2):
    """Едра рибена кост в светъл дъб: дъски 15 × 75 cm с фаска, всяка от друго място на фурнира. Дава и страната на картината."""
    k = 5; L = k * W; m = rep * k * math.sqrt(2) * W; src = Image.open(f"{OUT}/veneer_oak/color.webp").convert("RGB"); V = 1.83; vn = 1400; src = np.asarray(src.resize((vn, vn), Image.LANCZOS), np.float32) / 255; av = src.mean((0, 1)); g = (src / av).mean(-1); g = 1 + (g - 1) * .5; r = np.random.default_rng(4)
    y, x = np.mgrid[:n, :n].astype(np.float32) * (m / n); a, b = (x + y) / math.sqrt(2) / W, (x - y) / math.sqrt(2) / W; i, j = np.floor(a).astype(int), np.floor(b).astype(int); q = (i - j) % (2 * k); H = q < k
    # по дължина и напречно на дъската, в метри; начало на дъската за неповторим номер
    al = np.where(H, q + (a - i), (q - k) * -1 + (k - 1) + (b - j)) * W; ac = np.where(H, b - j, a - i) * W; si = np.where(H, i - q, i); sj = np.where(H, j, j - (2 * k - 1 - q))
    # центърът на дъската, върнат в рамките на картината, прави шева невидим
    cx = np.where(H, si + k / 2, si + .5); cy = np.where(H, sj + .5, sj + k / 2); X, Y = (cx + cy) / math.sqrt(2) * W, (cx - cy) / math.sqrt(2) * W; key = (np.round((X % m) / m * 4096).astype(int) % 4096) * 5000 + np.round((Y % m) / m * 4096).astype(int) % 4096; ids, inv = np.unique(key, return_inverse=True); inv = inv.reshape(n, n); c = len(ids); print("дъски", c, "страна", round(m, 3))
    # надлъжно на фурнира жилките вървят по y
    oy, ox = r.random(c) * V, r.random(c) * V; fl = np.where(r.random(c) < .5, 1, -1); uu = ((ac * fl[inv] + ox[inv]) % V) / V * vn; vv = ((al * .55 + oy[inv]) % V) / V * vn; G = g[vv.astype(int) % vn, uu.astype(int) % vn]
    tone = r.normal(0, 1, c)[inv]; warm = r.normal(0, 1, c)[inv]; col = mix(np.ones((n, n, 3), np.float32) * C("#9b846d"), C("#ae9780"), np.clip(.5 + .17 * tone, 0, 1)); col = mix(col, C("#93795f"), np.clip(.14 * warm, 0, .3)); col *= G[..., None]
    e = np.minimum(np.minimum(al, L - al), np.minimum(ac, W - ac)); gap = np.clip((e - .0004) / .0012, 0, 1); col = mix(np.ones_like(col) * C("#54463a"), col, .72 + .28 * gap); save("herringbone_oak", col, np.clip((e - .0016) / .0016, -1, 0) * 1.1 + .55 * (G - 1), .52 - .35 * (G - 1) + .10 * (1 - gap))


def slabs(name, slab, m, nx, ny, joint, seed, rough, bump, n=2048, grout=.0016):
    """Реже плочки от по-голяма плоча: всяка е друг къс, понякога завъртян; тънка фуга с цвят joint."""
    r = np.random.default_rng(seed); W, H = n // nx, n // ny; g = max(1., grout / 2 / m * n); img = np.zeros_like(slab); y, x = np.mgrid[:H, :W]
    for j in range(ny):
        for i in range(nx):
            oy, ox = r.integers(0, n, 2); p = slab[(y + oy) % n, (x + ox) % n]; p = p[::-1, ::-1] if r.random() < .5 else p; img[j * H:(j + 1) * H, i * W:(i + 1) * W] = p * r.uniform(.985, 1.015)
    y, x = np.mgrid[:n, :n]; e = np.minimum(np.minimum(x % W, W - 1 - x % W), np.minimum(y % H, H - 1 - y % H)); q = np.clip(e - g + .5, 0, 1); img = mix(np.ones_like(img) * C(joint), img, q); save(name, img, np.clip((e - g) / 2., -1, 0) * .5 + bump, np.where(e < g, .85, rough))


def calacatta(n=2048):
    """Мраморни плочки 60 × 120, прави: топло бяло и коси сиво-бежови жилки, които се разцепват и пак се събират."""
    y, x = np.mgrid[:n, :n].astype(np.float32); m = n / 2048; c1, c2 = noise(n, 700, 2.8, 1, 60), noise(n, 701, 2.0, 6, 500); img = np.ones((n, n, 3), np.float32) * C("#e4dfd7"); img = mix(img, C("#d2cbc1"), np.clip(.24 + .20 * c1 + .08 * c2, 0, .7)); w1, w2, w3 = noise(n, 702, 2.7, 1, 40), noise(n, 703, 1.9, 6, 300), noise(n, 704, 1.4, 60, 700)
    # жилките вървят стръмно нагоре: линии по наклонена посока, изкривени от шум; ивицата между две линии е леко затъмнена
    for k, (cnt, wd, st, sd) in enumerate(((3, 4.4, 1.0, 710), (4, 2.6, .85, 720), (7, 1.2, .55, 730))):
        ph = (x * cnt - y * (1 + k)) / n + .085 * noise(n, sd, 2.7, 1, 30) + .010 * w2 + .0022 * w3; d = abs((ph + .5 * k) % 1 - .5) * n / math.hypot(cnt, 1); t = np.clip(.62 + .55 * noise(n, sd + 1, 2.4, 1, 14), 0, 1.5); core = np.exp(-(d / (wd * m * (.4 + t))) ** 1.5); d2 = abs((ph + .5 * k + .030 * (1 + .8 * noise(n, sd + 2, 2.4, 1, 10))) % 1 - .5) * n / math.hypot(cnt, 1); twin = np.exp(-(d2 / (wd * .6 * m)) ** 1.5) * t
        band = np.exp(-(d / (wd * m * 11 * (.3 + t))) ** 1.2); img = mix(img, C("#a49889"), np.clip(band * .52 * st * t, 0, .62)); img = mix(img, C("#675e55"), np.clip((core * t + .8 * twin) * st * .85, 0, .88))
    slabs("tiles_calacatta", img * (1 + .010 * w3)[..., None], 2.4, 4, 2, "#b9b2a8", 71, .20 + .02 * w2, .010 * w3)


def dark_stone(n=2048):
    """Подът на банята: тъмен камък с тънки ръждиви и светли пукнатини, плочки 60 × 60."""
    c1, c2, c3 = noise(n, 740, 2.6, 1, 60), noise(n, 741, 1.7, 8, 500), noise(n, 742, .8, 80, 1000); img = np.ones((n, n, 3), np.float32) * C("#37373a"); img = mix(img, C("#4b4a4b"), np.clip(.30 + .22 * c1 + .15 * c2, 0, .9)); a, ah = veins(n, 743, 8, 1.1, 1.1, 2.); b, _ = veins(n, 753, 16, .8, 1.3, 2.)
    img = mix(img, C("#6a5446"), np.clip(ah * .18, 0, .4)); img = mix(img, C("#a07f63"), np.clip(a * .62, 0, .8)); img = mix(img, C("#8d8a86"), np.clip(b * .34, 0, .5)); slabs("tiles_dark_stone", img * (1 + .05 * c3)[..., None], 2.4, 4, 4, "#2a2a2c", 72, .40 + .03 * c2, .05 * c3)


def leaves_tile(n=2048, m=2.4):
    """Плочки с тропически листа в сиво: бледи широки листа отзад, тъмни дланести и перести отпред, всичко като избледняла гравюра."""
    k = 2; N = n * k; px = N / m; r = np.random.default_rng(21); im = Image.new("RGB", (N, N), "#b5afa7"); shade = lambda v: tuple(int(c) for c in np.array(C("#2f3134")) * 255 * (1 - v) + np.array(C("#d3cdc4")) * 255 * v)
    d = ImageDraw.Draw(im, "RGBA")
    def poly(pts, col, a=255):
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                if max(xs) + ox < 0 or min(xs) + ox > N or max(ys) + oy < 0 or min(ys) + oy > N: continue
                d.polygon([(x + ox, y + oy) for x, y in pts], fill=(*col, a))
    def blade(x, y, a, L, W, bend, v, ribs=0, wave=0., split=True):
        """Един лист: две половини с различна светлина, средна жила и странични жилки."""
        S = 30; P = []; cx, cy = x, y
        for i in range(S + 1): t = i / S; b = a + bend * (t - .3); P.append((cx, cy, b, t)); cx += math.cos(b) * L / S; cy += math.sin(b) * L / S
        wd = lambda t: W * math.sin(math.pi * min(1, t ** .72)) ** .9 * (1 + wave * math.sin(t * 26 + x)); mid = [(p[0], p[1]) for p in P]
        side = {s: [(px0 - s * math.sin(b) * wd(t), py0 + s * math.cos(b) * wd(t)) for px0, py0, b, t in P] for s in (-1, 1)}
        off = .0035 * px; sh = [(qx + off, qy + off * 1.4) for qx, qy in side[-1] + side[1][::-1]]; poly(sh, (26, 27, 29), 90)
        for s in (-1, 1): poly(side[s] + mid[::-1], shade(np.clip(v + (.09 if s > 0 else -.07), 0, 1)))
        if ribs:
            for i in range(2, S - 1):
                if i % max(1, S // ribs): continue
                x0, y0, b, t = P[i]
                for s in (-1, 1):
                    ln = wd(t) * .96; q = b + s * 1.0; w = .0008 * px; ex, ey = x0 + math.cos(q) * ln * 1.15, y0 + math.sin(q) * ln * 1.15; nx, ny = -math.sin(q) * w, math.cos(q) * w; poly([(x0 + nx, y0 + ny), (ex, ey), (x0 - nx, y0 - ny)], shade(np.clip(v + (.20 if v < .5 else -.17), 0, 1)), 200)
        w = .0014 * px
        for p, q in zip(P, P[1:]): nx, ny = -math.sin(p[2]) * w * (1.2 - p[3]), math.cos(p[2]) * w * (1.2 - p[3]); poly([(p[0] + nx, p[1] + ny), (q[0] + nx, q[1] + ny), (q[0] - nx, q[1] - ny), (p[0] - nx, p[1] - ny)], shade(np.clip(v + (.26 if v < .5 else -.22), 0, 1)))
    def grid(cnt, j=.3):
        o = [((i + .5 + r.uniform(-j, j)) / cnt * N, (q + .5 + (i % 2) * .5 + r.uniform(-j, j)) / cnt * N) for i in range(cnt) for q in range(cnt)]; return [o[i] for i in r.permutation(len(o))]
    for x, y in grid(8): blade(x, y, r.uniform(0, math.tau), r.uniform(.42, .62) * px, r.uniform(.085, .135) * px, r.uniform(-.6, .6), r.uniform(.56, .92), 12, .03)
    for x, y in grid(6, .4): blade(x, y, r.uniform(0, math.tau), r.uniform(.44, .62) * px, r.uniform(.11, .17) * px, r.uniform(-.5, .5), r.uniform(.44, .78), 15, .02)
    fade = Image.new("RGB", (N, N), "#b3ada5"); im.paste(Image.blend(im, fade, .10)); d = ImageDraw.Draw(im, "RGBA")
    for x, y in grid(5, .42):                                                                # перести тъмни клони
        a = r.uniform(0, math.tau); v = r.uniform(.10, .34); L = r.uniform(.48, .64) * px; b = a; cx, cy = x, y; bend = r.uniform(-.9, .9)
        for i in range(13):
            t = i / 12; b = a + bend * t; cx += math.cos(b) * L / 13; cy += math.sin(b) * L / 13
            for s in (-1, 1): blade(cx, cy, b + s * (1.0 - .45 * t), (.165 - .08 * t) * px * r.uniform(.85, 1.1), .0185 * px, -s * .35, np.clip(v + r.uniform(-.05, .08), 0, 1), 0)
    for x, y in grid(5, .42):                                                                # дланести листа: 6-8 пръста от една точка
        a = r.uniform(0, math.tau); c = r.integers(6, 9); v = r.uniform(.05, .30); R = r.uniform(.21, .32) * px
        for i in range(c): blade(x, y, a + i * math.tau / c * .92, R * r.uniform(.8, 1.1), R * .145, r.uniform(-.25, .25), np.clip(v + r.uniform(-.05, .10), 0, 1), 9)
    ink = np.asarray(im.resize((n, n), Image.LANCZOS), np.float32) / 255; w1, w2 = noise(n, 760, 2.2, 2, 80), noise(n, 761, .9, 30, 900); old = np.clip(.10 + .13 * w1 + .09 * w2, 0, .5); ink = mix(ink, C("#b7b1a8"), old) * (1 + .03 * w2)[..., None]; ink = mix(ink, C("#9a7f62"), np.clip(.05 * noise(n, 762, 1.8, 4, 200) - .02, 0, .16))
    y, x = np.mgrid[:n, :n]; W, H = n // 4, n // 2; e = np.minimum(np.minimum(x % W, W - 1 - x % W), np.minimum(y % H, H - 1 - y % H)); q = np.clip(e - .2, 0, 1); save("tiles_leaves", mix(np.ones_like(ink) * C("#8f8a84"), ink, q), np.clip((e - .7) / 2., -1, 0) * .5 + .012 * w2, np.where(e < .7, .85, .30 + .03 * w2))


def concrete_wood(n=2048):
    """Мебелна плоскост в сиво-кафяво: следи като от бетон, дръпнати по дължина на дървото. Повтаря се през 1,6 m."""
    a, b, c, e = noise(n, 770, 2.3, 1, 60, 3.2), noise(n, 771, 1.5, 4, 500, .16), noise(n, 772, 1.2, 20, 900, .10), noise(n, 773, 1.9, 3, 200, 1.3); img = np.ones((n, n, 3), np.float32) * C("#605856"); img = mix(img, C("#777070"), np.clip(.40 + .20 * a + .16 * e, 0, 1)); img = mix(img, C("#484244"), np.clip(.14 * b + .10 * c, 0, .6)); img *= (1 + .035 * c + .02 * b)[..., None]
    save("front_concrete", img, .10 * c + .08 * b, .50 + .04 * b, 1024)


if __name__ == "__main__":
    for k, f in dict(wallpaper_palm=palm, rug_ivory=rug_ivory, rug_cream=rug_cream, velvet=velvet, satin_stripe=satin, marble_beige=marble_beige, herringbone_oak=herringbone_oak, tiles_calacatta=calacatta, tiles_dark_stone=dark_stone, tiles_leaves=leaves_tile, front_concrete=concrete_wood).items():
        if len(sys.argv) < 3 or k in sys.argv[2:]: f()
