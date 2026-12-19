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
