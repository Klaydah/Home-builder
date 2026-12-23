"""
StroyGen в Unreal: оживява дома, докато върви Play. Без C++ и без Blueprint.

Файлът се слага сам в <проекта>/Content/Python от stroygen_import.py и се пуска с редактора (init_unreal.py).
Работи в редактора (Play), не в готова .exe игра.

    E  отваря и затваря врата, чекмедже, уред; включва и гаси лампа
    L  таванната лампа в стаята, където си          K  всички лампи
    T  ден, залез, нощ
    F  сменя боята на стената или цвета на мебелта пред теб
"""
import json
import math
import os
import re

import unreal

REACH = 350.0          # cm
SKY = [                # име, наклон на слънцето, сила (lux), температура, сила на небето
    ("DAY", -42.0, 8.0, 5600.0, 1.0),
    ("SUNSET", -5.0, 3.0, 3200.0, 0.7),
    ("NIGHT", 25.0, 0.0, 5600.0, 0.35),
]
PARAMS = ["BaseColorFactor", "BaseColor", "Base Color", "BaseColorTint"]


def data_file(level_name):
    return os.path.join(unreal.Paths.convert_relative_path_to_full(unreal.Paths.project_dir()), "StroyGen", level_name + ".json")


def linear(hex_):
    c = [int(hex_[i:i + 2], 16) / 255.0 for i in (1, 3, 5)]
    c = [v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c]
    return unreal.LinearColor(c[0], c[1], c[2], 1.0)


def key(name):
    k = unreal.Key()
    k.set_editor_property("key_name", name)
    return k


