"""Общи части за сцената на City Park: координати, мрежи, материали. Пуска се в Python с bpy (виж README.md)."""
import math, os
import bpy, numpy as np
from place import FLOOR, GEO, GROUND, HOME, LAT, LON, O, U, V

REPO = os.path.abspath(os.path.dirname(os.path.abspath(__file__)) + "/../..")
MODELS, TEX = REPO + "/frontend/public/catalog/models", REPO + "/frontend/public/catalog/textures"
KX, KY = 111320 * math.cos(math.radians(LAT)), 111070
BASE = 31.0                            # надморска височина на двора, m
EYE = (8.6, 6.9, 1.6)                  # откъде е снимана панорамата, в метри по плана
en = lambda lon, lat: ((lon - LON) * KX, (lat - LAT) * KY)
world = lambda x, z: (O[0] + x * U[0] + z * V[0], O[1] + x * U[1] + z * V[1])

_d = np.load(GEO + "/dem_src.npz")
_o, _x0, _y0 = _d["o"], int(_d["x0"]), int(_d["y0"])


def height(E, N):
    """Терен в метри спрямо двора; около комплекса е заравнен."""
    E, N = np.asarray(E, float), np.asarray(N, float)
    n = 4096
    px = ((LON + E / KX + 180) / 360 * n - _x0) * 256 - .5
    py = ((1 - np.arcsinh(np.tan(np.radians(LAT + N / KY))) / math.pi) / 2 * n - _y0) * 256 - .5
    ix, iy = np.clip(px.astype(int), 0, _o.shape[1] - 2), np.clip(py.astype(int), 0, _o.shape[0] - 2)
    fx, fy = np.clip(px - ix, 0, 1), np.clip(py - iy, 0, 1)
    h = (_o[iy, ix] * (1 - fx) + _o[iy, ix + 1] * fx) * (1 - fy) + (_o[iy + 1, ix] * (1 - fx) + _o[iy + 1, ix + 1] * fx) * fy
    h = np.where(h < .4, -4, h) - BASE
    r = np.hypot(E - 10, N - 5)
    k = np.clip((r - 190) / 160, 0, 1)
    return h * (k * k * (3 - 2 * k))


def device(S):
    """DEVICE=OPTIX (или CUDA) смята на видеокартата; текстурите се ограничават до 2K, за да се побере сцената в 6 GB."""
    d = os.environ.get("DEVICE", "CPU"); S.cycles.device = "CPU" if d == "CPU" else "GPU"
    if d == "CPU": return
    c = bpy.context.preferences.addons["cycles"].preferences; c.compute_device_type = d; c.get_devices()
    for x in c.devices: x.use = x.type == d
    S.render.use_simplify = True; S.cycles.texture_limit_render = "2048"; print("device", d, [x.name for x in c.devices if x.use], flush=True)


class Mesh:
    """Събира върхове и лица и прави един обект за материал."""
    def __init__(s): s.v, s.f, s.uv, s.c, s.n = [], [], [], [], 0

    def quad(s, a, b, c, d, uv=((0, 0), (1, 0), (1, 1), (0, 1)), col=None):
        s.v += [a, b, c, d]; s.f.append((s.n, s.n + 1, s.n + 2, s.n + 3)); s.n += 4; s.uv += uv
        if col is not None: s.c += [col] * 4

    def ngon(s, pts, uvs=None, col=None):
        k = len(pts); s.v += pts; s.f.append(tuple(range(s.n, s.n + k))); s.n += k; s.uv += uvs or [(p[0], p[1]) for p in pts]
        if col is not None: s.c += [col] * k

    def box(s, o, ux, uy, x0, x1, y0, y1, z0, z1, col=None):
        """Кутия в местна система: o начало, ux по дължината, uy навън."""
        p = lambda x, y, z: (o[0] + ux[0] * x + uy[0] * y, o[1] + ux[1] * x + uy[1] * y, z)
        L, D, Z = x1 - x0, y1 - y0, z1 - z0
        for a, b in (((x0, y1), (x1, y1)), ((x1, y0), (x0, y0)), ((x1, y1), (x1, y0)), ((x0, y0), (x0, y1))):
            w = math.hypot(b[0] - a[0], b[1] - a[1])
            s.quad(p(*b, z0), p(*a, z0), p(*a, z1), p(*b, z1), ((0, 0), (w, 0), (w, Z), (0, Z)), col)
        s.quad(p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), p(x0, y0, z1), ((L, 0), (L, D), (0, D), (0, 0)), col)
        s.quad(p(x0, y1, z0), p(x1, y1, z0), p(x1, y0, z0), p(x0, y0, z0), ((0, D), (L, D), (L, 0), (0, 0)), col)

    def build(s, name, mat, smooth=False, coll=None):
        if not s.f: return None
        m = bpy.data.meshes.new(name); m.from_pydata(s.v, [], s.f)
        u = m.uv_layers.new(name="UV"); u.data.foreach_set("uv", np.asarray(s.uv, np.float32).ravel())
        if len(s.c):
            a = m.color_attributes.new("col", "FLOAT_COLOR", "POINT"); c = np.ones((len(s.v), 4), np.float32); c[:, :3] = np.asarray(s.c, np.float32)[:, :3]; a.data.foreach_set("color", c.ravel())
        if smooth: m.polygons.foreach_set("use_smooth", np.ones(len(m.polygons), bool))
        m.materials.append(mat); o = bpy.data.objects.new(name, m); (coll or bpy.context.scene.collection).objects.link(o)
        return o


