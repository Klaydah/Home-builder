"""
StroyGen → Unreal Engine 5: внася изнесения .glb и подготвя дома за разходка.

Как се пуска (виж README.md в тази папка), в Output Log, режим Cmd:
    py "D:/.../Home-builder/unreal/stroygen_import.py"                       последният .glb от „Изтеглени“
    py "D:/.../Home-builder/unreal/stroygen_import.py" "C:/.../дом.glb"      точно този

Прави следното:
  1. нов level /Game/StroyGen/Maps/<име>
  2. внася .glb като сцена през Interchange (асинхронно, затова настройката продължава след края му)
  3. слънце, небе, мъгла, SkyLight в реално време и Lumen, настроени за карта с 6 GB
  4. истинска светлина във всяка стая и във всяка лампа
  5. подвижни врати, чекмеджета и уреди; Nanite и колизии; старт до входната врата
  6. stroygen_play.py в Content/Python: E, L, K, T и F работят, докато върви Play

Логиката е проверена с имитация на Unreal (unreal/test_mock.py), не на жива инсталация:
при грешка прати редовете с [StroyGen] от Output Log.
"""
import glob
import json
import math
import os
import re
import shutil
import struct
import sys
import traceback

import unreal

ROOT = "/Game/StroyGen"

# Настройки за 6 GB видеопамет. PROFILE = "photo" вдига качеството за снимки, не за разходка.
PROFILE = "walk"
CVARS = {
    "walk": {
        "r.DynamicGlobalIlluminationMethod": 1,   # Lumen
        "r.ReflectionMethod": 1,                  # Lumen
        "r.Lumen.HardwareRayTracing": 0,          # софтуерният Lumen пести памет
        "r.Shadow.Virtual.Enable": 1,
        "r.Streaming.PoolSize": 2000,
        "r.ScreenPercentage": 67,                 # TSR вдига до пълна резолюция
        "sg.GlobalIlluminationQuality": 2,
        "sg.ReflectionQuality": 2,
        "sg.ShadowQuality": 2,
        "sg.TextureQuality": 2,
    },
    "photo": {
        "r.DynamicGlobalIlluminationMethod": 1,
        "r.ReflectionMethod": 1,
        "r.Streaming.PoolSize": 2500,
        "r.ScreenPercentage": 100,
        "sg.GlobalIlluminationQuality": 3,
        "sg.ReflectionQuality": 3,
        "sg.ShadowQuality": 3,
        "sg.TextureQuality": 3,
    },
}

_keep_alive = []  # Python иначе изтрива обектите, докато импортът още върви


def log(msg):
    unreal.log("[StroyGen] " + msg)


def warn(msg):
    unreal.log_warning("[StroyGen] " + msg)


def actors():
    return unreal.get_editor_subsystem(unreal.EditorActorSubsystem)


def set_props(obj, **props):
    """Задава свойства едно по едно: имената понякога се сменят между версиите и едно липсващо не бива да спира всичко."""
    for name, value in props.items():
        try:
            obj.set_editor_property(name, value)
        except Exception as exc:
            warn(f"{obj.get_class().get_name()}.{name}: пропуснато ({exc})")


def spawn(cls, label, x=0.0, y=0.0, z=0.0, pitch=0.0, yaw=0.0, roll=0.0):
    a = actors().spawn_actor_from_class(cls, unreal.Vector(x, y, z), unreal.Rotator(roll=roll, pitch=pitch, yaw=yaw))
    a.set_actor_label(label)
    a.set_folder_path("StroyGen/Lighting")
    return a


