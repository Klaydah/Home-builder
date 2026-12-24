"""Модерна баня в черно и сиво, направена от нас в Blender: вградена тоалетна, окачен шкаф с мивка, душ комплект и лира с хавлии.
python make_bath.py <изходна папка> [имена]   Ползва инструментите от make_ware.py; материалът се казва body/accent, за да го пребоядисва каталогът."""
import math, sys
MINE = ["own_wc_wall", "own_vanity_100", "own_shower_black", "own_towel_rail", "own_bath_shelf"]
if len(sys.argv) < 3: sys.argv += MINE
from make_ware import *  # noqa: F403  имената по-горе не са в JOBS, затова там не се прави нищо

MATS.update({
    "matt": dict(c=(.022, .022, .024), r=.38, m=.35), "ceramic_white": dict(c=(.9, .9, .9), r=.07, coat=1), "seat": dict(c=(.88, .88, .88), r=.16, coat=.4),
    "front": dict(c=(.27, .28, .29), r=.42), "stone": dict(c=(.55, .56, .57), r=.25), "gap": dict(c=(.012, .012, .013), r=.8),
    "towel": dict(c=(.62, .64, .65), r=1), "towel2": dict(c=(.3, .31, .33), r=1), "amber": dict(c=(.1, .045, .015), r=.12), "label": dict(c=(.8, .8, .79), r=.6), "water": dict(c=(.75, .8, .82), r=.02),
})
T = math.tau