def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)


class Nodes:
    """Кратък запис на материали с възли."""
    def __init__(s, name):
        s.m = bpy.data.materials.new(name)
        s.m.use_nodes = True; s.t = s.m.node_tree; s.t.nodes.clear()
        s.out = s.t.nodes.new("ShaderNodeOutputMaterial")

    def n(s, kind, ins=None, **k):
        x = s.t.nodes.new(kind)
        for a, b in k.items(): setattr(x, a, b)
        for a, b in (ins or {}).items():
            i = x.inputs[a]
            if isinstance(b, bpy.types.NodeSocket): s.t.links.new(b, i)
            else: i.default_value = (*b, 1) if isinstance(b, tuple) and len(b) == 3 and i.type == 'RGBA' else b
        return x

    def done(s, shader): s.t.links.new(shader, s.out.inputs[0]); return s.m

    def pbsdf(s, **k):
        names = dict(color="Base Color", rough="Roughness", metal="Metallic", normal="Normal", alpha="Alpha", trans="Transmission Weight", ior="IOR", emit="Emission Color", power="Emission Strength", spec="Specular IOR Level", coat="Coat Weight", sub="Subsurface Weight")
        return s.n("ShaderNodeBsdfPrincipled", {names[a]: b for a, b in k.items()}).outputs[0]


def simple(name, color, rough=.6, metal=0., bump=0., scale=20., vary=0., **k):
    n = Nodes(name); c = lin(color) if isinstance(color, str) else color; ins = dict(color=c, rough=rough, metal=metal, **k)
    if bump or vary:
        g = n.n("ShaderNodeNewGeometry").outputs["Position"]; z = n.n("ShaderNodeTexNoise", {"Vector": g, "Scale": scale, "Detail": 6.}).outputs[0]
        if bump: ins["normal"] = n.n("ShaderNodeBump", {"Height": z, "Strength": bump, "Distance": .02}).outputs[0]
        if vary:
            z2 = n.n("ShaderNodeTexNoise", {"Vector": g, "Scale": scale * .07, "Detail": 5.}).outputs[0]
            f = n.n("ShaderNodeMapRange", {"Value": z2, "From Min": .3, "From Max": .7, "To Min": 1 - vary, "To Max": 1 + vary}).outputs[0]
            ins["color"] = n.n("ShaderNodeVectorMath", {0: c, "Scale": f}, operation="SCALE").outputs[0]
    return n.done(n.pbsdf(**ins))


def image(path, data=False):
    i = bpy.data.images.load(path, check_existing=True)
    if data: i.colorspace_settings.name = "Non-Color"
    return i


def pbr(name, folder, tile, tint=None, rough_mul=1., bump=1., uv=True):
    """Материал от сканираните текстури в каталога."""
    n = Nodes(name)
    c = n.n("ShaderNodeTexCoord").outputs["UV"] if uv else n.n("ShaderNodeNewGeometry").outputs["Position"]
    c = n.n("ShaderNodeVectorMath", {0: c, 1: (1 / tile,) * 3}, operation="MULTIPLY").outputs[0]
    d = f"{TEX}/{folder}/"
    col = n.n("ShaderNodeTexImage", {0: c}, image=image(d + "color.webp")).outputs[0]
    if tint: col = n.n("ShaderNodeMix", {"Factor": 1., "A": col, "B": (*tint, 1.)}, data_type="RGBA", blend_type="MULTIPLY").outputs[2] if False else n.n("ShaderNodeVectorMath", {0: col, 1: tint}, operation="MULTIPLY").outputs[0]
    ins = dict(color=col)
    if os.path.exists(d + "rough.webp"): ins["rough"] = n.n("ShaderNodeMath", {0: n.n("ShaderNodeTexImage", {0: c}, image=image(d + "rough.webp", True)).outputs[0], 1: rough_mul}, operation="MULTIPLY").outputs[0]
    ins["normal"] = n.n("ShaderNodeNormalMap", {"Color": n.n("ShaderNodeTexImage", {0: c}, image=image(d + "normal.webp", True)).outputs[0], "Strength": bump}).outputs[0]
    return n.done(n.pbsdf(**ins))


def instance(coll, loc, rot=0., scale=1., parent=None):
    e = bpy.data.objects.new(coll.name, None); e.instance_type = 'COLLECTION'; e.instance_collection = coll
    e.location = loc; e.rotation_euler = (0, 0, rot); e.scale = scale if isinstance(scale, tuple) else (scale,) * 3
    (parent or bpy.context.scene.collection).objects.link(e); return e


def library(name):
    """Колекция, която не е в сцената: само се копира."""
    return bpy.data.collections.new(name)


def load_model(file, name, h=None):
    """Каталожен .glb като колекция (разкомпресиран предварително в GEO/glb)."""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f"{GEO}/glb/{file}.glb"); c = library(name); new = [o for o in bpy.data.objects if o not in before]
    for o in new:
        for q in list(o.users_collection): q.objects.unlink(o)
        c.objects.link(o)
    return c