def add_lighting():
    sun = spawn(unreal.DirectionalLight, "SG_Sun", z=1000, pitch=-42, yaw=35)
    comp = sun.get_component_by_class(unreal.DirectionalLightComponent)
    comp.set_mobility(unreal.ComponentMobility.MOVABLE)
    set_props(comp, intensity=8.0, atmosphere_sun_light=True, use_temperature=True, temperature=5600.0, light_source_angle=1.2)
    tag(sun, "SG|sun|0")

    spawn(unreal.SkyAtmosphere, "SG_Atmosphere")

    sky = spawn(unreal.SkyLight, "SG_SkyLight", z=500)
    comp = sky.get_component_by_class(unreal.SkyLightComponent)
    comp.set_mobility(unreal.ComponentMobility.MOVABLE)
    set_props(comp, real_time_capture=True, intensity=1.0)
    tag(sky, "SG|sky|0")

    fog = spawn(unreal.ExponentialHeightFog, "SG_Fog")
    set_props(fog.get_component_by_class(unreal.ExponentialHeightFogComponent), fog_density=0.006, volumetric_fog=False)

    ppv = spawn(unreal.PostProcessVolume, "SG_PostProcess")
    set_props(ppv, unbound=True)
    s = ppv.get_editor_property("settings")
    # окото трябва да може да свикне с тъмна стая: долната граница беше 0.4 EV и вътре оставаше черно
    set_props(
        s,
        override_auto_exposure_min_brightness=True, auto_exposure_min_brightness=-2.5,
        override_auto_exposure_max_brightness=True, auto_exposure_max_brightness=8.0,
        override_auto_exposure_bias=True, auto_exposure_bias=0.7,
        override_auto_exposure_speed_up=True, auto_exposure_speed_up=4.0,
        override_auto_exposure_speed_down=True, auto_exposure_speed_down=3.0,
        override_local_exposure_highlight_contrast_scale=True, local_exposure_highlight_contrast_scale=0.75,
        override_local_exposure_shadow_contrast_scale=True, local_exposure_shadow_contrast_scale=0.75,
        override_bloom_intensity=True, bloom_intensity=0.3,
        override_vignette_intensity=True, vignette_intensity=0.2,
    )
    ppv.set_editor_property("settings", s)


def lamp(label, x, y, z, candela, name):
    a = spawn(unreal.PointLight, label, x, y, z)
    a.set_folder_path("StroyGen/Lamps")
    c = a.get_component_by_class(unreal.PointLightComponent)
    c.set_mobility(unreal.ComponentMobility.MOVABLE)
    set_props(c, intensity_units=unreal.LightUnits.CANDELAS, intensity=candela, attenuation_radius=900.0, use_temperature=True, temperature=3000.0, cast_shadows=True)
    try:
        c.set_source_radius(6.0)
        c.set_soft_source_radius(12.0)
    except Exception as exc:
        warn(f"радиус на лампата: {exc}")
    tag(a, "SG|lamp|" + name)
    return a


def add_lamps(data, to_ue):
    """Истинска светлина във всяка стая и на мястото на всяка лампа от каталога. Файлът .glb носи само формите."""
    y = data["y0"] + data["ceiling"] - 0.18
    lit = {l.get("room") for l in data["lamps"] if l["k"] >= 0.8}
    disc = unreal.load_asset("/Engine/BasicShapes/Cylinder")
    for r in data["rooms"]:
        x, w, z = to_ue(r["x"], y, r["z"])
        lamp("SG_Room_" + safe(r["id"]), x, w, z, 3.4 * min(2.2, max(0.55, r["area"] / 12.0)), "room:" + r["id"])
        if r["id"] not in lit and disc:
            d = actors().spawn_actor_from_object(disc, unreal.Vector(x, w, z + 14.0))
            d.set_actor_label("SG_Disc_" + safe(r["id"]))
            d.set_folder_path("StroyGen/Lamps")
            d.set_actor_scale3d(unreal.Vector(0.36, 0.36, 0.06))
            d.get_component_by_class(unreal.StaticMeshComponent).set_editor_property("cast_shadow", False)
    for l in data["lamps"]:
        x, w, z = to_ue(*l["p"])
        a = lamp("SG_Lamp_" + safe(l["id"]), x, w, z, 2.6 * l["k"], l["id"])
        if l.get("room"):  # денем светят таванните; лампите от каталога се палят с E или K
            a.get_component_by_class(unreal.PointLightComponent).set_visibility(False, False)
    log(f"Светлини: {len(data['rooms'])} стаи, {len(data['lamps'])} лампи")


