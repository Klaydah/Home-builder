"""Приготвя приложението за страница, която приема само текст и картинки: моделите и текстурите стават пакети .json.
VITE_PACKS=1 VITE_PLAN=city-park npx vite build --base ./ --outDir /tmp/app
python tools/page/pack.py /tmp/app /tmp/page [първи.json]     първи.json е списък с файловете, нужни още в началото"""
import base64, json, os, shutil, sys

SRC, OUT = sys.argv[1:3]; first = json.load(open(sys.argv[3])) if len(sys.argv) > 3 else []; LIMIT = 4_500_000
if os.path.isdir(OUT): shutil.rmtree(OUT)
os.makedirs(OUT + "/packs"); shutil.copytree(SRC + "/assets", OUT + "/assets"); html = open(SRC + "/index.html").read()
# Описание за търсенето на страниците; а в приложението за iPhone „cover“ би пъхнало горната лента под неговата
ABOUT = "Триизмерен дом в реални размери: разходка из стаите, макет, 2D план, отвън и отгоре. Човек отваря врати и шкафове, сменя мебели, цветове и часа на деня. Реалистична интериорна визуализация, като дизайнер на домове."
html = html.replace("</title>", f'</title>\n    <meta name="claude:search" content="{ABOUT}">').replace(", viewport-fit=cover", "")
open(OUT + "/index.html", "w").write(html)
files = sorted("/" + os.path.relpath(os.path.join(r, f), SRC).replace(os.sep, "/") for r, _, fs in os.walk(SRC + "/catalog") for f in fs)
size = {f: os.path.getsize(SRC + f) for f in files}; first = [f for f in first if f in size]; rest = [f for f in files if f not in set(first)]; index, packs = {}, []


def group(kind, names):
    """Пълни пакети до LIMIT; файл над LIMIT се дели на части и всяка е в свой пакет."""
    n, pack, total = 0, {}, 0

    def close():
        nonlocal n, pack, total
        if not pack: return
        n += 1; name = f"{kind}{n:02d}"; packs.append((name, total))
        for x in pack: index[x] = (index[x] + " " if x in index else "") + name
        json.dump({x: base64.b64encode(b).decode() for x, b in pack.items()}, open(f"{OUT}/packs/{name}.json", "w"), separators=(",", ":")); pack, total = {}, 0

    for f in names:
        data = open(SRC + f, "rb").read()
        for part in (data[i:i + LIMIT] for i in range(0, max(1, len(data)), LIMIT)):
            if f in pack or total + len(part) > LIMIT: close()
            pack[f] = part; total += len(part)
    close()


group("home", first)
for kind in ("thumbs", "textures", "worlds", "models"): group(kind, [f for f in rest if f.startswith(f"/catalog/{kind}/")])
json.dump(index, open(OUT + "/packs/index.json", "w"), separators=(",", ":")); print(len(packs), "пакета,", round(sum(p[1] for p in packs) / 1e6), "MB;", *(f"{n} {t / 1e6:.1f}" for n, t in packs))
