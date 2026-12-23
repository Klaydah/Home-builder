"""v0.10: записва новите модели, коли, съдове и материали в каталога. Може да се пуска многократно."""
import json, os
from PIL import Image
R = os.path.dirname(os.path.abspath(__file__)) + "/../../"; PUB = R + "frontend/public/catalog/"
C = R + "catalog/catalog.json"; d = json.load(open(C)); dims = json.load(open(R + "tools/assets/v10_dims.json"))
for c in d["categories"]:
    if c["id"] == "tableware": c["name"] = "Съдове и храна"
    if c["id"] == "bathroom": c["name"] = "Баня и WC"
if not any(c["id"] == "household" for c in d["categories"]): d["categories"].insert(8, {"id": "household", "name": "Домакински"})
for k, i in enumerate([c["id"] for c in d["categories"]]):
    if i == "tableware": d["categories"].insert(3, d["categories"].pop(k))
cats = {c["id"] for c in d["categories"]}
# файл в Poly Haven, име, категория, поставяне, семейство, среден цвят, лампа [x, y, z от дъното в метри, сила]
P = [
 ("sofa_03", "Диван барок", "living", "floor", "sofa", "#5a4a38"), ("gothic_coffee_table", "Масичка готическа", "living", "floor", "coffee_table", "#1f1b1b"), ("industrial_coffee_table", "Масичка индустриална", "living", "floor", "coffee_table", "#5a4438"),
 ("Rockingchair_01", "Люлеещ стол", "living", "floor", "armchair", "#4a2a20"), ("gallinera_chair", "Трон резбован", "living", "floor", "armchair", "#2c2421"), ("gallinera_table", "Ракла резбована", "living", "floor", "side_table", "#2c2624"),
 ("ClassicConsole_01", "Конзола класическа", "living", "floor", "tv_unit", "#1e1c1c"), ("small_wooden_table_01", "Пейка с чекмедже", "living", "floor", "coffee_table", "#6b5840"),
 ("painted_wooden_table", "Маса селска, синя", "dining", "floor", "table", "#46586a"), ("wooden_table_02", "Маса дърво", "dining", "floor", "table", "#9a5c3c"), ("painted_wooden_chair_01", "Стол бял, дървен", "dining", "floor", "chair", "#e2e0da"),
 ("painted_wooden_stool", "Табуретка олющена", "dining", "floor", "chair", "#a8a298"), ("wooden_stool_01", "Табуретка трикрака", "dining", "floor", "chair", "#8a7a6a"), ("metal_stool_02", "Табуретка метал и дърво", "dining", "floor", "chair", "#8a7450"), ("metal_stool_01", "Бар стол висок", "dining", "floor", "chair", "#5a3a2e"), ("painted_wooden_bench", "Пейка с рафт", "dining", "floor", "chair", "#5a2e2c"),
 ("GothicBed_01", "Легло с колони", "bedroom", "floor", "bed", "#6a5a50"), ("old_bed_frame", "Легло метално, рамка", "bedroom", "floor", "bed", "#c8c2b4"),
 ("painted_wooden_cabinet", "Скрин бял, олющен", "storage", "floor", "wardrobe", "#d8d2c2"), ("painted_wooden_cabinet_02", "Бюфет син", "storage", "floor", "wardrobe", "#3e4e5e"), ("chinese_cabinet", "Шкаф китайски", "storage", "floor", "wardrobe", "#5e3426"), ("vintage_wooden_drawer_01", "Скрин с шест чекмеджета", "storage", "floor", "wardrobe", "#8a5636"), ("painted_wooden_shelves", "Рафт стенен, бордо", "storage", "wall", None, "#5a2c2c"), ("metal_tool_chest", "Сандък за инструменти", "storage", "surface", None, "#a02a28"), ("cardboard_box_01", "Кашон", "storage", "floor", None, "#b89a68"), ("vintage_suitcase", "Куфари", "storage", "floor", None, "#4a5a40"),
 ("Chandelier_01", "Полилей с абажури", "lighting", "ceiling", "pendant", "#d8c8a0", [0, .3, 0, 1.5]), ("Chandelier_03", "Полилей класически", "lighting", "ceiling", "pendant", "#8a6a40", [0, .32, 0, 1.6]), ("lantern_chandelier_01", "Фенер таванен", "lighting", "ceiling", "pendant", "#4a3020", [0, .3, 0, 1]),
 ("industrial_wall_sconce", "Аплик индустриален", "lighting", "wall", None, "#5a4a30", [0, .08, .12, .5]), ("industrial_pipe_lamp", "Лампа от тръби", "lighting", "surface", "table_lamp", "#4a4a4a", [0, .24, .07, .45]), ("vintage_oil_lamp", "Лампа газена", "lighting", "surface", "table_lamp", "#c8a890", [0, .3, 0, .4]), ("brass_candleholders", "Свещници месинг", "lighting", "surface", "table_lamp", "#a07838", [.25, .85, 0, .35]), ("street_lamp_01", "Лампа улична", "outdoor", "ground", None, "#1c1e20", [0, 3.45, 0, 2]),
 ("mantel_clock_01", "Часовник за камина", "decor", "surface", None, "#4a2e22"), ("vintage_grandfather_clock_01", "Часовник с махало", "decor", "floor", None, "#5a3020"), ("alarm_clock_01", "Будилник", "decor", "surface", None, "#7aa898"), ("marble_bust_01", "Бюст мраморен", "decor", "surface", "vase", "#d0ccc2"), ("horse_statue_01", "Кон, статуетка", "decor", "surface", "vase", "#e4e2dc"),
 ("Camera_01", "Фотоапарат", "decor", "surface", None, "#2a2826"), ("Ukulele_01", "Укулеле", "decor", "surface", None, "#8a5230"), ("rubber_duck_toy", "Гумено пате", "bathroom", "surface", None, "#f0a020"), ("football", "Футболни топки", "outdoor", "floor", None, "#9a9484"), ("fishermans_hat", "Шапка", "decor", "surface", None, "#7a7460"),
 ("wicker_basket_02", "Кошница с капак", "household", "surface", None, "#b08850"), ("fancy_picture_frame_02", "Картина град, златна рамка", "wall_decor", "wall", "painting", "#8a7040"), ("hanging_picture_frame_03", "Снимка в овална рамка", "wall_decor", "wall", "painting", "#5a3026"), ("dartboard", "Дартс", "wall_decor", "wall", None, "#3a3a30"),
 ("brass_goblets", "Бокали месинг", "tableware", "surface", None, "#a8843c"), ("brass_pan_01", "Тиган меден", "tableware", "surface", None, "#a87a48"), ("brass_pot_01", "Тенджера медна с капак", "tableware", "surface", None, "#b0683c"), ("brass_pot_02", "Касерола медна", "tableware", "surface", None, "#b0683c"), ("pot_enamel_01", "Тенджера емайл", "tableware", "surface", None, "#4a2420"), ("ceramic_pot", "Гювеч", "tableware", "surface", None, "#a08a68"), ("jug_01", "Кана на цветя", "tableware", "surface", None, "#eee8dc"), ("carved_wooden_plate", "Чиния дървена", "tableware", "surface", None, "#a08068"), ("wine_bottles_01", "Вино, четири бутилки", "tableware", "surface", None, "#20261c"),
 ("bananas", "Банани", "tableware", "surface", None, "#e0b830"), ("food_apple_01", "Ябълка", "tableware", "surface", None, "#a02424"), ("lemon", "Лимон", "tableware", "surface", None, "#d8b02c"), ("food_avocado_01", "Авокадо", "tableware", "surface", None, "#26241e"), ("croissant", "Кроасан", "tableware", "surface", None, "#b87434"), ("carrot_cake", "Кекс с моркови", "tableware", "surface", None, "#7a4a30"), ("strawberry_chocolate_cake", "Торта с ягоди", "tableware", "surface", None, "#a03028"),
 ("television_02", "Телевизор кинескоп", "tech", "surface", None, "#3a3a3a"), ("boombox", "Касетофон", "tech", "surface", None, "#3a3c40"), ("gaming_console", "Игрова конзола", "tech", "surface", None, "#26282a"), ("classic_laptop", "Лаптоп от 90-те", "tech", "surface", None, "#c8c8b8"), ("scandinavian_masonry_heater", "Печка на дърва", "appliances", "floor", None, "#6a7078"),
 ("all_purpose_cleaner", "Препарат", "household", "surface", None, "#e03a90"), ("plastic_broom", "Метла", "household", "floor", None, "#c83028"), ("dustpan", "Лопатка", "household", "floor", None, "#a8a894"), ("plunger", "Помпа за тоалетна", "household", "floor", None, "#6a3a30"), ("rubber_boots", "Гумени ботуши", "household", "floor", None, "#1e4a32"), ("metal_jug", "Гюм", "household", "floor", None, "#9aa89c"),
 ("watering_can_metal_01", "Лейка", "outdoor", "floor", None, "#8a9090"), ("garden_gnome", "Градинско джудже", "outdoor", "ground", None, "#b03a2a"), ("concrete_cat_statue", "Котка от бетон", "outdoor", "ground", None, "#a09a88"), ("garden_sprinkler_01", "Пръскачка", "outdoor", "ground", None, "#c89a28"), ("plastic_monobloc_chair_01", "Стол пластмасов", "outdoor", "ground", "outdoor_set", "#e8e8e6"), ("large_iron_gate", "Порта от ковано желязо", "outdoor", "ground", None, "#1c1e22"), ("planter_box_03", "Повдигната леха", "garden_plants", "ground", None, "#5e4c3a"), ("planter_pot_clay", "Саксия глинена", "garden_plants", "floor", None, "#a0583c"),
]
c = lambda *a: [{"id": i, "name": n, "colors": {"body": h, **(x[0] if x else {})}} for i, n, h, *x in a]
WARE = c(("white", "Бяло", "#f4f2ec"), ("cream", "Крем", "#e6d9c0"), ("sage", "Градински чай", "#9aa88e"), ("blue", "Синьо", "#3f5d7d"), ("rust", "Теракота", "#b4643f"), ("black", "Черно", "#26272a"))
FRONT = c(("white", "Бяло", "#f1efea"), ("sage", "Градински чай", "#93a08a"), ("graphite", "Графит", "#44484d"), ("navy", "Тъмносиньо", "#2c3e55"), ("sand", "Пясък", "#cdbca2"))
CAR = c(("silver", "Сребрист", "#a9adb1"), ("white", "Бял", "#eceae5"), ("black", "Черен", "#0c0d0f"), ("graphite", "Графит", "#3b3f44"), ("red", "Червен", "#8e0d12"), ("blue", "Син", "#14376e"), ("green", "Зелен", "#1d3b2c"), ("sand", "Пясък", "#a5926f"))
ONE = [{"id": "default", "name": "Оригинал", "colors": {}}]
O = [  # id, име, категория, поставяне, семейство, размер, варианти, източник, още
 ("car_coupe", "Купе, 4.87 m", "vehicle", "ground", "car", [209, 487, 138], CAR, "pbrt-v4-scenes", {}), ("car_sport", "Спортна кола, 4.55 m", "vehicle", "ground", "car", [226, 455, 109], CAR[4:] + CAR[:4], "pbrt-v4-scenes", {}), ("car_concept", "Електрически седан, 4.36 m", "vehicle", "ground", "car", [254, 436, 115], [CAR[5], *CAR[:5], *CAR[6:]], "khronos", {}),
 ("own_bicycle", "Градско колело", "vehicle", "ground", "bike", [63, 175, 102], c(("sage", "Мента", "#7fa090"), ("black", "Черно", "#1c1d20"), ("red", "Червено", "#a3271f"), ("cream", "Крем", "#e4d8bf"), ("blue", "Синьо", "#27507f")), "stroygen", {}),
 ("own_place_setting", "Сервиз за един", "tableware", "surface", "setting", [38, 38, 22], WARE, "stroygen", {}), ("own_dinner_for_four", "Сервирана вечеря за четирима", "tableware", "surface", "setting", [99, 99, 21], WARE, "stroygen", {}), ("own_plate_stack", "Чинии и купи", "tableware", "surface", None, [45, 27, 11], WARE, "stroygen", {}), ("own_mugs", "Чаши за кафе", "tableware", "surface", None, [25, 23, 10], WARE, "stroygen", {}),
 ("own_glasses", "Чаши за вино и вода", "tableware", "surface", None, [28, 19, 22], ONE, "stroygen", {}), ("own_carafe", "Гарафа и чаши", "tableware", "surface", None, [20, 17, 25], ONE, "stroygen", {}), ("own_pots_set", "Тенджера, тиган и касерола", "tableware", "surface", None, [77, 47, 20], ONE, "stroygen", {}), ("own_pan", "Тиган", "tableware", "surface", None, [27, 47, 8], ONE, "stroygen", {}), ("own_dish_rack", "Сушилник за чинии", "tableware", "surface", None, [46, 35, 26], WARE, "stroygen", {}),
 ("own_knife_block", "Ножове в поставка", "kitchen", "surface", None, [10, 24, 32], ONE, "stroygen", {}), ("own_toaster", "Тостер", "kitchen", "surface", None, [31, 17, 20], WARE, "stroygen", {}), ("own_espresso", "Кафемашина", "kitchen", "surface", None, [26, 37, 39], WARE, "stroygen", {}), ("own_kettle_modern", "Електрическа кана", "kitchen", "surface", None, [18, 27, 26], WARE, "stroygen", {}),
 ("own_bathtub", "Вана свободностояща", "bathroom", "floor", "shower", [88, 170, 87], ONE, "stroygen", {}), ("own_toilet", "Тоалетна моноблок", "bathroom", "floor", "toilet", [39, 65, 81], ONE, "stroygen", {}), ("own_basin_vanity", "Шкаф с мивка купа, 80", "bathroom", "floor", "sink", [80, 48, 112], [dict(v, colors={**v["colors"], "accent": a}) for v, a in zip(FRONT, ("#33363a", "#33363a", "#d9d6ce", "#d9d6ce", "#33363a"))], "stroygen", {}),
 ("own_soap_set", "Сапун и четки", "bathroom", "surface", None, [17, 9, 19], WARE, "stroygen", {}), ("own_towels", "Кърпи", "bathroom", "surface", None, [34, 24, 17], WARE, "stroygen", {}), ("own_toilet_paper", "Стойка с хартия", "bathroom", "wall", None, [18, 13, 15], ONE, "stroygen", {}),
 ("own_trash_bin", "Кош с педал", "household", "floor", None, [28, 32, 67], WARE, "stroygen", {}), ("own_laundry_basket", "Кош за пране", "household", "floor", None, [49, 32, 59], WARE, "stroygen", {}), ("own_iron_board", "Дъска за гладене и ютия", "household", "floor", None, [38, 125, 103], WARE[2:] + WARE[:2], "stroygen", {}), ("own_slippers", "Чехли", "household", "floor", "shoes", [22, 27, 8], WARE[1:] + WARE[:1], "stroygen", {}),
 ("sneakers", "Маратонки", "household", "floor", "shoes", [30, 25, 15], ONE, "khronos", {}), ("sunglasses", "Слънчеви очила", "decor", "surface", None, [15, 16, 6], ONE, "khronos", {}), ("vase_flowers", "Чаши с цветя", "decor", "surface", "vase", [22, 14, 20], ONE, "khronos", {}), ("lamp_table_glass", "Лампа със стъклена основа", "lighting", "surface", "table_lamp", [30, 30, 48], ONE, "khronos", {"light": [0, .34, 0, .5]}),
]
def put(it): d["items"] = [x for x in d["items"] if x["id"] != it["id"]] + [it]
def item(i, n, cat, pl, fam, size, var, src, tint=None, light=None, **k):
    assert cat in cats and os.path.exists(f"{PUB}models/{i}.glb"), (i, cat)
    put({"id": i, "name": n, "category": cat, "placement": pl, "size": size, "model": {"type": "gltf", "url": f"/catalog/models/{i}.glb", "fit": "native"}, "variants": var, "realistic": True, "source": src, **({"family": fam} if fam else {}), **({"tint": tint} if tint else {}), **({"light": light, "action": "switch"} if light else {}), **k})