def add_ground(origin, extent, z=-2.0):
    mesh = unreal.load_asset("/Engine/BasicShapes/Plane")
    g = actors().spawn_actor_from_object(mesh, unreal.Vector(origin.x, origin.y, z))
    g.set_actor_label("SG_Ground")
    g.set_folder_path("StroyGen")
    size = max(extent.x, extent.y) * 2 / 100.0 + 200
    g.set_actor_scale3d(unreal.Vector(size, size, 1))


def manifest(glb):
    """Описът, който StroyGen слага в .glb: подвижни части, лампи, стаи, цветове."""
    with open(glb, "rb") as f:
        magic, _, _ = struct.unpack("<4sII", f.read(12))
        if magic != b"glTF":
            return None
        size, _ = struct.unpack("<II", f.read(8))
        doc = json.loads(f.read(size))
    return next((n["extras"]["stroygen"] for n in doc.get("nodes", []) if "stroygen" in n.get("extras", {})), None)


def safe(text):
    return re.sub(r"[^A-Za-z0-9]+", "_", text).strip("_")


def tag(actor, *names):
    tags = list(actor.get_editor_property("tags"))
    tags += [unreal.Name(n) for n in names]
    actor.set_editor_property("tags", tags)


def match_nodes(new, data):
    """Актьор → име от описа. Имената са уникални; Unreal понякога добавя наставка."""
    known = set(data["parts"]) | set(data["targets"]) | set(data["walls"])
    out = {}
    for a in new:
        label = a.get_actor_label()
        name = label if label in known else next((n for n in (safe(label), re.sub(r"_\d+$", "", label)) if n in known), None)
        if name and name not in out:
            out[name] = a
    return out


def find_mapping(found, data):
    """glTF (x надясно, y нагоре, z към теб) → Unreal. Очакваното е (x, z, y) · 100; проверява се по пантите."""
    maps = {
        "x,z,y": lambda x, y, z: (x * 100, z * 100, y * 100), "z,x,y": lambda x, y, z: (z * 100, x * 100, y * 100),
        "-z,x,y": lambda x, y, z: (-z * 100, x * 100, y * 100), "x,-z,y": lambda x, y, z: (x * 100, -z * 100, y * 100),
    }
    pts = [(found[n].get_actor_location(), p["p"]) for n, p in data["parts"].items() if n in found and p["motion"] == "hinge"]
    if not pts:
        return maps["x,z,y"]

    def error(f):
        return sum(math.dist((v.x, v.y, v.z), f(*p)) for v, p in pts) / len(pts)

    best = min(maps, key=lambda k: error(maps[k]))
    e = error(maps[best])
    log(f"Оси {best}, средно отклонение {e:.1f} cm по {len(pts)} панти")
    if e > 5 or best != "x,z,y":
        warn("Осите не са каквито се очаква: светлините и вратите може да са разместени. Прати този ред.")
    return maps[best]


def make_movable(actor):
    """Подвижната част и всичко закачено за нея."""
    for a in [actor] + list(actor.get_attached_actors(True, True)):
        root = a.get_editor_property("root_component")
        if root:
            root.set_mobility(unreal.ComponentMobility.MOVABLE)


