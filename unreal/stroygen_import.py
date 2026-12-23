"""
StroyGen → Unreal Engine 5: внася изнесения .glb и подготвя сцената за разходка и снимки.

Как се пуска (виж README.md в тази папка):
    в Output Log, режим Cmd:   py "C:/.../Home-builder/unreal/stroygen_import.py" "C:/.../дом.glb"

Прави следното:
  1. нов level /Game/StroyGen/Maps/<име>
  2. внася .glb като сцена през Interchange (асинхронно, затова настройката продължава след края му)
  3. слънце, небе, мъгла, SkyLight в реално време и Lumen, настроени за карта с 6 GB
  4. земя под къщата, PlayerStart до входната врата
  5. Nanite на непрозрачните мрежи, колизии и етикет StroyGen.Openable на вратите и чекмеджетата

Скриптът не е пробван на жива инсталация на Unreal от автора си: при грешка прати текста от Output Log.
"""
import os
import re
import sys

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

    spawn(unreal.SkyAtmosphere, "SG_Atmosphere")

    sky = spawn(unreal.SkyLight, "SG_SkyLight", z=500)
    comp = sky.get_component_by_class(unreal.SkyLightComponent)
    comp.set_mobility(unreal.ComponentMobility.MOVABLE)
    set_props(comp, real_time_capture=True, intensity=1.0)

    fog = spawn(unreal.ExponentialHeightFog, "SG_Fog")
    set_props(fog.get_component_by_class(unreal.ExponentialHeightFogComponent), fog_density=0.006, volumetric_fog=False)

    ppv = spawn(unreal.PostProcessVolume, "SG_PostProcess")
    set_props(ppv, unbound=True)
    s = ppv.get_editor_property("settings")
    set_props(
        s,
        override_auto_exposure_min_brightness=True, auto_exposure_min_brightness=0.4,
        override_auto_exposure_max_brightness=True, auto_exposure_max_brightness=4.0,
        override_auto_exposure_bias=True, auto_exposure_bias=0.6,
        override_bloom_intensity=True, bloom_intensity=0.3,
        override_vignette_intensity=True, vignette_intensity=0.2,
    )
    ppv.set_editor_property("settings", s)


def add_ground(origin, extent, z=-2.0):
    mesh = unreal.load_asset("/Engine/BasicShapes/Plane")
    g = actors().spawn_actor_from_object(mesh, unreal.Vector(origin.x, origin.y, z))
    g.set_actor_label("SG_Ground")
    g.set_folder_path("StroyGen")
    size = max(extent.x, extent.y) * 2 / 100.0 + 200
    g.set_actor_scale3d(unreal.Vector(size, size, 1))


def kind_of(actor):
    """Името идва от износа: item:fridge:k5, opening:door:o14, hinge. Unreal сменя непозволените знаци с _."""
    chain = []
    a = actor
    while a is not None:
        chain.append(a.get_actor_label())
        a = a.get_attach_parent_actor()
    text = " < ".join(chain)
    if re.search(r"(^|[ <_:])(hinge|slide)", text):
        return "openable", text
    if re.search(r"opening[_:](entrance)", text):
        return "entrance", text
    return "static", text


def configure_actors(before):
    new = [a for a in actors().get_all_level_actors() if a.get_path_name() not in before]
    if not new:
        warn("Импортът не създаде актьори. Провери дали .glb е изнесен от изгледа „Отвън“ или „Разходка“.")
        return
    meshes, openable, entrance = set(), 0, None
    lo, hi = unreal.Vector(1e9, 1e9, 1e9), unreal.Vector(-1e9, -1e9, -1e9)
    for a in new:
        kind, chain = kind_of(a)
        origin, ext = a.get_actor_bounds(False)
        if ext.length() > 0:
            lo = unreal.Vector(min(lo.x, origin.x - ext.x), min(lo.y, origin.y - ext.y), min(lo.z, origin.z - ext.z))
            hi = unreal.Vector(max(hi.x, origin.x + ext.x), max(hi.y, origin.y + ext.y), max(hi.z, origin.z + ext.z))
        if entrance is None and "opening" in chain and "entrance" in chain and ext.length() > 0:
            entrance = origin
        for c in a.get_components_by_class(unreal.StaticMeshComponent):
            if kind == "openable":
                c.set_mobility(unreal.ComponentMobility.MOVABLE)
            m = c.get_editor_property("static_mesh")
            if m:
                meshes.add(m)
        if kind == "openable":
            tags = list(a.get_editor_property("tags"))
            tags.append(unreal.Name("StroyGen.Openable"))
            a.set_editor_property("tags", tags)
            openable += 1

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
    p = entrance or centre
    # на метър и половина навътре от входа, към средата на дома
    d = unreal.Vector(centre.x - p.x, centre.y - p.y, 0)
    n = max(d.length(), 1.0)
    d = unreal.Vector(d.x / n, d.y / n, 0)
    start = actors().spawn_actor_from_class(unreal.PlayerStart, unreal.Vector(p.x + d.x * 150, p.y + d.y * 150, 110))
    start.set_actor_label("SG_PlayerStart")
    start.set_actor_rotation(unreal.MathLibrary.make_rot_from_x(d), False)
    log(f"Готово: {len(new)} актьора, {len(meshes)} мрежи, {nanite} с Nanite, {openable} подвижни части.")


def run(glb):
    glb = os.path.abspath(glb)
    if not os.path.isfile(glb):
        unreal.log_error(f"[StroyGen] Няма такъв файл: {glb}")
        return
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
            configure_actors(before)
            levels.save_current_level()
            unreal.EditorAssetLibrary.save_directory(ROOT, only_if_is_dirty=True, recursive=True)
            log(f"Записано: {level_path}. Натисни Play за разходка.")

    state["handle"] = unreal.register_slate_post_tick_callback(tick)
    _keep_alive.extend([manager, source, params, tick, state])
    log(f"Внасям {glb} … (прозорецът може да не отговаря минута-две)")
    if not manager.import_scene(f"{ROOT}/{name}", source, params):
        unreal.log_error("[StroyGen] Interchange отказа файла. Опитай File → Import Into Level.")


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a.lower().endswith((".glb", ".gltf"))]
    if args:
        run(args[0])
    else:
        unreal.log_error('[StroyGen] Подай файл: py "…/stroygen_import.py" "…/дом.glb"')