for f, n, cat, pl, fam, tint, *l in P: item("ph_" + f.lower(), n, cat, pl, fam, dims[f], ONE, "polyhaven", tint, l[0] if l else None)
for i, n, cat, pl, fam, size, var, src, more in O: item(i, n, cat, pl, fam, size, var, src, **more)
KF = [{"id": v["id"], "name": v["name"], "colors": {"body": v["colors"]["body"], "top": "#d8d4cb"}} for v in FRONT]; top = [{"slot": "top", "name": "Плот", "kind": "counter", "default": "marble_carrara"}]
put({"id": "kitchen_sink", "name": "Шкаф с мивка", "category": "kitchen", "placement": "floor", "size": [80, 60, 90], "resizable": True, "model": {"type": "procedural", "builder": "kitchen_sink"}, "variants": KF, "material_slots": top, "family": "counter", "action": "open"})
put({"id": "kitchen_island", "name": "Кухненски остров", "category": "kitchen", "placement": "floor", "size": [180, 90, 92], "resizable": True, "model": {"type": "procedural", "builder": "kitchen_island"}, "variants": KF, "material_slots": top, "family": "counter", "action": "open"})
LIGHT = {"ph_modern_ceiling_lamp_01": [0, .22, 0, 1.1], "ph_hanging_industrial_lamp": [0, .12, 0, 1.1], "ph_ceiling_fan": [0, .08, 0, 1], "ph_desk_lamp_arm_01": [0, .5, .2, .45], "ph_industrial_wall_lamp": [0, .1, .05, .5], "floor_lamp": [0, 1.4, 0, .8], "pendant_lamp": [0, .03, 0, 1]}
for i in d["items"]:
    if i["id"] in LIGHT: i["light"] = LIGHT[i["id"]]; i["action"] = "switch"
    if i["id"] in ("ph_desk_lamp_arm_01",): i["family"] = "table_lamp"
    if i["id"] == "kitchen_counter": have = {v["id"] for v in i["variants"]}; i["variants"] += [v for v in KF if v["id"] not in have]; KV = i["variants"]
    if i["id"] == "covered_car_real": i["placement"] = "ground"
