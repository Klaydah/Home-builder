"""Записва моделите от Poly Haven и нашите от Blender в каталога. Размери (cm) = истинските от файла."""
import json, os
R = os.path.dirname(os.path.abspath(__file__)) + "/../../"
C = R + "catalog/catalog.json"; d = json.load(open(C)); dims = json.load(open(R + "tools/assets/polyhaven_dims.json"))
cats = {c["id"] for c in d["categories"]}
P = [  # файл, име, категория, поставяне, семейство, среден цвят
 ("mid_century_lounge_chair","Кресло лаундж, кожа","living","floor","armchair","#5a4034"),("modern_arm_chair_01","Кресло дърво и кожа","living","floor","armchair","#3a3531"),("ArmChair_01","Кресло класическо","living","floor","armchair","#8b8a88"),("GreenChair_01","Кресло зелено, класика","living","floor","armchair","#3b4a40"),("Ottoman_01","Табуретка кожена","living","floor","armchair","#35302e"),
 ("Sofa_01","Диван класически","living","floor","sofa","#9b8f80"),("sofa_02","Диван Честърфийлд","living","floor","sofa","#26272a"),
 ("modern_wooden_cabinet","ТВ шкаф ламели","living","floor","tv_unit","#6e5230"),("modern_coffee_table_01","Масичка дърво и плат","living","floor","coffee_table","#8a7458"),("coffee_table_round_01","Масичка кръгла, мрамор","living","floor","coffee_table","#c9ccd4"),
 ("side_table_01","Помощна масичка","living","floor","side_table","#8d5f38"),("side_table_tall_01","Стойка за цвете","living","floor","side_table","#3a2622"),
 ("dining_chair_02","Стол капитониран","dining","floor","chair","#3a302b"),("dining_table","Маса с покривка","dining","floor","table","#8a7355"),("round_wooden_table_01","Маса кръгла Ø140","dining","floor","table","#3d2723"),("round_wooden_table_02","Маса бистро Ø80","dining","floor","table","#38302c"),("bar_chair_round_01","Бар стол","dining","floor","chair","#4b2d22"),
 ("ClassicNightstand_01","Нощно шкафче класика","bedroom","floor","nightstand","#33291f"),("painted_wooden_nightstand","Нощно шкафче синьо","bedroom","floor","nightstand","#4c5862"),
 ("steel_frame_shelves_01","Етажерка метал и дърво","storage","floor","wardrobe","#94673f"),("steel_frame_shelves_03","Етажерка широка","storage","floor","wardrobe","#5b4131"),("wooden_bookshelf_worn","Библиотека дървена","storage","floor","wardrobe","#7d6b60"),("drawer_cabinet","Секция с чекмеджета","storage","floor","wardrobe","#9c7548"),("vintage_cabinet_01","Бюфет стар","storage","floor","wardrobe","#4a2f27"),
 ("metal_office_desk","Бюро метално","bedroom","floor","desk","#5a5c62"),
 ("potted_plant_01","Фикус в саксия","decor","floor","plant","#4c6a38"),("potted_plant_02","Монстера в саксия","decor","floor","plant","#4c6a38"),("potted_plant_04","Сукулент","decor","surface","vase","#e0ddd6"),
 ("throw_pillows_01","Декоративни възглавници","decor","surface",None,"#b06a2c"),("book_encyclopedia_set_01","Енциклопедии","decor","surface",None,"#7a5a30"),("chess_set","Шах","decor","surface",None,"#4a4a4a"),
 ("ceramic_vase_01","Ваза бутилка","decor","surface","vase","#dedad2"),("ceramic_vase_02","Ваза амфора","decor","surface","vase","#d8d4c8"),("ceramic_vase_03","Ваза квадратна","decor","surface","vase","#e4d8d0"),("brass_vase_01","Ваза месинг","decor","surface","vase","#a98a3c"),
 ("fancy_picture_frame_01","Картина пейзаж в рамка","wall_decor","wall","painting","#8a7450"),("ornate_mirror_01","Огледало със златна рамка","wall_decor","wall","painting","#a08a50"),("wall_clock","Стенен часовник","wall_decor","wall",None,"#d0dce4"),
 ("modern_ceiling_lamp_01","Лампа глобус","lighting","ceiling","pendant","#e8e4dc"),("hanging_industrial_lamp","Лампа индустриална","lighting","ceiling","pendant","#7a8464"),("ceiling_fan","Вентилатор таванен","lighting","ceiling","pendant","#2c2c2e"),("desk_lamp_arm_01","Лампа за бюро","lighting","surface",None,"#d0502c"),("industrial_wall_lamp","Аплик индустриален","lighting","wall",None,"#3c3430"),
 ("electric_stove","Печка ретро (не се отваря)","appliances","floor","stove","#e0ddd6"),("vintage_electric_kettle","Кана","kitchen","surface",None,"#b09c88"),("tea_set_01","Сервиз за чай","kitchen","surface",None,"#e4dccc"),("wooden_bowl_01","Дървена купа","kitchen","surface",None,"#7a4c34"),("food_pears_asian_01","Круши","kitchen","surface",None,"#a8a040"),("wicker_basket_01","Плетена кошница","decor","surface",None,"#54442f"),
 ("outdoor_table_chair_set_01","Маса и столове за двора","outdoor","ground","outdoor_set","#a06a40"),("wooden_picnic_table","Маса за пикник","outdoor","ground","outdoor_set","#6a5544"),("wooden_lantern_01","Фенер","outdoor","ground",None,"#6a5038"),("stone_fire_pit","Огнище","outdoor","ground",None,"#404246"),("garden_hose_wall_mounted_01","Маркуч на стена","outdoor","wall",None,"#1f5a48"),
]
FAB = [("sand","Пясък","#cfc3b2"),("grey","Сив","#9a9a98"),("graphite","Графит","#56585c"),("sage","Градински чай","#8f9a85"),("blue","Прашно синьо","#7a8ca0"),("terracotta","Теракота","#b9785a")]
v = lambda **k: [{"id": i, "name": n, "colors": {"body": c, **k}} for i, n, c in FAB]
OWN = [
 ("own_sofa_3","Диван мек, тройка","living","floor","sofa",[230,95,91],v(pillow="#efe6d8")),("own_sofa_2","Диван мек, двойка","living","floor","sofa",[170,95,91],v(pillow="#efe6d8")),("own_armchair","Кресло меко","living","floor","armchair",[95,90,91],v(pillow="#efe6d8")),
 ("own_bed_double","Спалня 180×200, тапицирана","bedroom","floor","bed",[194,209,102],v(blanket="#d9d2c6",linen="#fbfaf6")),("own_bed_queen","Легло 160×200, тапицирано","bedroom","floor","bed",[174,209,102],v(blanket="#d9d2c6",linen="#fbfaf6")),("own_bed_single","Легло 90×200, тапицирано","bedroom","floor","bed",[104,209,102],v(blanket="#d9d2c6",linen="#fbfaf6")),
 ("own_chair","Стол букле","dining","floor","chair",[58,55,86],[{"id":i,"name":n,"colors":{"body":c}} for i,n,c in [("cream","Крем","#f2e8da"),("grey","Сиво","#a9a7a3"),("sage","Градински чай","#9aa58e"),("rust","Ръжда","#b0714f")]]),
 ("own_curtain","Перде ленено","decor","wall","curtain",[74,13,245],[{"id":i,"name":n,"colors":{"body":c}} for i,n,c in [("ivory","Екрю","#f6f1e6"),("grey","Сиво","#b9b7b2"),("sage","Градински чай","#a3ab98")]]),
]
def put(it):
    d["items"] = [x for x in d["items"] if x["id"] != it["id"]] + [it]