class Home:
    """Един пуснат Play."""

    def __init__(self, world, data):
        self.world, self.data = world, data
        self.keys = {n: key(n) for n in ("E", "L", "K", "T", "F")}
        self.down = {n: False for n in self.keys}
        self.centre = {}
        self.parts, self.tag_of, self.lamps, self.sun, self.sky = {}, {}, {}, None, None
        self.open, self.value, self.paint, self.hour = {}, {}, {}, 0
        for a in unreal.GameplayStatics.get_all_actors_of_class(world, unreal.Actor):
            for t in a.get_editor_property("tags"):
                t = str(t)
                if not t.startswith("SG|"):
                    continue
                _, kind, name = t.split("|", 2)
                if kind == "part" and name in data["parts"]:
                    root = a.get_editor_property("root_component")
                    self.parts[name] = (a, root.get_editor_property("relative_rotation"), root.get_editor_property("relative_location"))
                    boxes = [b.get_actor_bounds(False)[0] for b in a.get_attached_actors(True, True) if b.get_component_by_class(unreal.StaticMeshComponent)]
                    self.centre[name] = unreal.Vector(*(sum(getattr(b, c) for b in boxes) / len(boxes) for c in "xyz")) if boxes else a.get_actor_location()
                elif kind == "node":
                    self.tag_of[a.get_path_name()] = name
                elif kind == "lamp":
                    self.lamps[name] = a.get_component_by_class(unreal.PointLightComponent)
                elif kind == "sun":
                    self.sun = a
                elif kind == "sky":
                    self.sky = a
        self.pc = unreal.GameplayStatics.get_player_controller(world, 0)
        self.pawn = unreal.GameplayStatics.get_player_pawn(world, 0)
        self.slim()
        unreal.log(f"[StroyGen] Play: {len(self.parts)} подвижни части, {len(self.lamps)} лампи")

    def slim(self):
        """Героят на шаблона е широк 84-110 cm и не минава през врата от 80."""
        if not self.pawn:
            return
        cap = self.pawn.get_component_by_class(unreal.CapsuleComponent)
        if cap:
            cap.set_capsule_size(20.0, 88.0)
        move = self.pawn.get_component_by_class(unreal.CharacterMovementComponent)
        if move:
            move.set_editor_property("max_walk_speed", 280.0)

    # ---------- какво гледа героят ----------
    def view(self):
        cam = self.pc.get_editor_property("player_camera_manager")
        return cam.get_camera_location(), unreal.MathLibrary.get_forward_vector(cam.get_camera_rotation())

    def chain(self, actor):
        """Етикетите от удареното нагоре: част → мебел."""
        out = []
        while actor:
            n = self.tag_of.get(actor.get_path_name())
            if n:
                out.append(n)
            actor = actor.get_attach_parent_actor()
        return out

    def look(self):
        p, d = self.view()
        end = unreal.Vector(p.x + d.x * REACH, p.y + d.y * REACH, p.z + d.z * REACH)
        hit = unreal.SystemLibrary.line_trace_single(self.world, p, end, unreal.TraceTypeQuery.TRACE_TYPE_QUERY1, True, [self.pawn] if self.pawn else [], unreal.DrawDebugTrace.NONE, True)
        actor = comp = None
        if hit:
            for v in hit.to_tuple():
                if actor is None and isinstance(v, unreal.Actor):
                    actor = v
                if comp is None and isinstance(v, unreal.PrimitiveComponent):
                    comp = v
        names = self.chain(actor)
        group = next((self.data["targets"][n]["id"] for n in names if n in self.data["targets"]), None)
        if group and (self.movable(group) or group in self.lamps):
            return group, names, actor, comp
        # тънка дръжка или стъкло: най-близката подвижна част почти в средата на погледа
        best, near = None, 0.965
        for n, q in self.centre.items():
            v = (q.x - p.x, q.y - p.y, q.z - p.z)
            r = math.sqrt(sum(c * c for c in v)) or 1.0
            c = (v[0] * d.x + v[1] * d.y + v[2] * d.z) / r
            if r < 260 and c > near:
                best, near = self.data["parts"][n]["group"], c
        return best, names, actor, comp

    def movable(self, group):
        return any(p["group"] == group for n, p in self.data["parts"].items() if n in self.parts)

    # ---------- действия ----------
    def toggle_light(self, name, on=None):
        c = self.lamps.get(name)
        if c:
            c.set_visibility((not c.is_visible()) if on is None else on, False)

    def use(self, group):
        if group in self.lamps:
            self.toggle_light(group)
        if self.movable(group):
            self.open[group] = not self.open.get(group, False)

    def room_lamp(self):
        p, _ = self.view()
        names = [n for n in self.lamps if n.startswith("room:")]
        if names:
            self.toggle_light(min(names, key=lambda n: (self.lamps[n].get_world_location() - p).length()))

    def all_lamps(self):
        on = not any(c.is_visible() for c in self.lamps.values())
        for n in self.lamps:
            self.toggle_light(n, on)

    def next_sky(self):
        self.hour = (self.hour + 1) % len(SKY)
        name, pitch, lux, temp, sky = SKY[self.hour]
        if self.sun:
            r = self.sun.get_actor_rotation()
            self.sun.set_actor_rotation(unreal.Rotator(roll=0.0, pitch=pitch, yaw=r.yaw), True)
            c = self.sun.get_component_by_class(unreal.DirectionalLightComponent)
            c.set_intensity(lux)
            c.set_temperature(temp)
        if self.sky:
            self.sky.get_component_by_class(unreal.SkyLightComponent).set_intensity(sky)
        return name

    def tint(self, comp, index, hex_):
        m = comp.get_material(index)
        if not isinstance(m, unreal.MaterialInstanceDynamic):
            m = comp.create_dynamic_material_instance(index, m)
        for p in PARAMS:
            m.set_vector_parameter_value(p, linear(hex_))

    def recolor(self, names):
        wall = next((n for n in names if n in self.data["walls"]), None)
        if wall:
            spot = self.data["walls"][wall]
            if not spot[1]:
                return
            i = self.paint[spot[0] + spot[1]] = (self.paint.get(spot[0] + spot[1], 0) + 1) % len(self.data["paints"])
            same = {n for n, v in self.data["walls"].items() if v == spot}
            for a in unreal.GameplayStatics.get_all_actors_with_tag(self.world, "SG.Wall"):
                if self.tag_of.get(a.get_path_name()) in same:
                    for c in a.get_components_by_class(unreal.StaticMeshComponent):
                        if self.slot(c, 0) == "paint":
                            self.tint(c, 0, self.data["paints"][i])
            return
        name = next((n for n in names if self.data["targets"].get(n, {}).get("colors")), None)
        if not name:
            return
        colors = self.data["targets"][name]["colors"]
        i = self.paint[name] = (self.paint.get(name, 0) + 1) % len(colors)
        root = next((a for a in unreal.GameplayStatics.get_all_actors_with_tag(self.world, "SG|node|" + name)), None)
        for a in ([root] + list(root.get_attached_actors(True, True))) if root else []:
            for c in a.get_components_by_class(unreal.StaticMeshComponent):
                for k in range(c.get_num_materials()):
                    slot = self.slot(c, k)
                    if slot in colors[i]:
                        self.tint(c, k, colors[i][slot])

    def slot(self, comp, k):
        """body_12 → body; помни се, защото след първата смяна материалът вече е с друго име."""
        at = f"{comp.get_path_name()}:{k}"
        cache = self.__dict__.setdefault("slots", {})
        if at not in cache:
            m = comp.get_material(k)
            cache[at] = re.sub(r"_\d+.*$", "", re.sub(r"^(MI?_)", "", m.get_name())) if m else ""
        return cache[at]

    # ---------- всеки кадър ----------
    def pressed(self, n):
        now = self.pc.is_input_key_down(self.keys[n])
        hit, self.down[n] = now and not self.down[n], now
        return hit

    def say(self, text, where="SGhint", seconds=0.12):
        unreal.SystemLibrary.print_string(self.world, text, True, False, unreal.LinearColor(1.0, 0.8, 0.2, 1.0), seconds, where)

    def tick(self, dt):
        group, names, actor, comp = self.look()
        hits = {n: self.pressed(n) for n in self.keys}
        if hits["E"] and group:
            self.use(group)
        if hits["L"]:
            self.room_lamp()
        if hits["K"]:
            self.all_lamps()
        if hits["T"]:
            self.say(self.next_sky(), "SGsky", 1.5)
        if hits["F"]:
            self.recolor(names)
        if group:
            lamp = self.lamps.get(group)
            self.say("[E] " + (("Light off" if lamp.is_visible() else "Light on") if lamp and not self.movable(group) else "Close" if self.open.get(group) else "Open"))
        else:
            self.say("[L] room light   [K] all lights   [T] day / night   [F] colour")
        self.animate(dt)

    def animate(self, dt):
        k = 1.0 - math.exp(-6.0 * min(dt, 0.1))
        for n, (a, rot, loc) in self.parts.items():
            p = self.data["parts"][n]
            to, now = 1.0 if self.open.get(p["group"]) else 0.0, self.value.get(n, 0.0)
            if abs(to - now) < 0.0005:
                continue
            now = to if abs(to - now) < 0.004 else now + (to - now) * k
            self.value[n] = now
            if p["motion"] == "slide":
                x, y, z = p["by"]  # glTF: y нагоре, метри → Unreal: z нагоре, cm
                a.set_actor_relative_location(unreal.Vector(loc.x + x * 100 * now, loc.y + z * 100 * now, loc.z + y * 100 * now), False, True)
            else:
                deg = math.degrees(p["angle"]) * now
                d = unreal.Rotator(roll=deg, pitch=0.0, yaw=0.0) if p.get("axis") == "x" else unreal.Rotator(roll=0.0, pitch=0.0, yaw=-deg)
                a.set_actor_relative_rotation(unreal.MathLibrary.compose_rotators(d, rot), False, True)


