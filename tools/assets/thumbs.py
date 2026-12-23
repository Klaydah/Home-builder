"""Снимки за каталога. Иска пуснат `npm run dev`: python thumbs.py http://localhost:5173 [id ...]"""
import asyncio, base64, io, os, sys
from PIL import Image
from playwright.async_api import async_playwright
OUT = os.path.dirname(os.path.abspath(__file__)) + "/../../frontend/public/catalog/thumbs"
async def main():
    os.makedirs(OUT, exist_ok=True)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path=os.environ.get("CHROME"), args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        pg = await b.new_page(viewport={"width": 300, "height": 260})
        await pg.goto(sys.argv[1] + "/?thumbs"); await pg.wait_for_function("window.__ids"); await pg.wait_for_timeout(3000)
        for i in sys.argv[2:] or await pg.evaluate("window.__ids"):
            await pg.evaluate("i => window.__thumb(i)", i); await pg.wait_for_timeout(900)
            await pg.wait_for_load_state("networkidle"); await pg.wait_for_timeout(500)
            d = await pg.evaluate("document.querySelector('canvas').toDataURL()")
            Image.open(io.BytesIO(base64.b64decode(d.split(",")[1]))).save(f"{OUT}/{i}.webp", quality=82)
        await b.close()
asyncio.run(main())