def loft(name, rings, m, cap0=True, cap1=True, smooth=50, sub=1, **kw):
    """Повърхност през затворени контури с еднакъв брой точки."""
    bm = bmesh.new(); R = [[bm.verts.new(p) for p in r] for r in rings]; n = len(R[0])
    for a, b in zip(R, R[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    if cap0: bm.faces.new(R[0][::-1])
    if cap1: bm.faces.new(R[-1])
    o = obj(name, bm, m, smooth=smooth, **kw)
    if sub: o.modifiers.new("s", "SUBSURF").levels = sub; o.modifiers["s"].render_levels = sub
    return o


def dshape(z, w, front, back, n=72, p=2.35, inset=0.):
    """Контур на тоалетна чиния отгоре: права откъм стената, заоблена отпред."""
    w -= inset; front += inset; back -= inset; mid = back - (back - front) * .42; out = []
    for i in range(n):
        a = T * i / n; c, s = math.cos(a), math.sin(a)
        if s < 0: x, y = math.copysign(abs(c) ** (2 / p), c) * w, mid - abs(s) ** (2 / p) * (mid - front)
        else: q = 9; x, y = math.copysign(abs(c) ** (2 / q), c) * (w - (w * .045) * s), mid + s ** (2 / q) * (back - mid)
        out.append((x, y, z))
    return out


def rounded(w, d, r, z=0., cx=0., cy=0., k=8):
    out = []
    for q, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(k + 1): a = math.pi / 2 * (q + i / k); out.append((cx + sx * (w / 2 - r) + math.cos(a) * r, cy + sy * (d / 2 - r) + math.sin(a) * r, z))
    return out


def slab(name, w, d, h, at, m, r=.01, e=.0015, **kw):
    """Плоча със заоблени ъгли отгоре и фина фаска."""
    return loft(name, [rounded(w - 2 * e, d - 2 * e, r, 0), rounded(w, d, r, e), rounded(w, d, r, h - e), rounded(w - 2 * e, d - 2 * e, r, h)], m, sub=0, smooth=30, at=at, **kw)


def wc_wall():
    """Конзолна тоалетна без ръб: казанчето е в стената, отпред остават чинията и бялата плочка с бутона. Гръб y = +0,27; пълна височина от дъното на чинията."""
    B = .27; H = .345
    prof = [(0, .098, .015), (.012, .118, -.02), (.05, .135, -.075), (.12, .150, -.145), (.2, .166, -.205), (.28, .177, -.25), (.325, .181, -.263), (H - .004, .182, -.266), (H, .1805, -.2645)]
    inner = [(H, .150, -.232), (H - .008, .147, -.228), (H - .05, .143, -.22), (H - .13, .118, -.17), (H - .2, .075, -.09), (H - .225, .045, -.04)]
    rings = [dshape(z, w, f, B) for z, w, f in prof] + [dshape(z, w, f, B - .16 - (H - z) * .25) for z, w, f in inner]
    loft("bowl", rings, "ceramic_white", sub=1, smooth=60)
    lathe("wat", [(0, 0), (.05, 0)], "water", 40, 1, at=(0, -.02, H - .195))
    for k, (z, t, i) in enumerate(((H + .003, .014, .0), (H + .0195, .019, -.002))):          # седалка и капак с плавно затваряне
        a, bk = .184 - i, B - .055; R = lambda zz, ins: dshape(zz, a, -.27 + i, bk, inset=ins)
        rings = [R(z, .004), R(z + .003, 0), R(z + t - .006, 0), R(z + t - .0015, .003), R(z + t, .009)]
        if k: rings += [R(z + t + .002, .04), R(z + t + .003, .09)]
        loft("seat", rings, "seat", sub=1, smooth=60)
    for s in (-1, 1): lathe("hn", [(0, -.013), (.011, -.013, 1), (.011, .013, 1), (0, .013)], "seat", 24, 1, at=(s * .075, B - .038, H + .02), rot=(0, math.pi / 2, 0))
    # бяла квадратна плочка за водата: тънка рамка, вътре квадратен бутон, разделен на голямо и малко пускане
    slab("plate", .2, .2, .009, (0, B, .9825), "seat", .008, rot=(math.pi / 2, 0, 0)); slab("gapp", .152, .152, .0004, (0, B - .0089, .9825), "gap", .006, rot=(math.pi / 2, 0, 0))
    slab("btn", .0975, .147, .004, (-.0248, B - .009, .9825), "ceramic_white", .004, .0012, rot=(math.pi / 2, 0, 0)); slab("btn", .0475, .147, .004, (.0498, B - .009, .9825), "ceramic_white", .004, .0012, rot=(math.pi / 2, 0, 0))


def tap(x, y, z, reach=.155, m="matt"):
    """Нисък смесител с правоъгълен чучур."""
    lathe("tb", [(0, 0), (.0265, 0, 1), (.0265, .004), (.0225, .008), (.0222, .125, 1), (.0212, .127), (0, .127)], m, 48, 3, at=(x, y, z))
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.scale(bm, vec=(.03, reach, .014), verts=bm.verts); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=.0035, segments=4, profile=.5, affect="EDGES"); obj("sp", bm, m, at=(x, y - reach / 2 - .008, z + .102), rot=(math.radians(4), 0, 0))
    lathe("ae", [(0, 0), (.0095, 0, 1), (.0095, .006), (0, .006)], "steel", 24, 1, at=(x, y - reach + .012, z + .0835)); lathe("cap", [(0, 0), (.0222, 0, 1), (.0222, .016), (.0205, .019), (0, .0195)], m, 48, 3, at=(x, y, z + .1295))
    slab("lv", .016, .075, .006, (x, y + .008, z + .149), m, .006, .0015, rot=(math.radians(9), 0, 0))


def vanity_100():
    """Окачен шкаф 100 × 48 с две чекмеджета, каменен плот и купа за мивка; гръб y = +0,24."""
    slab("body", .996, .455, .5, (0, .0125, 0), "front", .003)
    for z in (.004, .2545):
        box("dr", (.992, .019, .2375), (0, -.2285, z + .11875), "body", .0018, 3)
        box("gr", (.986, .022, .011), (0, -.2215, z + .2415), "gap", .001, 1)                      # канал за хващане вместо дръжка
        slab("lip", .992, .004, .011, (0, -.2362, z + .2265), "matt", .0015, .0006)
    box("ms", (.99, .44, .006), (0, .012, .503), "gap", .001, 1); slab("top", 1.0, .48, .022, (0, 0, .506), "accent", .004, .002)
    W, D = .47, .345; cy = -.022; z0 = .528                                                       # купа: тънка стена 9 mm, меки ъгли
    R = lambda z, k, r: rounded(W * k, D * k - (1 - k) * .03, r, z, 0, cy, 12)
    loft("bas", [R(z0, .80, .07), R(z0 + .004, .83, .075), R(z0 + .02, .875, .085), R(z0 + .07, .955, .097), R(z0 + .112, .996, .105), R(z0 + .1175, 1, .106), R(z0 + .12, .992, .104), R(z0 + .1185, .972, .1), R(z0 + .105, .958, .097), R(z0 + .06, .915, .09), R(z0 + .024, .82, .08), R(z0 + .013, .6, .07), R(z0 + .0105, .2, .025)], "ceramic_white", sub=1, smooth=70)
    lathe("dr", [(0, .0), (.031, 0, 1), (.031, .0025), (.028, .0045), (0, .005)], "matt", 48, 3, at=(0, cy, z0 + .0108)); tap(0, .19, z0, .175)
    # сапун, дървена поставка, сгъната кърпа
    for x, h, r, m in ((.365, .135, .031, "amber"), (.437, .105, .029, "label")):
        lathe("bt", [(0, 0), (r - .002, 0, 1), (r, .003), (r, h - .012), (r - .006, h - .002), (.0125, h + .003, 1), (.0125, h + .014, 1), (0, h + .014)], m, 48, 4, at=(x, .1, z0)); lathe("lb", [(r + .0003, h * .25, 1), (r + .0003, h * .7, 1)], "label" if m == "amber" else "matt", 48, 1, at=(x, .1, z0))
        lathe("pc", [(0, 0), (.0145, 0, 1), (.0145, .016), (.006, .018, 1), (.0045, .04, 1), (0, .04)], "matt", 32, 2, at=(x, .1, z0 + h + .012)); tube("pn", [(x, .1, z0 + h + .045), (x, .1, z0 + h + .058), (x, .088, z0 + h + .062), (x, .058, z0 + h + .056)], .0042, "matt")
    for i in range(3): box("tw", (.2, .15, .019), (-.37, .07, z0 + .0105 + i * .0188), "towel" if i != 1 else "towel2", .0092, 5)


def shower_black():
    """Черна душ колона с термостат: пита 30 cm, ръчен душ и маркуч. Гръб y = 0 (стена), напред е −y; z = 0 е 85 cm над пода."""
    m = "matt"; box("th", (.3, .042, .046), (0, -.062, .1), m, .014, 6)
    for s in (-1, 1):
        lathe("kn", [(0, 0), (.0235, 0, 1), (.0245, .003), (.0245, .042), (.0225, .046), (0, .047)], m, 48, 3, at=(s * .148, -.062, .1), rot=(0, s * math.pi / 2, 0)); lathe("fl", [(0, 0), (.033, 0, 1), (.033, .007), (.03, .011), (.014, .013, 1), (.014, .05, 1), (0, .05)], m, 48, 2, at=(s * .075, 0, .1), rot=(math.pi / 2, 0, 0)); tube("kr", [(s * (.158 + .006 * k), -.062 + math.cos(a) * .0249, .1 + math.sin(a) * .0249) for k in (0,) for a in [T * i / 32 for i in range(32)]], .0007, "steel", 5, 1, True)
    rz = 1.27; tube("rs", [(0, -.062, .12), (0, -.062, .5), (0, -.062, rz - .06), (0, -.075, rz - .015), (0, -.115, rz), (0, -.3, rz), (0, -.385, rz), (0, -.408, rz - .012), (0, -.415, rz - .035)], .0105, m, 24, 10)
    lathe("jt", [(0, 0), (.012, 0, 1), (.02, .012), (.02, .02), (.0115, .026, 1), (0, .026)], m, 32, 3, at=(0, -.415, rz - .062)); lathe("hd", [(0, .0), (.143, 0, 1), (.15, .0012), (.15, .0055), (.148, .008), (.03, .0095), (.0, .012)], m, 96, 3, at=(0, -.415, rz - .07))
    for q, k in ((.02, 6), (.045, 12), (.07, 18), (.095, 24), (.12, 30)):
        for i in range(k): a = T * i / k; lathe("nz", [(0, 0), (.0022, 0, 1), (.0016, -.0025), (0, -.0027)], "rubber", 6, 1, at=(math.cos(a) * q, -.415 + math.sin(a) * q, rz - .07))
    for z in (.85, 1.12): tube("br", [(0, -.062, z), (0, 0, z)], .008, m, 20, 1); lathe("bf", [(0, 0), (.021, 0, 1), (.021, .006), (0, .008)], m, 40, 2, at=(0, 0, z), rot=(math.pi / 2, 0, 0))
    # държач и ръчен душ
    box("sl", (.034, .044, .05), (0, -.066, .72), m, .01, 5); tube("ho", [(.0, -.085, .72), (0, -.105, .722)], .011, m, 20, 1); d = Vector((0, -.42, .907)).normalized(); p = Vector((0, -.115, .70)); q = lambda t: tuple(p + d * t)
    tube("hh", [q(-.075), q(-.02), q(.05), q(.12)], lambda t: .0125 + .0015 * math.sin(math.pi * t), m, 24, 6); f = p + d * .165; rot = d.to_track_quat("Z", "Y").to_euler(); n = Vector((0, -.907, -.42))
    lathe("hp", [(0, 0), (.049, 0, 1), (.0525, .002), (.053, .007), (.045, .014), (.02, .019), (0, .02)], m, 64, 4, at=tuple(f + n * .012), rot=tuple(n.to_track_quat("-Z", "Y").to_euler())); tube("nk", [q(.115), q(.14), tuple(f + n * .002)], .0135, m, 20, 5)
    lathe("sp", [(0, 0), (.044, 0, 1), (.044, .0012), (0, .0012)], "rubber", 48, 1, at=tuple(f + n * .0135), rot=tuple(n.to_track_quat("-Z", "Y").to_euler()))
    e = q(-.08); H = [e, tuple(p + d * -.11), (.012, -.1, .5), (.07, -.1, .2), (.1, -.1, -.12), (.085, -.098, -.38), (.03, -.09, -.47), (-.035, -.08, -.4), (-.052, -.07, -.18), (-.045, -.063, .02), (-.045, -.062, .078)]
    path = tube("hs", H, lambda t: .0072 + .0007 * math.sin(t * 1400), m, 14, 60); lathe("nt", [(0, 0), (.011, 0, 1), (.011, .022), (0, .022)], m, 24, 1, at=(-.045, -.062, .062))


def drape(w, front, back, r, m, y0, z0, x0, seed=0, th=.007):
    """Хавлия, преметната през тръба: тежи надолу и прави леки гънки."""
    N, K = 44, 70; L1 = front; L = front + back + math.pi * r; bm = bmesh.new(); g = []
    for j in range(K + 1):
        s = j / K * L; row = []
        for i in range(N + 1):
            u = i / N; x = (u - .5) * w
            if s < L1: y, z, k = -r, -(L1 - s), (L1 - s) / front
            elif s > L1 + math.pi * r: y, z, k = r, -(s - L1 - math.pi * r), (s - L1 - math.pi * r) / front
            else: a = (s - L1) / r; y, z, k = -math.cos(a) * r, math.sin(a) * r, 0
            fold = (math.sin(u * 9.2 + seed) * .010 + math.sin(u * 21 + seed * 2.3) * .0035) * min(1, k * 1.6 + .08); row.append(bm.verts.new((x0 + x * (1 - .035 * k) + math.sin(seed + k * 3) * .004 * k, y0 + y + (fold if y < 0 else -abs(fold) * .3) - .004 * k, z0 + z + math.sin(u * 7 + seed) * .003 * k)))
        g.append(row)
    for j in range(K):
        for i in range(N): bm.faces.new((g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]))
    o = obj("tw", bm, m, smooth=80); q = o.modifiers.new("t", "SOLIDIFY"); q.thickness = th; q.offset = 0; b = o.modifiers.new("b", "BEVEL"); b.width = .0028; b.segments = 2; b.limit_method = "ANGLE"
    for k in (.055, .07): tube("bd", [(x0 + (i / 20 - .5) * w * .966, y0 - r - th * .62 + (math.sin(i / 20 * 9.2 + seed) * .010 + math.sin(i / 20 * 21 + seed * 2.3) * .0035), z0 - front + k + .003) for i in range(21)], .0016, "towel2" if m == "towel" else "towel", 6, 2)