class Watcher:
    """Чака Play и го закача към дома, ако нивото е от StroyGen."""

    def __init__(self):
        self.home, self.seen, self.broken = None, None, False
        self.handle = unreal.register_slate_post_tick_callback(self.tick)

    def tick(self, dt):
        try:
            sub = unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem)
            world = sub.get_game_world() if sub else None
            if not world:
                self.home = self.seen = None
                self.broken = False
                return
            if self.broken:
                return
            if self.seen != world.get_path_name():
                if not unreal.GameplayStatics.get_player_controller(world, 0):
                    return
                self.seen = world.get_path_name()
                f = data_file(re.sub(r"^UEDPIE_\d+_", "", world.get_name()))
                self.home = Home(world, json.load(open(f, encoding="utf-8"))) if os.path.isfile(f) else None
            if self.home:
                self.home.tick(dt)
        except Exception as exc:  # една грешка се показва веднъж, не 60 пъти в секунда
            self.broken = True
            unreal.log_error(f"[StroyGen] Play спря: {type(exc).__name__}: {exc}")

    def stop(self):
        unreal.unregister_slate_post_tick_callback(self.handle)


def start():
    old = getattr(unreal, "_stroygen_watcher", None)
    if old:
        old.stop()
    unreal._stroygen_watcher = Watcher()
    unreal.log("[StroyGen] Готов: натисни Play. E врати и лампи, L/K светлини, T ден и нощ, F цветове.")


if not getattr(unreal, "_stroygen_test", False):
    start()
