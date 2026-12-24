# Инструменти за 3D модели

Подготвят модели за каталога. Нужни са Blender като Python модул (`pip install bpy`, Python 3.11+) и `npm i -g @gltf-transform/cli`.

| Скрипт | Какво прави |
|---|---|
| `export_blend.py` | `.blend` → `.glb` (цяла сцена) + размер и брой триъгълници |
| `export_parts.py` | `.blend` → отделни `.glb` за избрани обекти (варианти от един комплект) |
| `convert_any.py` | `.glb`/`.fbx` → `.glb`, свързва текстурите и по желание мащабира до реален размер |
| `bounds.mjs` | реален размер на `.glb` в cm (за полето `size` в каталога) |
| `prep.mjs` | маха вградени светлини и камери |
| `make_soft.py` | меки мебели, завеси и дрехи: `python make_soft.py ../../frontend/public/catalog/textures out/ own_jacket` |
| `make_ware.py`, `make_bath.py` | съдове, уреди и баня: `python make_bath.py out/ own_wc_wall` |
| `make_stone.py`, `make_decor.py` | изчислени текстури (мрамор, плочки, тапет, килими, паркет): `python make_decor.py ../../frontend/public/catalog/textures tiles_leaves` |

Пример:
```bash
python export_parts.py -- fern_02_4k.blend out/ fern_a=fern_02_a fern_b=fern_02_b
gltf-transform optimize out/fern_a.glb ../../frontend/public/catalog/models/fern_a.glb \
  --compress meshopt --texture-compress webp --texture-size 1024
node bounds.mjs out/fern_a.glb
```
Не опростявай (`--simplify`) растения: листата са тънки плоскости и изчезват.
