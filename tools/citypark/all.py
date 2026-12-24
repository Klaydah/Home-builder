"""Пуска всичко подред и прескача готовото: python all.py [светлини] [--draft]
DEVICE=OPTIX смята на видеокартата, GEO е папката с данните, NODE_DIR е папка с инсталирани @gltf-transform/core, functions, extensions и meshoptimizer."""
import os, shutil, subprocess, sys, time
from lib import GEO, REPO

draft = "--draft" in sys.argv; LIGHTS = [a for a in sys.argv[1:] if a[0] != "-"] or ["day", "noon", "gold", "night"]; HERE = os.path.dirname(os.path.abspath(__file__))
W, SPP, G = (3072, 16, 1024) if draft else (8190, 128, 4096); R, OO = f"{GEO}/r" + "_draft" * draft, f"{GEO}/o" + "_draft" * draft; BLEND = f"{GEO}/cp.blend"; WORLDS, DATA = REPO + "/frontend/public/catalog/worlds", REPO + "/frontend/src/data"; T0 = time.time()
for d in (R, OO): os.makedirs(d, exist_ok=True)


def step(done, *cmd, env=None, cwd=HERE):
    """Готовото се познава по празен файл .ok, за да може прекъснатото пускане да продължи."""
    ok = f"{done}.ok"
    if os.path.exists(ok): return
    t = time.time(); print(f"[{time.time() - T0:6.0f}s] {' '.join(map(str, cmd))[:150]}", flush=True); log = open(done + ".log", "w", encoding="utf-8", errors="replace")
    if subprocess.run([str(c) for c in cmd], cwd=cwd, env={**os.environ, "GEO": GEO, "PYTHONIOENCODING": "utf-8", **(env or {})}, stdout=log, stderr=subprocess.STDOUT).returncode: sys.exit(f"ГРЕШКА, виж {done}.log")
    open(ok, "w").close(); print(f"          {time.time() - t:.0f}s", flush=True)


py = sys.executable
step(BLEND, py, "scene.py", BLEND)
step(f"{R}/mask", py, "render.py", BLEND, f"{R}/mask.exr", "--layer", "mask", "--width", W)
for L in LIGHTS:                                                                 # нощта е с 4 пъти повече проби: шумът личи по шева между парчетата
    for p in (5, 0, 4, 1): step(f"{R}/full_{L}_{p}", py, "render.py", BLEND, f"{R}/full_{L}_{p}.exr", "--light", L, "--width", W, "--spp", SPP * (4 if L == "night" else 1), "--part", f"{p}/6")
    step(f"{R}/back_{L}", py, "render.py", BLEND, f"{R}/back_{L}.exr", "--light", L, "--layer", "back", "--width", W // 2, "--spp", SPP // 2)
    step(f"{R}/cards_{L}", py, "render.py", BLEND, f"{R}/cards_{L}.exr", "--light", L, "--layer", "cards", "--width", 512, "--spp", SPP // 2)
step(f"{R}/pack", py, "pack.py", R, WORLDS, *LIGHTS); step(f"{R}/sky", py, "sky.py", WORLDS, *LIGHTS)
if {"day", "night"} <= set(LIGHTS) and not draft: step(f"{R}/night", py, "night.py", WORLDS)
three = [L for L in LIGHTS if L != "day"]
step(f"{OO}/bake", py, "outside.py", BLEND, OO, ",".join(three), SPP, env=dict(ONLY="bake"))
for L in three: step(f"{OO}/{L}", py, "outside.py", BLEND, OO, L, SPP, env=dict(ONLY="ground", GROUND=str(G), GROUND_SPP=str(SPP // 2)))
step(f"{OO}/sprites", py, "outside.py", BLEND, OO, "noon", 1, env=dict(ONLY="sprites"))
step(f"{OO}/pack", py, "pack_outside.py", OO, WORLDS, DATA + "/citypark_outside.json")
N = os.environ.get("NODE_DIR", HERE)
if N != HERE: shutil.copy(HERE + "/glb.mjs", N + "/glb.mjs")
step(f"{OO}/glb", "node", "glb.mjs", f"{OO}/bin", WORLDS + "/citypark.glb", cwd=N); print(f"готово за {time.time() - T0:.0f}s")
