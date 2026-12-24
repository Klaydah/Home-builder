"""
Проверява двата скрипта без Unreal: имитация на частите от API, които ползваме, строена от истински изнесен .glb.
    python unreal/test_mock.py дом.glb
Непознато име в имитацията дава грешка, вместо да мине незабелязано. Това проверява логиката ни, не самия Unreal.
"""
import json
import math
import os
import struct
import sys
import tempfile
import types

GLB = sys.argv[1]
U = types.ModuleType("unreal")
sys.modules["unreal"] = U
U._stroygen_test = True
CALLBACKS, LOG, SCREEN, KEYS = {}, [], {}, set()


class Vector:
    def __init__(self, x=0.0, y=0.0, z=0.0): self.x, self.y, self.z = float(x), float(y), float(z)
    def __sub__(s, o): return Vector(s.x - o.x, s.y - o.y, s.z - o.z)
    def __add__(s, o): return Vector(s.x + o.x, s.y + o.y, s.z + o.z)
    def length(s): return math.sqrt(s.x ** 2 + s.y ** 2 + s.z ** 2)


class Quat:
    """(x, y, z, w); за въртене в света на имитацията"""
    def __init__(self, x=0, y=0, z=0, w=1): self.v = (x, y, z, w)
    def __mul__(s, o):
        a, b, c, d = s.v; e, f, g, h = o.v
        return Quat(d * e + a * h + b * g - c * f, d * f - a * g + b * h + c * e, d * g + a * f - b * e + c * h, d * h - a * e - b * f - c * g)
    def turn(s, p):
        x, y, z, w = s.v; q = s * Quat(p.x, p.y, p.z, 0) * Quat(-x, -y, -z, w)
        return Vector(*q.v[:3])


class Rotator:
    def __init__(self, roll=0.0, pitch=0.0, yaw=0.0, quat=None): self.roll, self.pitch, self.yaw, self._q = roll, pitch, yaw, quat
    def q(self):
        # формулата на FRotator::Quaternion
        if self._q: return self._q
        sp, cp, sy, cy, sr, cr = (f(math.radians(a) / 2) for a in (self.pitch, self.yaw, self.roll) for f in (math.sin, math.cos))
        return Quat(cr * sp * sy - sr * cp * cy, -cr * sp * cy - sr * cp * sy, cr * cp * sy - sr * sp * cy, cr * cp * cy + sr * sp * sy)


class Base:
    PROPS = ()
    def __init__(self): self.p = {}
    def get_editor_property(self, n):
        if n not in self.p: raise Exception(f"няма свойство {n}")
        return self.p[n]
    def set_editor_property(self, n, v):
        if self.PROPS and n not in self.PROPS: raise Exception(f"няма свойство {n}")
        self.p[n] = v
    def get_class(self): return type("C", (), {"get_name": lambda s, o=self: type(o).__name__})()
    def get_path_name(self): return f"/{id(self)}"


class Material(Base):
    def __init__(self, name, blend): super().__init__(); self.name, self.blend = name, blend
    def get_name(self): return self.name
    def get_blend_mode(self): return self.blend
class MaterialInstanceDynamic(Material):
    def set_vector_parameter_value(self, n, c): self.p[n] = c


class SceneComponent(Base):
    def __init__(self, owner=None):
        super().__init__(); self.owner, self.on, self.mob = owner, True, "STATIC"; self.p.update(relative_rotation=Rotator(), relative_location=Vector())
    def set_mobility(self, m): self.mob = m
    def set_visibility(self, on, children): self.on = on
    def is_visible(self): return self.on
    def get_world_location(self): return self.owner.get_actor_location()
class PrimitiveComponent(SceneComponent): pass
class StaticMeshComponent(PrimitiveComponent):
    def __init__(self, owner, mats): super().__init__(owner); self.m = mats; self.p.update(static_mesh=Mesh(mats), cast_shadow=True)
    def get_num_materials(self): return len(self.m)
    def get_material(self, i): return self.m[i]
    def create_dynamic_material_instance(self, i, src): self.m[i] = MaterialInstanceDynamic("MaterialInstanceDynamic_0", src.blend); return self.m[i]
class LightBase(SceneComponent):
    def set_intensity(self, v): self.p["intensity"] = v
    def set_temperature(self, v): self.p["temperature"] = v
