"""Небе, слънце и лампи за четирите светлини; общо за панорамите и за изпичането."""
import math
import bpy
from lib import height

HOURS = dict(day=11.0, noon=15.5, gold=18.75, night=21.5)


def sun(hour, decl=8., lat=43.2193, lon=27.878):
    """Истинското слънце над Варна (лятно часово време): посока изток, север, нагоре."""
    st = hour - 3 + lon / 15; H, d, f = math.radians((st - 12) * 15), math.radians(decl), math.radians(lat)
    return -math.cos(d) * math.sin(H), math.sin(d) * math.cos(f) - math.cos(d) * math.sin(f) * math.cos(H), math.sin(f) * math.sin(d) + math.cos(f) * math.cos(d) * math.cos(H)


def set_light(light):
    S = bpy.context.scene; s = sun(HOURS[light]); w = bpy.data.worlds.new("w"); S.world = w; w.use_nodes = True; t = w.node_tree; bg = t.nodes["Background"]
    for o in [o for o in S.collection.objects if o.name.startswith("lamp_")]: bpy.data.objects.remove(o)
    for m in bpy.data.materials:
        if "power" in m and m.node_tree.nodes.get("E"): m.node_tree.nodes["E"].inputs["Strength"].default_value = m["power"] if light == "night" else 0
    if light != "night":
        k = t.nodes.new("ShaderNodeTexSky"); k.sky_type = "MULTIPLE_SCATTERING"; k.sun_elevation = max(math.asin(s[2]), .02); k.sun_rotation = math.atan2(s[0], s[1]); k.altitude = 60; k.sun_size = math.radians(.8); k.sun_intensity = .8; t.links.new(k.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.; return
    bg.inputs[0].default_value = (.16, .24, .5, 1); bg.inputs[1].default_value = .035; L = list(S["lamps"])
    for i in range(0, len(L), 3):
        l = bpy.data.lights.new("lamp", "SPOT"); l.energy = 260 * max(1., (L[i + 2] - float(height(L[i], L[i + 1]))) / 3.75) ** 2; l.color = (1, .82, .6); l.spot_size = 2.4; l.spot_blend = .8; l.shadow_soft_size = .12; o = bpy.data.objects.new("lamp_", l); o.location = L[i:i + 3]; S.collection.objects.link(o)
