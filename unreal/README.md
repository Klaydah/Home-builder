# StroyGen в Unreal Engine

Уеб приложението е редакторът, Unreal е студиото: един и същ дом, но с Lumen и Nanite.

> **Статус: пробна версия.** Файлът `.glb` е проверен (внася се и се рендерира в Blender). Самият скрипт `stroygen_import.py`
> още не е пускан на истинска инсталация на Unreal. При грешка копирай текста от Output Log.

## Какво ти трябва
- Epic Games Launcher → Unreal Engine 5.6 или по-нов.
- Около 60 GB свободно място на SSD.
- Нов проект: **Games → First Person**, без Starter Content, без Raytracing (6 GB видеопамет).
- Включени плъгини: *Python Editor Script Plugin* и *Interchange* (Edit → Plugins, после рестарт).

## Стъпки
1. В StroyGen отвори дома в изглед **Отвън** и натисни **Изнеси .glb**.
2. В Unreal: Window → Output Log, смени `Cmd` вляво, ако е на друго, и пусни:
   ```
   py "C:/Projects/Home-builder/unreal/stroygen_import.py" "C:/Users/ти/Downloads/sample-house-01.glb"
   ```
3. Изчакай реда „Готово“. Отваря се нов level с дома, слънце, небе и старт до входната врата.
4. **Play**: разходка с WASD.

Всяко пускане прави нов level и не презаписва предишния.

## За твоята карта (6 GB, 120 W)
- `PROFILE = "walk"` в началото на скрипта: софтуерен Lumen, 67% резолюция с TSR. Това е за разходка.
- `PROFILE = "photo"`: пълно качество за снимки през Movie Render Queue.
- Path Tracer-ът на Unreal лесно надхвърля 6 GB. За единични снимки `tools/studio_render.py` с Blender е по-сигурен.
- Зареди лаптопа от контакта и избери NVIDIA картата за UnrealEditor.exe.

## Какво още няма
- Вратите и чекмеджетата идват затворени, като отделни подвижни части с етикет `StroyGen.Openable` и панта на правилното място.
  Отварянето с E ще бъде C++ компонент, след като потвърдим, че импортът минава на твоята версия.
- Кварталът и тревата не се изнасят: в Unreal ги правим с Nanite растителност.
- Обратна връзка от Unreal към `plan.json`.