class DirectionalLightComponent(LightBase): pass
class SkyLightComponent(LightBase): pass
class PointLightComponent(LightBase):
    PROPS = ("intensity_units", "intensity", "attenuation_radius", "use_temperature", "temperature", "cast_shadows")
    def set_source_radius(self, v): pass
    def set_soft_source_radius(self, v): pass
class ExponentialHeightFogComponent(SceneComponent): pass
class CapsuleComponent(PrimitiveComponent):
    def set_capsule_size(self, r, h): self.r = r
class CharacterMovementComponent(Base): pass
class Mesh(Base):
    def __init__(self, mats): super().__init__(); self.p.update(body_setup=Base(), nanite_settings=Base(), static_materials=[type("S", (), {"material_interface": m})() for m in mats])
    def get_name(self): return "mesh"


WORLD = {"editor": [], "game": None}
class Actor(Base):
    COMP = SceneComponent
    def __init__(self, label=""):
        super().__init__(); self.label, self.parent, self.kids = label, None, []; self.root = self.COMP(self) if self.COMP is not StaticMeshComponent else StaticMeshComponent(self, [])
        self.p.update(tags=[], root_component=self.root); self.scale = Vector(1, 1, 1); self.centre = None
    # положение в света от веригата родители
    def world(self):
        r, l = self.root.p["relative_rotation"], self.root.p["relative_location"]
        if not self.parent: return r.q(), l
        q, o = self.parent.world(); s = self.parent.scale; return q * r.q(), o + q.turn(Vector(l.x * s.x, l.y * s.y, l.z * s.z))
    def get_actor_label(self): return self.label
    def set_actor_label(self, t): self.label = t
    def set_folder_path(self, t): pass
    def set_actor_scale3d(self, v): self.scale = v
    def get_actor_location(self): return self.world()[1]
    def get_actor_rotation(self): return self.root.p["relative_rotation"]
    def set_actor_rotation(self, r, t): self.root.p["relative_rotation"] = r; return True
    def movable(self): assert self.root.mob == "MOVABLE", f"{self.label} е Static и не може да се мести"
    def set_actor_relative_rotation(self, r, sweep, tp): self.movable(); self.root.p["relative_rotation"] = r
    def set_actor_relative_location(self, v, sweep, tp): self.movable(); self.root.p["relative_location"] = v
    def get_attach_parent_actor(self): return self.parent
    def get_attached_actors(self, reset=True, deep=False): return self.kids + ([g for k in self.kids for g in k.get_attached_actors(True, True)] if deep else [])
    def get_components_by_class(self, c): return [self.root] if isinstance(self.root, c) else []
    def get_component_by_class(self, c): return next(iter(self.get_components_by_class(c)), None)
    def get_actor_bounds(self, only, kids=False):
        if not isinstance(self.root, StaticMeshComponent): return Vector(), Vector()
        q, o = self.world(); s = self.centre or Vector(); return o + q.turn(s), Vector(20, 20, 20)
class StaticMeshActor(Actor): COMP = StaticMeshComponent
class DirectionalLight(Actor): COMP = DirectionalLightComponent
class SkyLight(Actor): COMP = SkyLightComponent
class PointLight(Actor): COMP = PointLightComponent
class SkyAtmosphere(Actor): pass
class PlayerStart(Actor): pass
class ExponentialHeightFog(Actor): COMP = ExponentialHeightFogComponent
class PostProcessVolume(Actor):
    def __init__(self, l=""): super().__init__(l); self.p["settings"] = Base()
class Pawn(Actor):
    COMP = CapsuleComponent
    def __init__(self): super().__init__("Pawn"); self.move = CharacterMovementComponent()
    def get_component_by_class(self, c): return self.move if c is CharacterMovementComponent else super().get_component_by_class(c)
PAWN = Pawn()


class Enum:
    def __init__(self, *n): [setattr(self, k, k) for k in n]
def subsystem(c): return c
class EditorActorSubsystem:
    @staticmethod
    def get_all_level_actors(): return list(WORLD["editor"])
    @staticmethod
    def spawn_actor_from_class(c, v, r=None): a = c(c.__name__); a.root.p["relative_location"] = v; a.root.p["relative_rotation"] = r or Rotator(); WORLD["editor"].append(a); return a
    @staticmethod
    def spawn_actor_from_object(o, v): return EditorActorSubsystem.spawn_actor_from_class(StaticMeshActor, v)
