# Източници и лицензи на 3D моделите и текстурите

Моделите в `frontend/public/catalog/models/` са от [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets).
За StroyGen са олекотени: вградените светлини са махнати, текстурите са сведени до 1024 px WebP, а геометрията е компресирана с meshopt.
Лицензите CC-BY 4.0 изискват това посочване на автора. Не го махай, докато моделите се ползват.

| Файл | Оригинал | Автор / собственик | Лиценз |
|---|---|---|---|
| sofa_velvet.glb | GlamVelvetSofa | Eric Chadwick, Wayfair LLC (2021) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| sofa_leather.glb | SheenWoodLeatherSofa | Fran Calvente (оригинал, CC0); подобрения Eric Chadwick, Darmstadt Graphics Group (2024) | CC0 1.0 + [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| armchair_sheen.glb | SheenChair | Eric Chadwick, Wayfair LLC (2020) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| armchair_damask.glb | ChairDamaskPurplegold | Eric Chadwick, Wayfair (2021) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| pouf_silk.glb | SpecularSilkPouf | Eric Chadwick, Wayfair LLC (2023) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| plant_potted.glb | DiffuseTransmissionPlant | Rico Cilliers (оригинал, CC0); материали Eric Chadwick, Darmstadt Graphics Group (2024) | CC0 1.0 + [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

## Poly Haven (CC0)
Следните модели са от [Poly Haven](https://polyhaven.com) под лиценз [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/): свободни за всякаква употреба, без задължение за посочване.
Конвертирани от `.blend` към `.glb` с Blender 5.3 (скрипт `tools/assets/export_parts.py`), текстурите са сведени от 4K до 1024 px WebP, геометрията е компресирана с meshopt.

| Файл(ове) | Оригинал в Poly Haven |
|---|---|
| tree_small.glb | tree_small_02 (вариант LOD1) |
| shrub_a…e.glb | searsia_lucida (5 храста от комплекта) |
| fern_a…c.glb | fern_02 |
| dandelion_a…c.glb | dandelion_01 |
| rock_moss_1…4.glb | rock_moss_set_01 |
| namaqualand_boulder_02.glb | namaqualand_boulder_02 |
| planter_box_02.glb | planter_box_02 |
| wine_barrel_01.glb | wine_barrel_01 |
| compost_bags_stack/standing.glb | compost_bags |
| ladder_sectioned_01.glb | ladder_sectioned_01 |
| wooden_cutting_board.glb | wooden_cutting_board |
| covered_car.glb | covered_car |
| aircon_clean/rusted.glb | exterior_aircon_unit |
| security_camera_01.glb | security_camera_01 |

## Лични модели (не са в repo-то)
Моделите от Sketchfab и други източници без потвърден лиценз се пазят само локално в `catalog/local/` и `frontend/public/catalog/local/` (в `.gitignore`).
Приложението ги зарежда автоматично, ако папките съществуват. Модел минава в общия каталог, след като лицензът му е записан тук.

HDRI осветлението (`park`) идва от пакета `@pmndrs/assets` (CC0, оригинално от Poly Haven).

Всички останали предмети и материали са процедурни: генерират се от кода на StroyGen (`frontend/src/catalog/builders*.tsx`, `frontend/src/materials/procedural.ts`).

## Как се добавя нов модел
1. Свали `.glb` с лиценз CC0 или CC-BY (например от Poly Haven, Sketchfab с филтър „Downloadable + CC“, ambientCG).
2. Олекоти го: `npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress webp --texture-size 1024`.
3. Сложи го в `frontend/public/catalog/models/`.
4. Добави запис в `catalog/catalog.json` с `"model": {"type": "gltf", "url": "/catalog/models/<име>.glb", "fit": "native"}` и реалния размер в `size`.
5. Добави ред в тази таблица.

## v0.6
**Poly Haven, [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)** (посочването не е задължително, но е прието):

- Модели (54): `vintage_electric_kettle`, `tea_set_01`, `wooden_bowl_01`, `food_pears_asian_01`, `electric_stove`, `dining_chair_02`, `dining_table`, `round_wooden_table_01`, `round_wooden_table_02`, `bar_chair_round_01`, `mid_century_lounge_chair`, `modern_arm_chair_01`, `armchair_01`, `greenchair_01`, `ottoman_01`, `sofa_01`, `sofa_02`, `modern_wooden_cabinet`, `modern_coffee_table_01`, `coffee_table_round_01`, `side_table_01`, `side_table_tall_01`, `classicnightstand_01`, `painted_wooden_nightstand`, `metal_office_desk`, `steel_frame_shelves_01`, `steel_frame_shelves_03`, `wooden_bookshelf_worn`, `drawer_cabinet`, `vintage_cabinet_01`, `potted_plant_01`, `potted_plant_02`, `potted_plant_04`, `throw_pillows_01`, `book_encyclopedia_set_01`, `chess_set`, `ceramic_vase_01`, `ceramic_vase_02`, `ceramic_vase_03`, `brass_vase_01`, `wicker_basket_01`, `outdoor_table_chair_set_01`, `wooden_picnic_table`, `wooden_lantern_01`, `stone_fire_pit`, `garden_hose_wall_mounted_01`, `modern_ceiling_lamp_01`, `hanging_industrial_lamp`, `ceiling_fan`, `desk_lamp_arm_01`, `industrial_wall_lamp`, `fancy_picture_frame_01`, `ornate_mirror_01`, `wall_clock`. `tree_small_lite.glb` е олекотена от нас версия на `tree_small_02`.
- Материали в `frontend/public/catalog/textures/`: laminate_floor_02/03, wood_floor, herringbone_parquet, wood_floor_deck, concrete_pavement, gravel_floor_02, patio_tiles, leafy_grass, granite_tile, long_white_tiles, oak_veneer_01, walnut_veneer, teak_veneer, beige_wall_001, white_stucco, poly_wool_herringbone, curly_teddy_natural, rough_linen, grey_roof_tiles_02, coast_sand_01 (част от тях с наша корекция на цвета).
- Панорами в `frontend/public/catalog/worlds/`: suburban_garden, construction_yard, spiaggia_di_mondello, alps_field, meadow_2, belfast_farmhouse.

**Собствени модели** (8), направени в Blender със симулация на плат от `tools/assets/make_soft.py`: `own_chair`, `own_sofa_3`, `own_sofa_2`, `own_armchair`, `own_bed_double`, `own_bed_queen`, `own_bed_single`, `own_curtain`.

## v0.10
| Файл | Оригинал | Автор / собственик | Лиценз |
|---|---|---|---|
| car_sport.glb | Sportscar от [pbrt-v4-scenes](https://github.com/mmp/pbrt-v4-scenes) | Yasutoshi Mori (@MirageYM) | [CC-BY 2.0](https://creativecommons.org/licenses/by/2.0/) |
| car_coupe.glb | купе от [pbrt-v4-scenes](https://github.com/mmp/pbrt-v4-scenes) (Blend Swap) | tyrant monkey | CC0 1.0 |
| car_concept.glb | CarConcept | Eric Chadwick, Darmstadt Graphics Group (2024) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| lamp_table_glass.glb | IridescenceLamp | Eric Chadwick, Wayfair LLC (2022) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| sneakers.glb | MaterialsVariantsShoe | Shopify (2021) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| sunglasses.glb | SunglassesKhronos | Eric Chadwick, Darmstadt Graphics Group (2024) | [CC-BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| vase_flowers.glb | GlassVaseFlowers | Eric Chadwick, Rico Cilliers (2023) | CC0 1.0 |

Промени от нас: колите са събрани от сцените на pbrt с `tools/assets/make_cars.py`, опростени, без надписи и с нови материали; моделите на Khronos са с имена на материали за смяна на цвета и обикновена прозрачност (`tools/assets/khronos.mjs`).

**Poly Haven, CC0 1.0**: 86 модела: `alarm_clock_01`, `all_purpose_cleaner`, `bananas`, `barrel_stove`, `boombox`, `brass_candleholders`, `brass_goblets`, `brass_pan_01`, `brass_pot_01`, `brass_pot_02`, `camera_01`, `cardboard_box_01`, `carrot_cake`, `carved_wooden_plate`, `ceramic_pot`, `chandelier_01`, `chandelier_03`, `chinese_cabinet`, `classic_laptop`, `classicconsole_01`, `concrete_cat_statue`, `croissant`, `dartboard`, `dustpan`, `fancy_picture_frame_02`, `fishermans_hat`, `food_apple_01`, `food_avocado_01`, `football`, `gallinera_chair`, `gallinera_table`, `gamepad`, `gaming_console`, `garden_gnome`, `garden_sprinkler_01`, `gothic_coffee_table`, `gothicbed_01`, `hanging_picture_frame_03`, `horse_statue_01`, `industrial_coffee_table`, `industrial_pipe_lamp`, `industrial_wall_sconce`, `jug_01`, `lantern_chandelier_01`, `large_iron_gate`, `lemon`, `mantel_clock_01`, `marble_bust_01`, `metal_jug`, `metal_stool_01`, `metal_stool_02`, `metal_tool_chest`, `old_bed_frame`, `painted_wooden_bench`, `painted_wooden_cabinet`, `painted_wooden_cabinet_02`, `painted_wooden_chair_01`, `painted_wooden_shelves`, `painted_wooden_stool`, `painted_wooden_table`, `planter_box_03`, `planter_pot_clay`, `plastic_broom`, `plastic_monobloc_chair_01`, `plunger`, `pot_enamel_01`, `rockingchair_01`, `rubber_boots`, `rubber_duck_toy`, `scandinavian_masonry_heater`, `small_wooden_table_01`, `sofa_03`, `strawberry_chocolate_cake`, `street_lamp_01`, `television_02`, `ukulele_01`, `vintage_grandfather_clock_01`, `vintage_oil_lamp`, `vintage_suitcase`, `vintage_wooden_drawer_01`, `watering_can_metal_01`, `wicker_basket_02`, `wine_barrel_01`, `wine_bottles_01`, `wooden_stool_01`, `wooden_table_02`.
Материали: marble_01, terrazzo_tiles, concrete_floor_02, large_grey_tiles, rectangular_parquet, diagonal_parquet, marble_mosaic_tiles, blue_floor_tiles_01, cobblestone_floor_04, red_brick_03, brick_wall_006, stone_tile_wall, dark_paneled_wood, wooden_panels, white_planks_clean, concrete_wall_007, square_tiles_03, japanese_cedar_planks, white_sandstone_bricks_03.

**Собствени модели** (25) от `tools/assets/make_ware.py`: съдове, прибори, кухненски уреди, мивка, вана, тоалетна, шкаф с мивка, кошове, дъска за гладене, чехли, колело.

**City Park** (2026-12-23):
- `own_sofa_corner.glb`, по-големият `own_sofa_corner_l.glb` и огледалният `own_sofa_corner_r.glb` са наш модел от `tools/assets/make_soft.py` и `mirror.mjs`.
- `own_plant_white.glb` е `potted_plant_01` на Poly Haven (CC0 1.0) с бяла саксия. Текстурите `herringbone_grey` и `veneer_oak_grey` са `herringbone_parquet` и `oak_veneer_01` на Poly Haven (CC0 1.0), пребоядисани в сиво.
- Витрините, пералното, гардеробът, климатикът, абсорбаторът и LED таванът са процедурни (`frontend/src/catalog/modern.tsx`).
- Четвърти рунд (2026-12-24), всичко е наше: `own_bed_velvet`, `own_bench_velvet`, `own_chair_shell`, `own_clothes`, `own_drapes`, `own_drapes_side`, `own_jacket`, `own_towel_hook` от `tools/assets/make_soft.py`; `own_bath_shelf`, `own_shower_black`, `own_towel_rail`, `own_vanity_100`, `own_wc_wall` от `tools/assets/make_bath.py`; текстурите `marble_beige`, `marble_statuario`, `rug_*`, `satin_stripe`, `stone_grey`, `velvet`, `wallpaper_palm`, `tiles_calacatta`, `tiles_leaves`, `tiles_dark_stone`, `tiles_grey_stone` и `front_concrete` са изчислени от `tools/assets/make_decor.py` и `make_stone.py`, без чужди снимки; паркетът `herringbone_oak` е нареден от `veneer_oak` (`oak_veneer_01` на Poly Haven, CC0 1.0).
- Околността (`frontend/public/catalog/worlds/citypark*`, `frontend/src/data/citypark*.json`) е наш рендер от `tools/citypark` по данни на © OpenStreetMap contributors и Overture Maps Foundation ([ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), включително Microsoft ML Buildings), Terrain Tiles (Mapzen) и Copernicus Sentinel 2026 (променени данни). Колите и храстите в него са моделите от списъците по-горе.