def towel_rail():
    """Черна лира за хавлии 50 × 120; гръб y = 0."""
    W, H = .5, 1.2
    for s in (-1, 1):
        slab("v", .03, .04, H, (s * (W / 2 - .015), -.075, 0), "matt", .006, .002)
        for z in (.1, H - .1): tube("w", [(s * (W / 2 - .015), -.06, z), (s * (W / 2 - .015), 0, z)], .009, "matt", 20, 1); lathe("wf", [(0, 0), (.019, 0, 1), (.019, .006), (0, .007)], "matt", 32, 2, at=(s * (W / 2 - .015), 0, z), rot=(math.pi / 2, 0, 0))
    for g in ((.05, 5), (.37, 5), (.69, 5), (1.0, 4)):
        for i in range(g[1]): tube("h", [(-W / 2 + .02, -.09, g[0] + i * .045), (W / 2 - .02, -.09, g[0] + i * .045)], .011, "matt", 20, 1)
    tube("vl", [(W / 2 - .015, -.075, 0), (W / 2 - .015, -.075, -.05)], .011, "matt", 20, 1); lathe("vh", [(0, 0), (.017, 0, 1), (.019, .004), (.019, .05), (.015, .055), (0, .056)], "matt", 32, 3, at=(W / 2 - .015, -.095, -.04), rot=(math.pi / 2, 0, 0)); tube("vp", [(W / 2 - .015, -.075, -.04), (W / 2 - .015, 0, -.04)], .008, "matt", 20, 1)
    drape(.40, .47, .36, .019, "towel", -.09, 1.135, -.012, .7); drape(.30, .36, .3, .019, "towel2", -.09, .55, .05, 2.4)