class World(Base):
    def __init__(self, n): super().__init__(); self.n = n
    def get_name(self): return self.n
class UnrealEditorSubsystem:
    get_editor_world = staticmethod(lambda: World("Editor")); get_game_world = staticmethod(lambda: WORLD["game"])
class LevelEditorSubsystem:
    new_level = staticmethod(lambda p: LOG.append("level " + p)); save_current_level = staticmethod(lambda: None)
class StaticMeshEditorSubsystem: get_number_verts = staticmethod(lambda m, l: 3000)
class Task:
    def __init__(self, n, t): pass
    def __enter__(self): return self
    def __exit__(self, *a): return False
    def make_dialog(self, b): pass
    def should_cancel(self): return False
    def enter_progress_frame(self, n): pass


def read(glb):
    with open(glb, "rb") as f:
        f.read(12); n, _ = struct.unpack("<II", f.read(8)); return json.loads(f.read(n))
DOC = read(GLB)
def split(m):
    """матрица по колони → преместване, кватернион, мащаб"""
    c = [m[0:3], m[4:7], m[8:11]]; s = [math.hypot(*v) for v in c]; a, b, d = ([v / k for v in col] for col, k in zip(c, s))
    w = math.sqrt(max(0, 1 + a[0] + b[1] + d[2])) / 2
    if w > 1e-3: q = [(b[2] - d[1]) / 4 / w, (d[0] - a[2]) / 4 / w, (a[1] - b[0]) / 4 / w, w]
    else:
        q = [math.sqrt(max(0, 1 + a[0] - b[1] - d[2])) / 2, math.sqrt(max(0, 1 - a[0] + b[1] - d[2])) / 2, math.sqrt(max(0, 1 - a[0] - b[1] + d[2])) / 2, 0]
        q[1] = math.copysign(q[1], a[1] + b[0]) if q[0] > 1e-3 else q[1]; q[2] = math.copysign(q[2], a[2] + d[0]) if q[0] > 1e-3 else math.copysign(q[2], b[2] + d[1])
    return {"translation": m[12:15], "rotation": q, "scale": s}
def build():
    """Каквото прави Interchange: възел → актьор, (x, y, z) → (x, z, y) · 100, кватернион → (−x, −z, −y, w)."""
    mats = [Material(m.get("name", f"m{i}"), "BLEND_TRANSLUCENT" if m.get("alphaMode") == "BLEND" else "BLEND_OPAQUE") for i, m in enumerate(DOC["materials"])]
    def make(i, parent):
        n = DOC["nodes"][i]; mesh = n.get("mesh"); a = StaticMeshActor(n.get("name", "node")) if mesh is not None else Actor(n.get("name", "node"))
        if mesh is not None:
            pr = DOC["meshes"][mesh]["primitives"]; a.root = StaticMeshComponent(a, [mats[p["material"]] for p in pr if "material" in p]); a.p["root_component"] = a.root
            b = DOC["accessors"][pr[0]["attributes"]["POSITION"]]; c = [(u + v) / 2 * 100 for u, v in zip(b["min"], b["max"])]; a.centre = Vector(c[0], c[2], c[1])
        if "matrix" in n: n = {**n, **split(n["matrix"])}
        t, r, s = n.get("translation", [0, 0, 0]), n.get("rotation", [0, 0, 0, 1]), n.get("scale", [1, 1, 1])
        a.root.p["relative_location"] = Vector(t[0] * 100, t[2] * 100, t[1] * 100); a.root.p["relative_rotation"] = Rotator(quat=Quat(-r[0], -r[2], -r[1], r[3])); a.scale = Vector(s[0], s[2], s[1])
        a.parent = parent; WORLD["editor"].append(a)
        if parent: parent.kids.append(a)
        for c in n.get("children", []): make(c, a)
    for i in DOC["scenes"][0]["nodes"]: make(i, None)


class Camera:
    at, to = Vector(), Vector(1, 0, 0)
    def get_camera_location(self): return Camera.at
    def get_camera_rotation(self): return Camera.to
