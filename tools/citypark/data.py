"""Сваля отворените данни за района: GEO=папка python data.py [overture] [dem] [sentinel]
overture: сгради, улици, дървета, вода и земеползване (Overture Maps, в голямата си част OpenStreetMap; ODbL)
dem: релеф от Terrain Tiles; sentinel: сателитна снимка Sentinel-2 L2A от лятото на 2026"""
import concurrent.futures as cf, io, math, os, pickle, re, struct, sys
import numpy as np, requests
from PIL import Image
from place import GEO, LAT, LON

RELEASE = "release/2026-12-16.0/"; BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com/"; BOX = (27.80, 43.16, 27.99, 43.27)
TYPES = {"building": ("buildings", ["id", "height", "num_floors", "names", "class", "subtype", "sources"]), "segment": ("transportation", ["id", "class", "subtype", "names"]), "land_use": ("base", ["id", "class", "subtype", "names"]),
         "water": ("base", ["id", "class", "subtype", "names"]), "land": ("base", ["id", "class", "subtype"]), "infrastructure": ("base", ["id", "class", "subtype"])}
S = requests.Session(); S.mount("https://", requests.adapters.HTTPAdapter(pool_maxsize=32, max_retries=3)); os.makedirs(GEO, exist_ok=True)


class Remote(io.RawIOBase):
    """Файл в облака, от който се чете само нужното парче."""
    def __init__(self, key, size): self.key, self.size, self.pos = key, size, 0
    def readable(self): return True
    def seekable(self): return True
    def tell(self): return self.pos
    def seek(self, o, whence=0): self.pos = (0, self.pos, self.size)[whence] + o; return self.pos
    def read(self, n=-1):
        n = self.size - self.pos if n < 0 else n
        if n == 0: return b""
        r = S.get(BUCKET + self.key, headers={"Range": f"bytes={self.pos}-{self.pos + n - 1}"}, timeout=60); r.raise_for_status(); self.pos += len(r.content); return r.content


def files(prefix):
    out, token = [], ""
    while True:
        x = S.get(BUCKET, params={"list-type": "2", "prefix": RELEASE + prefix, **({"continuation-token": token} if token else {})}, timeout=60).text
        out += [(k, int(n)) for k, n in re.findall(r"<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>", x)]; m = re.search(r"<NextContinuationToken>([^<]+)", x)
        if not m: return out
        token = m[1]


def overture():
    import pyarrow as pa, pyarrow.parquet as pq
    X0, Y0, X1, Y1 = BOX; hit = lambda x0, x1, y0, y1: x0 <= X1 and x1 >= X0 and y0 <= Y1 and y1 >= Y0
    def groups(f):
        h = Remote(*f); h.seek(f[1] - 8); n = struct.unpack("<I", h.read(8)[:4])[0]; h.seek(f[1] - 8 - n); md = pq.ParquetFile(pa.BufferReader(b"PAR1" + h.read(n + 8))).metadata; col = {md.schema.column(i).path: i for i in range(md.num_columns)}; out = []
        for g in range(md.num_row_groups):
            st = {c: md.row_group(g).column(col["bbox." + c]).statistics for c in ("xmin", "xmax", "ymin", "ymax")}
            if any(s is None for s in st.values()) or hit(st["xmin"].min, st["xmax"].max, st["ymin"].min, st["ymax"].max): out.append((f, g))
        return out
    for name, (theme, cols) in TYPES.items():
        def rows(a): return [x for x in pq.ParquetFile(Remote(*a[0])).read_row_group(a[1], columns=cols + ["bbox", "geometry"]).to_pylist() if hit(*(x["bbox"][k] for k in ("xmin", "xmax", "ymin", "ymax")))]
        with cf.ThreadPoolExecutor(16) as ex: todo = [a for r in ex.map(groups, files(f"theme={theme}/type={name}/")) for a in r]; out = [x for r in ex.map(rows, todo) for x in r]
        pickle.dump(out, open(f"{GEO}/{name}.pkl", "wb")); print(name, len(out), flush=True)


def dem(z=12):
    n = 2 ** z; tx = lambda lon: int((lon + 180) / 360 * n); ty = lambda lat: int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n); x0, x1, y0, y1 = tx(LON - .36), tx(LON + .36), ty(LAT + .26), ty(LAT - .26); o = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)
    def tile(a): r = S.get(f"https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{a[0]}/{a[1]}.png", timeout=60); r.raise_for_status(); return a, np.asarray(Image.open(io.BytesIO(r.content)).convert("RGB")).astype(np.float32)
    with cf.ThreadPoolExecutor(12) as ex:
        for (x, y), t in ex.map(tile, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]): o[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    np.savez(f"{GEO}/dem_src.npz", o=o, x0=x0, y0=y0); print("dem", o.shape, flush=True)


def sentinel():
    os.environ["GDAL_DISABLE_READDIR_ON_OPEN"] = "EMPTY_DIR"
    import rasterio
    from rasterio.warp import transform
    from rasterio.windows import from_bounds
    kx = 111320 * math.cos(math.radians(LAT)); E, N = np.meshgrid(np.linspace(-13000, 13000, 2600), np.linspace(13000, -13000, 2600))
    with rasterio.open("https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/35/T/NH/2026/6/S2B_35TNH_20260610_0_L2A/TCI.tif") as d:
        X, Y = map(np.array, transform("EPSG:4326", d.crs, (LON + E / kx).ravel(), (LAT + N / 111070).ravel())); w = from_bounds(X.min(), max(Y.min(), d.bounds.bottom), min(X.max(), d.bounds.right), min(Y.max(), d.bounds.top), d.transform)
        a = d.read(window=w); c, r = ~d.window_transform(w) * (X, Y); Image.fromarray(a[:, np.clip(r.astype(int), 0, a.shape[1] - 1), np.clip(c.astype(int), 0, a.shape[2] - 1)].T.reshape(2600, 2600, 3)).save(f"{GEO}/tci.png"); print("sentinel ok", flush=True)


if __name__ == "__main__":
    for k in sys.argv[1:] or ["overture", "dem", "sentinel"]: {"overture": overture, "dem": dem, "sentinel": sentinel}[k]()
