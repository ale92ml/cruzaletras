"""Recorta 15 s de cada canción de E:\\ (del 0:30 al 0:45) y genera el catálogo para la app.

- Los originales NO se tocan: los clips se escriben en app/clips/<id>.mp3
- Se saltan los primeros 30 s; si la canción dura menos de 45 s se cogen sus últimos 15 s.
- Se normaliza el volumen y se hace un pequeño fade de entrada y de salida.
- tools/songs_filter.json: artistas de los que solo entran algunas canciones (El Último de la Fila, Camela…).
- Los clips que ya no están en el catálogo se borran de app/clips/ para no ocupar de más.
- El título/artista se saca del nombre de archivo ("Artista - Título.mp3");
  si el nombre no trae artista se usa la carpeta (Artistas\\X, Reguetón\\X...) o la etiqueta ID3.
- Se puede relanzar: los clips ya hechos se saltan (útil si añades canciones nuevas).

Uso: python -I tools/make_clips.py [ORIGEN=E:\\] [--workers 16] [--dry-run]
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "app", "clips")
MANIFEST = os.path.join(ROOT, "app", "data", "songs.json")
EXTS = {".mp3", ".wav", ".mp4", ".m4a", ".flac", ".ogg", ".wma", ".aac", ".opus"}
CLIP_SECONDS = 15
CLIP_START = 30  # segundos que se saltan al principio de cada canción
CLIP_VERSION = "v2-30s"  # forma parte del id: si cambia cómo se recorta, los clips nuevos no se confunden con los viejos
FILTER = os.path.join(ROOT, "tools", "songs_filter.json")

# Carpetas cuyo primer subnivel es el nombre del artista
ARTIST_PARENT = {"artistas", "reguetón", "regueton"}
# Carpetas que son directamente un artista
ARTIST_FOLDERS = {"el último de la fila": "El Último de la Fila", "beret": "Beret"}
# Carpetas en las que el subnivel es una subcategoría útil para filtrar
SUBCATEGORY_PARENT = {"colecciones", "bandas sonoras"}

JUNK_PIECES = {"letra", "lyrics", "lyric", "audio", "video", "vídeo", "official video", "videoclip", "audio oficial", "video oficial"}
JUNK_WORDS = ("letra", "lyric", "official", "oficial", "video", "vídeo", "audio", "hd", "hq",
              "visualizer", "videoclip", "remaster", "explicit", "4k", "1080", "720", "clip")


def clean_piece(s):
    s = s.replace("⧸", "/").replace("_", " ")
    # quita corchetes/paréntesis "basura": (Official Video), [HD], (Letra/Lyrics)...
    def junk(m):
        inner = m.group(0)[1:-1].lower()
        return "" if any(w in inner for w in JUNK_WORDS) else m.group(0)
    s = re.sub(r"\([^()]*\)|\[[^\[\]]*\]", junk, s)
    s = re.sub(r"\s{2,}", " ", s).strip(" -.")
    return s


def parse_name(rel_path, tag_artist):
    parts = rel_path.replace("/", "\\").split("\\")
    stem = os.path.splitext(parts[-1])[0]
    stem = clean_piece(stem)
    pieces = [p.strip() for p in re.split(r"\s+[-–—]\s+", stem) if p.strip()]
    had_disc = any(re.fullmatch(r"\d{1,2}-\d{0,3}", p) for p in pieces)
    pieces = [p for p in pieces if not re.fullmatch(r"\d{1,3}\.?|\d{1,2}-\d{0,3}", p) and p.lower() not in JUNK_PIECES]
    top = parts[0].lower() if len(parts) > 1 else ""
    folder_artist = ""
    if top in ARTIST_PARENT and len(parts) > 2 and parts[1].lower() not in ("varios", "various"):
        folder_artist = parts[1]
    elif top in ARTIST_FOLDERS:
        folder_artist = ARTIST_FOLDERS[top]
    # "01 - Nombre del disco - Canción" dentro de la carpeta del disco: fuera el nombre del disco
    if folder_artist and len(parts) > 3 and len(pieces) >= 2:
        album = re.sub(r"^\d{4}\s*-\s*", "", parts[-2]).strip().lower()
        if pieces[0].lower() == album:
            pieces = pieces[1:]
    artist, title = "", stem
    if len(pieces) >= 2:
        artist, title = pieces[0], " - ".join(pieces[1:])
    elif pieces:
        title = pieces[0]
        if " / " in title:  # "Título / Artista"
            title, artist = [x.strip() for x in title.split(" / ", 1)]
    # "03. Título" / "03 Título"
    title = re.sub(r"^\d{1,3}[.)]\s*", "", title).strip()
    if had_disc:
        title = re.sub(r"^\d{1,3}\s+", "", title).strip()
    if folder_artist and (not artist or re.fullmatch(r"[\d\s.-]+", artist) or len(parts) > 3):
        artist = folder_artist
    if not artist and tag_artist and not re.search(r"www|\.com|unknown|desconocid|track|various|varios", tag_artist, re.I):
        artist = tag_artist.strip()
    category = parts[0] if len(parts) > 1 else "Sueltas"
    if category.lower() in SUBCATEGORY_PARENT and len(parts) > 2:
        category = f"{parts[0]} / {parts[1]}"
    return title, artist, category


def probe(path):
    """Duración (s) y artista de la etiqueta ID3."""
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration:format_tags=artist", "-of", "json", path],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
        fmt = json.loads(out.stdout or "{}").get("format", {})
        dur = float(fmt["duration"]) if fmt.get("duration") not in (None, "N/A") else None
        tags = {k.lower(): v for k, v in (fmt.get("tags") or {}).items()}
        return dur, (tags.get("artist") or "").strip()
    except Exception:
        return None, ""


def clip_start(duration):
    if duration is None or duration >= CLIP_START + CLIP_SECONDS:
        return CLIP_START
    return max(0.0, duration - CLIP_SECONDS)


def make_clip(src, dst, start):
    try:
        _make_clip(src, dst, start)
    except RuntimeError:
        if start == 0:
            raise
        _make_clip(src, dst, 0)  # duración mal leída: desde el principio


def _make_clip(src, dst, start):
    af = (f"afade=t=in:st=0:d=0.4,afade=t=out:st={CLIP_SECONDS - 0.8}:d=0.8,"
          "loudnorm=I=-16:TP=-1.5:LRA=11")
    tmp = dst + ".part.mp3"
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", f"{start:.2f}", "-t", str(CLIP_SECONDS), "-i", src,
           "-vn", "-map_metadata", "-1", "-af", af, "-t", str(CLIP_SECONDS),
           "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "96k", tmp]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
    if r.returncode != 0 or not os.path.exists(tmp) or os.path.getsize(tmp) < 10_000:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise RuntimeError(r.stderr.strip()[-300:] or "clip vacío")
    os.replace(tmp, dst)


def fold(s):
    """Para comparar títulos: sin tildes, mayúsculas, signos ni paréntesis."""
    s = re.sub(r"\([^()]*\)|\[[^\[\]]*\]", "", s.lower())
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9ñ]", "", s)


def apply_filter(songs):
    """Deja solo las canciones elegidas de los artistas de songs_filter.json (una versión de cada)."""
    if not os.path.exists(FILTER):
        return songs, {}
    with open(FILTER, encoding="utf-8") as f:
        conf = json.load(f)
    avoid = [a.lower() for a in conf.get("avoid_folders", [])]
    rules = {fold(a): {fold(t) for t in titles if not t.startswith("_")} for a, titles in conf.get("artists", {}).items()}
    kept, chosen, report = [], {}, {}
    for s in songs:
        segs = [fold(x) for x in s["src"].replace("/", "\\").split("\\")[:-1]]
        key = fold(s["a"]) if fold(s["a"]) in rules else next((x for x in segs if x in rules), None)
        if key is None:
            kept.append(s)
            continue
        rep = report.setdefault(key, {"total": 0, "kept": 0})
        rep["total"] += 1
        t = fold(s["t"])
        if t not in rules[key]:
            continue
        low = s["src"].lower()
        year = re.search(r"(19|20)\d{2}", s["src"])
        score = (any(a in low for a in avoid), int(year.group(0)) if year else 9999, low)
        if (key, t) not in chosen or score < chosen[(key, t)][0]:
            chosen[(key, t)] = (score, s)
    for (key, _), (_, s) in chosen.items():
        kept.append(s)
        report[key]["kept"] += 1
    return kept, report


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    src_root = args[0] if args else "E:\\"
    workers = 16
    if "--workers" in sys.argv:
        workers = int(sys.argv[sys.argv.index("--workers") + 1])
    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(MANIFEST), exist_ok=True)

    files = []
    for dirpath, dirnames, filenames in os.walk(src_root):
        dirnames[:] = [d for d in dirnames if d.lower() != "system volume information" and not d.startswith("$")]
        for fn in filenames:
            if os.path.splitext(fn)[1].lower() in EXTS:
                full = os.path.join(dirpath, fn)
                files.append((full, os.path.relpath(full, src_root)))
    files.sort(key=lambda x: x[1].lower())
    print(f"Canciones encontradas: {len(files)}", flush=True)

    def read(item):
        full, rel = item
        dur, tag_artist = probe(full)
        stem_has_artist = re.search(r"\s[-–—]\s", os.path.splitext(os.path.basename(rel))[0])
        title, artist, category = parse_name(rel, "" if stem_has_artist else tag_artist)
        cid = hashlib.sha1(f"{CLIP_VERSION}|{rel.lower()}".encode("utf-8")).hexdigest()[:10]
        return {"id": cid, "t": title, "a": artist, "c": category, "src": rel, "_full": full, "_dur": dur}

    t0 = time.time()
    with ThreadPoolExecutor(max_workers=workers) as ex:
        found = list(ex.map(read, files))
    print(f"Leídas en {time.time() - t0:.0f}s", flush=True)
    found, report = apply_filter(found)
    for key, r in report.items():
        print(f"  Filtro {key}: {r['kept']} de {r['total']}", flush=True)
    print(f"Canciones para el juego: {len(found)}", flush=True)
    if "--dry-run" in sys.argv:
        rules_keys = set(report)
        for x in sorted(found, key=lambda x: x["src"].lower()):
            segs = [fold(y) for y in x["src"].replace("/", "\\").split("\\")[:-1]]
            if fold(x["a"]) in rules_keys or any(y in rules_keys for y in segs) or x["src"].lower().startswith("variadas"):
                print(f"    {x['t']} | {x['a']} | {x['src']} | {x['_dur'] and round(x['_dur'])}s → desde {clip_start(x['_dur']):.0f}s")
        return

    def work(s):
        dst = os.path.join(OUT_DIR, s["id"] + ".mp3")
        if not os.path.exists(dst):
            make_clip(s["_full"], dst, clip_start(s["_dur"]))
        return {k: v for k, v in s.items() if not k.startswith("_")}

    songs, errors = [], []
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(work, it): it for it in found}
        for i, fut in enumerate(as_completed(futs), 1):
            try:
                songs.append(fut.result())
            except Exception as e:  # noqa: BLE001
                errors.append({"src": futs[fut]["src"], "error": str(e)})
            if i % 100 == 0 or i == len(found):
                print(f"  {i}/{len(found)}  ({time.time() - t0:.0f}s, errores: {len(errors)})", flush=True)

    # fuera los clips que ya no se usan (recortes viejos o canciones quitadas)
    keep_ids = {s["id"] for s in songs}
    removed = 0
    for fn in os.listdir(OUT_DIR):
        if fn.endswith(".mp3") and fn[:-4] not in keep_ids:
            os.remove(os.path.join(OUT_DIR, fn))
            removed += 1
    print(f"Clips viejos borrados: {removed}", flush=True)

    songs.sort(key=lambda s: s["src"].lower())
    with open(MANIFEST, "w", encoding="utf-8") as f:
        json.dump({"clipSeconds": CLIP_SECONDS, "clipStart": CLIP_START, "songs": songs}, f, ensure_ascii=False, indent=0)
    with open(os.path.join(ROOT, "tools", "clips_errors.json"), "w", encoding="utf-8") as f:
        json.dump(errors, f, ensure_ascii=False, indent=1)
    print(f"Listo: {len(songs)} clips, {len(errors)} errores. Catálogo: {MANIFEST}", flush=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