class Controller(Base):
    def __init__(self): super().__init__(); self.p["player_camera_manager"] = Camera()
    def is_input_key_down(self, k): return k.p["key_name"] in KEYS
PC = Controller()
class Hit:
    def __init__(self, a): self.a = a
    def to_tuple(self): return (True, False, 0.5, 100.0, Vector(), self.a, self.a.root)
AIM = {"actor": None}
def cls(**k): return type("L", (), {n: staticmethod(f) for n, f in k.items()})
TMP = tempfile.mkdtemp()
U.__dict__.update(
    Vector=Vector, Rotator=Rotator, Name=str, Key=Base, LinearColor=lambda *a: a, Actor=Actor, PrimitiveComponent=PrimitiveComponent, StaticMeshComponent=StaticMeshComponent, MaterialInstanceDynamic=MaterialInstanceDynamic,
    DirectionalLight=DirectionalLight, SkyLight=SkyLight, PointLight=PointLight, SkyAtmosphere=SkyAtmosphere, PlayerStart=PlayerStart, ExponentialHeightFog=ExponentialHeightFog, PostProcessVolume=PostProcessVolume,
    DirectionalLightComponent=DirectionalLightComponent, SkyLightComponent=SkyLightComponent, PointLightComponent=PointLightComponent, ExponentialHeightFogComponent=ExponentialHeightFogComponent, CapsuleComponent=CapsuleComponent, CharacterMovementComponent=CharacterMovementComponent,
    ComponentMobility=Enum("MOVABLE"), LightUnits=Enum("CANDELAS"), BlendMode=Enum("BLEND_OPAQUE", "BLEND_MASKED"), CollisionTraceFlag=Enum("CTF_USE_COMPLEX_AS_SIMPLE"), TraceTypeQuery=Enum("TRACE_TYPE_QUERY1"), DrawDebugTrace=Enum("NONE"),
    EditorActorSubsystem=EditorActorSubsystem, UnrealEditorSubsystem=UnrealEditorSubsystem, LevelEditorSubsystem=LevelEditorSubsystem, StaticMeshEditorSubsystem=StaticMeshEditorSubsystem, get_editor_subsystem=subsystem, ScopedSlowTask=Task,
    log=lambda t: LOG.append(t), log_warning=lambda t: LOG.append("WARN " + t), log_error=lambda t: LOG.append("ERROR " + t), load_asset=lambda p: p,
    EditorAssetLibrary=cls(does_asset_exist=lambda p: False, save_directory=lambda *a, **k: True), Paths=cls(project_dir=lambda: TMP, convert_relative_path_to_full=lambda p: p),
    SystemLibrary=cls(execute_console_command=lambda w, c: None, print_string=lambda w, t, a, b, c, d, k: SCREEN.__setitem__(k, t), line_trace_single=lambda *a: Hit(AIM["actor"]) if AIM["actor"] else None),
    MathLibrary=cls(get_forward_vector=lambda r: r, compose_rotators=lambda a, b: Rotator(quat=b.q() * a.q()), make_rot_from_x=lambda v: Rotator(yaw=math.degrees(math.atan2(v.y, v.x)))),
    GameplayStatics=cls(get_player_controller=lambda w, i: PC, get_player_pawn=lambda w, i: PAWN, get_all_actors_of_class=lambda w, c: list(WORLD["editor"]), get_all_actors_with_tag=lambda w, t: [a for a in WORLD["editor"] if t in a.p["tags"]]),
    ImportAssetParameters=Base, InterchangeManager=cls(get_interchange_manager_scripted=lambda: type("M", (), {"import_scene": lambda s, p, src, par: (build(), True)[1]})(), create_source_data=lambda f: f),
    register_slate_post_tick_callback=lambda f: (CALLBACKS.__setitem__(len(CALLBACKS) + 1, f), len(CALLBACKS))[1], unregister_slate_post_tick_callback=lambda h: CALLBACKS.pop(h, None),
)
def pump(sec, dt=1 / 30):
    for _ in range(int(sec / dt)):
        for f in list(CALLBACKS.values()): f(dt)

here = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, here); sys.dont_write_bytecode = True
import stroygen_import
stroygen_import.run(GLB); pump(8)
print("\n".join(LOG)); assert not any(t.startswith(("ERROR", "WARN")) for t in LOG), "има предупреждения"
D = stroygen_import.manifest(GLB); assert os.path.isfile(os.path.join(TMP, "Content", "Python", "init_unreal.py"))
import stroygen_play
W = stroygen_play.Watcher(); level = next(t for t in LOG if t.startswith("level ")).rsplit("/", 1)[1]
WORLD["game"] = World(level); pump(0.2); H = W.home; assert H, LOG[-3:]
node = {a.label: a for a in WORLD["editor"]}
def tap(k): KEYS.add(k); pump(0.1); KEYS.discard(k); pump(2.5)
def below(a): return [x for x in a.get_attached_actors(True, True) if isinstance(x, StaticMeshActor)]
def tip(a): return max(below(a), key=lambda x: (x.get_actor_bounds(False)[0] - a.get_actor_location()).length())
def spot(x): return x.get_actor_bounds(False)[0]
# глTF очаква: завъртане angle около y от мястото на крилото; сравняваме къде отива най-далечната част
n = 0
for name, p in D["parts"].items():
    if p["motion"] != "hinge" or not name.startswith("hinge") or p.get("axis") != "y": continue
    if not any(t["kind"] == "opening" and t["id"] == p["group"] for t in D["targets"].values()): continue
    a = node[name]; root = a
    while root.label not in D["targets"]: root = root.parent
    far = tip(a); before, piv = spot(far), a.get_actor_location(); AIM["actor"] = below(a)[0]; tap("E"); after = spot(far)
    v = before - piv; q, _ = root.world(); t = p["angle"]  # Unreal yaw = −t
    want = Vector(piv.x + v.x * math.cos(t) + v.y * math.sin(t), piv.y - v.x * math.sin(t) + v.y * math.cos(t), piv.z + v.z)
    assert (after - want).length() < 1, (name, p, vars(after), vars(want)); tap("E"); assert (spot(far) - before).length() < 1; n += 1
m = 0
for name, p in D["parts"].items():  # фурна, миялна: завъртане около x в осите на уреда
    if p["motion"] != "hinge" or p.get("axis") != "x": continue
    a = node[name]; far = tip(a); piv = a.get_actor_location(); q = a.world()[0]; back = Quat(*[-c for c in q.v[:3]], q.v[3]); v = back.turn(spot(far) - piv); AIM["actor"] = below(a)[0]; tap("E"); t = p["angle"]
    want = piv + q.turn(Vector(v.x, v.y * math.cos(t) + v.z * math.sin(t), v.z * math.cos(t) - v.y * math.sin(t))); assert (spot(far) - want).length() < 1, (name, p); tap("E"); m += 1
print("падащи вратички, отворени правилно:", m)
print("врати и прозорци, отворени и затворени правилно:", n)
s = next(k for k, p in D["parts"].items() if p["motion"] == "slide"); AIM["actor"] = below(node[s])[0]; a0 = node[s].get_actor_location(); tap("E"); print("чекмедже се изтегля с", round((node[s].get_actor_location() - a0).length()), "cm; надпис:", SCREEN["SGhint"]); tap("E")
on = lambda: sum(c.is_visible() for c in H.lamps.values()); a = on(); Camera.at = Vector(172, 385, 160); tap("L"); b = on(); tap("K"); c = on(); tap("K"); print("лампи светят:", a, "→ L", b, "→ K", c, "→ K", on()); assert b == a - 1
AIM["actor"] = next(x for x in WORLD["editor"] if x.label in D["walls"] and D["walls"][x.label][1] and H.slot(x.root, 0) == "paint"); tap("F"); assert isinstance(AIM["actor"].root.m[0], MaterialInstanceDynamic); print("боя: сменена")
t = next((k for k, v in D["targets"].items() if v.get("colors") and "car_" in k), None)  # апартамент без кола: прескача се
if t:
    AIM["actor"] = below(node[t])[0]; tap("F"); print("кола: сменени материали", sum(isinstance(m, MaterialInstanceDynamic) for x in below(node[t]) for m in x.root.m))
tap("T"); print("небе:", SCREEN["SGsky"])
assert not W.broken, LOG[-2:]; print("Play: наред")