def bath_shelf():
    """Черен рафт за душа с шампоани; гръб y = 0."""
    slab("b", .32, .11, .005, (0, -.055, 0), "matt", .008, .001)
    tube("r", [(-.157, 0, .035), (-.157, -.1, .035), (-.147, -.107, .035), (.147, -.107, .035), (.157, -.1, .035), (.157, 0, .035)], .0035, "matt", 12, 3)
    for x, r, h, m in ((-.1, .031, .2, "matt"), (-.02, .031, .2, "label"), (.06, .027, .165, "amber")):
        lathe("bt", [(0, 0), (r - .002, 0, 1), (r, .003), (r, h - .02), (r - .008, h - .004), (.012, h, 1), (.012, h + .006, 1), (0, h + .006)], m, 48, 4, at=(x, -.052, .005)); lathe("lb", [(r + .0004, h * .22, 1), (r + .0004, h * .62, 1)], "label" if m != "label" else "matt", 48, 1, at=(x, -.052, .005)); lathe("cp", [(0, 0), (.0135, 0, 1), (.0135, .022), (0, .023)], "matt", 32, 1, at=(x, -.052, .005 + h + .003))
    box("sb", (.055, .035, .02), (.123, -.052, .016), "towel", .008, 5)


for k, f in zip(MINE, (wc_wall, vanity_100, shower_black, towel_rail, bath_shelf)):
    if k in ONLY: reset(); f(); export(k)
