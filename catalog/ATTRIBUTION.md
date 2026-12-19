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

HDRI осветлението (`park`) идва от пакета `@pmndrs/assets` (CC0, оригинално от Poly Haven).

Всички останали предмети и материали са процедурни: генерират се от кода на StroyGen (`frontend/src/catalog/builders*.tsx`, `frontend/src/materials/procedural.ts`).

## Как се добавя нов модел
1. Свали `.glb` с лиценз CC0 или CC-BY (например от Poly Haven, Sketchfab с филтър „Downloadable + CC“, ambientCG).
2. Олекоти го: `npx @gltf-transform/cli optimize in.glb out.glb --compress meshopt --texture-compress webp --texture-size 1024`.
3. Сложи го в `frontend/public/catalog/models/`.
4. Добави запис в `catalog/catalog.json` с `"model": {"type": "gltf", "url": "/catalog/models/<име>.glb", "fit": "native"}` и реалния размер в `size`.
5. Добави ред в тази таблица.