def install_play(level_name, data):
    """Описът на дома до проекта и скриптът за Play в Content/Python, за да тръгва сам с редактора."""
    here = os.path.dirname(os.path.abspath(__file__))
    project = unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir())
    os.makedirs(os.path.join(project, "StroyGen"), exist_ok=True)
    with open(os.path.join(project, "StroyGen", level_name + ".json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    py = os.path.join(project, "Content", "Python")
    os.makedirs(py, exist_ok=True)
    shutil.copyfile(os.path.join(here, "stroygen_play.py"), os.path.join(py, "stroygen_play.py"))
    init, line = os.path.join(py, "init_unreal.py"), "import stroygen_play  # StroyGen: врати и лампи в Play\n"
    old = open(init, encoding="utf-8").read() if os.path.isfile(init) else ""
    if "import stroygen_play" not in old:
        with open(init, "a", encoding="utf-8") as f:
            f.write(("\n" if old and not old.endswith("\n") else "") + line)
    if py not in sys.path:
        sys.path.append(py)
    import importlib
    import stroygen_play
    importlib.reload(stroygen_play)


def configure_actors(before, data, level_name):
    new = [a for a in actors().get_all_level_actors() if a.get_path_name() not in before]
    if not new:
        warn("Импортът не създаде актьори. Провери дали .glb е изнесен от изгледа „Отвън“ или „Разходка“.")
        return
    found = match_nodes(new, data) if data else {}
    to_ue = find_mapping(found, data) if data else None
    for name, a in found.items():
        tag(a, "SG|node|" + name)
        if name in data["walls"]:
            tag(a, "SG.Wall")
        if name in data["parts"]:
            tag(a, "SG|part|" + name, "StroyGen.Openable")
            make_movable(a)
    if data:
        missing = [n for n in data["parts"] if n not in found]
        log(f"Разпознати: {len(found)} от {len(data['parts']) + len(data['targets']) + len(data['walls'])} части")
        if missing:
            warn(f"{len(missing)} подвижни части не са намерени, например {missing[:3]}; в нивото има {[a.get_actor_label() for a in new[:5]]}")
        add_lamps(data, to_ue)
        lamps = {l["id"] for l in data["lamps"]}
        for name, a in found.items():
            if data["targets"].get(name, {}).get("id") in lamps:  # абажурът не бива да затвори светлината в себе си
                for part in [a] + list(a.get_attached_actors(True, True)):
                    for c in part.get_components_by_class(unreal.StaticMeshComponent):
                        set_props(c, cast_shadow=False)
        install_play(level_name, data)

    meshes = set()
    lo, hi = unreal.Vector(1e9, 1e9, 1e9), unreal.Vector(-1e9, -1e9, -1e9)
    for a in new:
        origin, ext = a.get_actor_bounds(False)
        if ext.length() > 0:
            lo = unreal.Vector(min(lo.x, origin.x - ext.x), min(lo.y, origin.y - ext.y), min(lo.z, origin.z - ext.z))
            hi = unreal.Vector(max(hi.x, origin.x + ext.x), max(hi.y, origin.y + ext.y), max(hi.z, origin.z + ext.z))
        for c in a.get_components_by_class(unreal.StaticMeshComponent):
            m = c.get_editor_property("static_mesh")
            if m:
                meshes.add(m)
            # стъклото не спира слънцето и лампите
            if any(x and x.get_blend_mode() not in (unreal.BlendMode.BLEND_OPAQUE, unreal.BlendMode.BLEND_MASKED) for x in (c.get_material(i) for i in range(c.get_num_materials()))):
                set_props(c, cast_shadow=False, affect_distance_field_lighting=False)

    sms = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
    nanite = 0
    with unreal.ScopedSlowTask(max(1, len(meshes)), "StroyGen: Nanite и колизии") as task:
        task.make_dialog(True)
        for m in meshes:
            if task.should_cancel():
                break
            task.enter_progress_frame(1)
            try:
                body = m.get_editor_property("body_setup")
                if body:
                    body.set_editor_property("collision_trace_flag", unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
                translucent = any(
                    s.material_interface and s.material_interface.get_blend_mode() not in (unreal.BlendMode.BLEND_OPAQUE, unreal.BlendMode.BLEND_MASKED)
                    for s in m.get_editor_property("static_materials")
                )
                # Nanite има смисъл при повече триъгълници; стъклото не се поддържа
                if not translucent and sms.get_number_verts(m, 0) > 2000:
                    ns = m.get_editor_property("nanite_settings")
                    ns.set_editor_property("enabled", True)
                    m.set_editor_property("nanite_settings", ns)
                    nanite += 1
            except Exception as exc:
                warn(f"{m.get_name()}: {exc}")

    centre = unreal.Vector((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, 0)
    # тревата идва от файла (с дупка за басейна); плоскостта е само предпазна мрежа под нея
    lawn = any(re.match(r"ground[_\d]*$", a.get_actor_label()) for a in new)
    add_ground(centre, unreal.Vector((hi.x - lo.x) / 2, (hi.y - lo.y) / 2, 0), -260.0 if lawn else -2.0)
    if data:
        sp = data["spawn"]
        x, y, z = to_ue(sp["x"], data["y0"], sp["z"])
        fx, fy, _ = to_ue(sp["x"] - math.sin(sp["yaw"]), data["y0"], sp["z"] - math.cos(sp["yaw"]))
    else:
        x, y, z, fx, fy = centre.x, centre.y, 0.0, centre.x + 1, centre.y
    start = actors().spawn_actor_from_class(unreal.PlayerStart, unreal.Vector(x, y, z + 100))
    start.set_actor_label("SG_PlayerStart")
    start.set_actor_rotation(unreal.MathLibrary.make_rot_from_x(unreal.Vector(fx - x, fy - y, 0)), False)
    log(f"Готово: {len(new)} актьора, {len(meshes)} мрежи, {nanite} с Nanite, {len(data['parts']) if data else 0} подвижни части.")


def newest():
    """Без аргумент: най-новият .glb от „Изтеглени“."""
    home = os.path.expanduser("~")
    files = [f for d in ("Downloads", "OneDrive/Downloads", "Desktop", "OneDrive/Desktop") for f in glob.glob(os.path.join(home, d, "*.glb"))]
    return max(files, key=os.path.getmtime) if files else None


def run(glb):
    glb = os.path.abspath(glb)
    if not os.path.isfile(glb):
        unreal.log_error(f"[StroyGen] Няма такъв файл: {glb}")
        return
    data = manifest(glb)
    if not data:
        warn("Файлът е от по-стара версия на StroyGen: ще има къща, но без лампи и отваряне. Изнеси го наново.")
    name = re.sub(r"[^A-Za-z0-9_]", "_", os.path.splitext(os.path.basename(glb))[0]) or "Home"
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    levels = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    level_path = f"{ROOT}/Maps/{name}"
    if unreal.EditorAssetLibrary.does_asset_exist(level_path):
        i = 2
        while unreal.EditorAssetLibrary.does_asset_exist(f"{level_path}_{i}"):
            i += 1
        level_path = f"{level_path}_{i}"  # никога не презаписва по-ранна сцена
    levels.new_level(level_path)
    world = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).get_editor_world()
    for k, v in CVARS[PROFILE].items():
        unreal.SystemLibrary.execute_console_command(world, f"{k} {v}")
    add_lighting()
    before = {a.get_path_name() for a in actors().get_all_level_actors()}

    manager = unreal.InterchangeManager.get_interchange_manager_scripted()
    source = unreal.InterchangeManager.create_source_data(glb)
    params = unreal.ImportAssetParameters()
    params.is_automated = True

    state = {"quiet": 0, "count": -1, "waited": 0.0, "handle": None}

    def tick(dt):
        # чакаме броя на актьорите да спре да расте: така не зависим от делегати, които се сменят между версиите
        state["waited"] += dt
        n = len(actors().get_all_level_actors())
        state["quiet"] = state["quiet"] + dt if n == state["count"] and n > len(before) else 0.0
        state["count"] = n
        if state["quiet"] > 4.0 or state["waited"] > 900:
            unreal.unregister_slate_post_tick_callback(state["handle"])
            try:
                configure_actors(before, data, level_path.rsplit("/", 1)[1])
            except Exception:
                unreal.log_error("[StroyGen] Настройката спря:\n" + traceback.format_exc())
            levels.save_current_level()
            unreal.EditorAssetLibrary.save_directory(ROOT, only_if_is_dirty=True, recursive=True)
            log(f"Записано: {level_path}. Натисни Play: E врати, L лампата в стаята, T ден и нощ, F цветове.")

    state["handle"] = unreal.register_slate_post_tick_callback(tick)
    _keep_alive.extend([manager, source, params, tick, state])
    log(f"Внасям {glb} … (прозорецът може да не отговаря минута-две)")
    if not manager.import_scene(f"{ROOT}/{name}", source, params):
        unreal.log_error("[StroyGen] Interchange отказа файла. Опитай File → Import Into Level.")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a.lower().endswith((".glb", ".gltf"))]
    file = args[0] if args else newest()
    if file:
        run(file)
    else:
        unreal.log_error('[StroyGen] Няма .glb в „Изтеглени“. Подай файл: py "…/stroygen_import.py" "…/дом.glb"')
