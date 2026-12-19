# Инструменти за 3D модели

Подготвят модели за каталога. Нужни са Blender като Python модул (`pip install bpy`, Python 3.11+) и `npm i -g @gltf-transform/cli`.

| Скрипт | Какво прави |
|---|---|
| `export_blend.py` | `.blend` → `.glb` (цяла сцена) + размер и брой триъгълници |
| `export_parts.py` | `.blend` → отделни `.glb` за избрани обекти (варианти от един комплект) |
| `convert_any.py` | `.glb`/`.fbx` → `.glb`, свързва текстурите и по желание мащабира до реален размер |
| `bounds.mjs` | реален размер на `.glb` в cm (за полето `size` в каталога) |
| `prep.mjs` | маха вградени светлини и камери |

Пример:
```bash
python export_parts.py -- fern_02_4k.blend out/ fern_a=fern_02_a fern_b=fern_02_b
gltf-transform optimize out/fern_a.glb ../../frontend/public/catalog/models/fern_a.glb \
  --compress meshopt --texture-compress webp --texture-size 1024
node bounds.mjs out/fern_a.glb
```
Не опростявай (`--simplify`) растения: листата са тънки плоскости и изчезват.