for i in d["items"]:
    if i["id"] in ("kitchen_sink", "kitchen_island"): i["variants"] = KV
# бар височина в оригинала: свалени до обикновена маса; top = височина на плота (tools/assets/tops.py)
FIX = {"ph_round_wooden_table_01": {"size": [140, 140, 76], "fit": "stretch"}, "ph_painted_wooden_table": {"size": [200, 95, 77], "fit": "stretch"}, "ph_dining_table": {"top": 81}, "ph_gothic_coffee_table": {"top": 53}}
for i in d["items"]:
    f = FIX.get(i["id"], {})
    if "size" in f: i["size"] = f["size"]; i["model"]["fit"] = f["fit"]; i.pop("top", None)
    if "top" in f: i["top"] = f["top"]
order = {c["id"]: k for k, c in enumerate(d["categories"])}
d["items"].sort(key=lambda x: (order[x["category"]], 0 if x.get("source") == "stroygen" or x["model"].get("builder", "").startswith("kitchen") else 1 if x.get("realistic") else 2))
json.dump(d, open(C, "w"), ensure_ascii=False, indent=2)

# ---------- подове, стени, фасади ----------
MC = R + "catalog/materials.json"; m = json.load(open(MC)); t = json.load(open(R + "tools/assets/v10_textures.json"))
if not any(k["id"] == "face" for k in m["kinds"]): m["kinds"].append({"id": "face", "name": "Облицовка и фасада"})
F, W, X, B = "floor", "wet", "outdoor", "face"
N = [("marble_cream", "Мрамор крем", [F, W, B], .12), ("terrazzo", "Терацо", [F, W, "counter"], .2), ("concrete_floor", "Бетон лят", [F, X], .55), ("tiles_grey_xl", "Плочки сиви, големи", [F, W, X], .3), ("parquet_block", "Паркет правоъгълен", [F], .45), ("parquet_diagonal", "Паркет диагонален", [F], .4), ("mosaic_marble", "Мозайка мрамор", [F, W], .2), ("tiles_blue", "Плочки сини, шарени", [F, W], .3), ("cobble", "Калдъръм", [X], .85),
     ("brick_red", "Тухла червена", [B], .9), ("brick_white", "Тухла бяла", [B], .85), ("stone_wall", "Каменна облицовка", [B], .85), ("sandstone", "Пясъчник", [B], .85), ("wood_panel", "Ламперия дърво", [B], .6), ("wood_panel_dark", "Ламперия тъмна", [B], .5), ("cedar", "Кедър", [B], .7), ("planks_white", "Дъски бели", [B], .6), ("concrete_wall", "Бетон видим", [B], .75), ("tiles_square", "Плочки квадратни", [W], .15)]
for i, n, kinds, rough in N:
    p = f"{PUB}textures/{i}/"; im = Image.open(p + "color.webp").convert("RGB").resize((1, 1), Image.BOX).getpixel((0, 0)); tx, ty, mean = t[i]
    q = {"id": i, "name": n, "kinds": kinds, "pattern": "plaster", "tile_m": tx, "roughness": rough if rough < .25 else round(min(1.6, rough / mean), 2), "params": {}, "avg": "#%02x%02x%02x" % im, "maps": {"color": f"/catalog/textures/{i}/color.webp", "normal": f"/catalog/textures/{i}/normal.webp", "roughness": f"/catalog/textures/{i}/rough.webp"}}
    m["materials"] = [x for x in m["materials"] if x["id"] != i] + [q]
json.dump(m, open(MC, "w"), ensure_ascii=False, indent=2)
used = {i["model"].get("url") for i in d["items"]} | {v.get("model_url") for i in d["items"] for v in i["variants"]}
print(len(d["items"]), "предмета,", len(m["materials"]), "материала; неизползвани:", [f for f in os.listdir(PUB + "models") if f"/catalog/models/{f}" not in used])