for f, n, c, pl, fam, tint in P:
    assert c in cats, c
    i = "ph_" + f.lower(); assert os.path.exists(f"{R}frontend/public/catalog/models/{i}.glb"), i
    x, y, z = dims[f]
    if f == "steel_frame_shelves_01": x, y, z = 110, 50, 214
    put({"id": i, "name": n, "category": c, "placement": pl, "size": [x, y, z], "model": {"type": "gltf", "url": f"/catalog/models/{i}.glb", "fit": "native"}, "variants": [{"id": "default", "name": "Оригинал", "colors": {}}], "realistic": True, "source": "polyhaven", "tint": tint, **({"family": fam} if fam else {})})
for i, n, c, pl, fam, size, var in OWN:
    put({"id": i, "name": n, "category": c, "placement": pl, "size": size, "model": {"type": "gltf", "url": f"/catalog/models/{i}.glb", "fit": "stretch" if fam == "curtain" else "native"}, "variants": var, "realistic": True, "source": "stroygen", "family": fam, **({"resizable": True} if fam == "curtain" else {})})
# истинските модели излизат първи във всяка категория
order = {c["id"]: k for k, c in enumerate(d["categories"])}
d["items"].sort(key=lambda x: (order[x["category"]], 0 if x.get("source") == "stroygen" else 1 if x.get("realistic") else 2))
json.dump(d, open(C, "w"), ensure_ascii=False, indent=2)
used = {i["model"].get("url") for i in d["items"]} | {v.get("model_url") for i in d["items"] for v in i["variants"]}
print(len(d["items"]), "неизползвани:", [f for f in os.listdir(R + "frontend/public/catalog/models") if f"/catalog/models/{f}" not in used])
