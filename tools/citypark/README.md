# Околността „City Park“

Истинският район около „Варна Сити Парк Юг“, построен от отворени данни и осветен с Blender Cycles. В приложението отива само резултатът: `frontend/public/catalog/worlds/citypark*` и `frontend/src/data/citypark*.json`.

| Файл | Какво прави |
|---|---|
| `data.py` | сваля карта (Overture / OpenStreetMap), релеф и сателитна снимка |
| `town.py`, `towers.py`, `flora.py` | градът и релефът, 7-те сгради на комплекса, дърветата |
| `scene.py` | сглобява всичко в един `.blend` |
| `render.py`, `pack.py` | гледката от апартамента: пластове земя и град, съседни сгради, близки дървета |
| `sky.py` | небето със същото слънце за всяка светлина |
| `outside.py`, `pack_outside.py`, `glb.mjs` | същото за „Отвън“, „Макет“ и дрона: сгради с изпечена светлина, земя и картинки на дърветата |
| `site.py` | контурите на сградите в метри по плана |

## Пускане
Иска Python с `bpy` 5, `shapely`, `requests`, `pyarrow`, `rasterio`, `OpenEXR` и `Pillow`, около 12 GB памет. На 4 ядра без видеокарта една светлина отнема около 20 минути.

```bash
export GEO=/tmp/geo W=../../frontend/public/catalog/worlds D=../../frontend/src/data
python data.py && python scene.py $GEO/cp.blend && python site.py $D/citypark.json
python render.py $GEO/cp.blend $GEO/r/mask.exr --layer mask --width 6144
for L in day noon gold night; do
  for p in 5 0 4 1; do python render.py $GEO/cp.blend $GEO/r/full_${L}_$p.exr --light $L --width 6144 --spp 32 --part $p/6; done
  python render.py $GEO/cp.blend $GEO/r/back_$L.exr --light $L --layer back --width 3072 --spp 24
  python render.py $GEO/cp.blend $GEO/r/cards_$L.exr --light $L --layer cards --width 512 --spp 20
done
python pack.py $GEO/r $W day noon gold night && python sky.py $W day noon gold night
python outside.py $GEO/cp.blend $GEO/o noon,gold,night 40
python pack_outside.py $GEO/o $W $D/citypark_outside.json && node glb.mjs $GEO/o/bin $W/citypark.glb
```

При 16 GB памет пускай `outside.py` на части: `ONLY=bake` за сградите и `ONLY=ground` за земята, по една светлина.

## Кое е истинско и кое е прието
- Истински: местата, контурите и височините на сградите, улиците, алеите, басейнът, дърветата, релефът, езерото и заливът.
- Прието: фасадите. Направени са по описания, без снимки: непрекъснати бели линии и тъмни вдадени части ([Сграда на годината](https://oldsite.buildingoftheyear.bg/bg/buildings/view/1075/zhk-Varna-Siti-Park-Yug.html)). Моделите на колите, видовете дървета и витрините на магазините са примерни.
- Апартаментът е на 3-ти етаж в северозападния ъгъл на южната сграда: прозорецът на трапезарията гледа на запад към залеза, прозорците на спалнята и дневната гледат към двора. Мястото е намерено по гледката от прозорците: съседната кула, големият магазин и посоката на залеза съвпадат само там. Друга сграда се избира с `HOME`, `O`, `U` и `V` в `place.py`; осите стигат до приложението през `citypark.json` и слънцето се завърта само.

## Данни и лицензи
- Карта: © OpenStreetMap contributors и Overture Maps Foundation, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), включително Microsoft ML Buildings.
- Релеф: [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen; SRTM и други обществени източници).
- Сателит: съдържа променени данни от Copernicus Sentinel 2026.
