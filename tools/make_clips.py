"""Recorta los primeros 15 s de cada canción de E:\\ y genera el catálogo para la app.

- Los originales NO se tocan: los clips se escriben en app/clips/<id>.mp3
- Se quita el silencio inicial, se normaliza el volumen y se hace un pequeño fade-out.
- El título/artista se saca del nombre de archivo ("Artista - Título.mp3");
  si el nombre no trae artista se usa la carpeta (Artistas\\X, Reguetón\\X...) o la etiqueta ID3.
- Se puede relanzar: los clips ya hechos se saltan (útil si añades canciones nuevas).

Uso: python -I tools/make_clips.py [ORIGEN=E:\\] [--workers 16]
"""
import hashlib
import json
import os
import re
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "app", "clips")
MANIFEST = os.path.join(ROOT, "app", "data", "songs.json")
EXTS = {".mp3", ".wav", ".mp4", ".m4a", ".flac", ".ogg", ".wma", ".aac", ".opus"}
CLIP_SECONDS = 15

# Carpetas cuyo primer subnivel es el nombre del artista
ARTIST_PARENT = {"artistas", "reguetón", "regueton"}
# Carpetas que son directamente un artista
ARTIST_FOLDERS = {"el último de la fila": "El Último de la Fila", "beret": "Beret"}
# Carpetas en las que el subnivel es una subcategoría útil para filtrar
SUBCATEGORY_PARENT = {"colecciones", "bandas sonoras"}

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
    pieces = [p for p in pieces if not re.fullmatch(r"\d{1,3}\.?", p)]
    artist, title = "", stem
    if len(pieces) >= 2:
        artist, title = pieces[0], " - ".join(pieces[1:])
    elif pieces:
        title = pieces[0]
    # "03. Título" / "03 Título"
    title = re.sub(r"^\d{1,3}[.)]\s*", "", title).strip()
    if not artist:
        top = parts[0].lower() if len(parts) > 1 else ""
        if top in ARTIST_PARENT and len(parts) > 2 and parts[1].lower() not in ("varios", "various"):
            artist = parts[1]
        elif top in ARTIST_FOLDERS:
            artist = ARTIST_FOLDERS[top]
        elif tag_artist and not re.search(r"www|\.com|unknown|desconocid|track|various|varios", tag_artist, re.I):
            artist = tag_artist.strip()
    category = parts[0] if len(parts) > 1 else "Sueltas"
    if category.lower() in SUBCATEGORY_PARENT and len(parts) > 2:
        category = f"{parts[0]} / {parts[1]}"
    return title, artist, category


def probe_artist(path):
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format_tags=artist", "-of", "default=nw=1:nk=1", path],
            capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
        return out.stdout.strip().splitlines()[0] if out.stdout.strip() else ""
    except Exception:
        return ""


def make_clip(src, dst):
    try:
        _make_clip(src, dst, trim_silence=True)
    except RuntimeError:
        # intros muy suaves: sin quitar silencio
        _make_clip(src, dst, trim_silence=False)


def _make_clip(src, dst, trim_silence):
    af = ("silenceremove=start_periods=1:start_duration=0.05:start_threshold=-45dB," if trim_silence else "") + (
          f"atrim=end={CLIP_SECONDS},afade=t=out:st={CLIP_SECONDS - 0.8}:d=0.8,"
          "loudnorm=I=-16:TP=-1.5:LRA=11")
    tmp = dst + ".part.mp3"
    cmd = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-t", "60", "-i", src,
           "-vn", "-map_metadata", "-1", "-af", af, "-t", str(CLIP_SECONDS),
           "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "96k", tmp]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=180)
    if r.returncode != 0 or not os.path.exists(tmp) or os.path.getsize(tmp) < 10_000:
        if os.path.exists(tmp):
            os.remove(tmp)
        raise RuntimeError(r.stderr.strip()[-300:] or "clip vacío")
    os.replace(tmp, dst)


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

    def work(item):
        full, rel = item
        cid = hashlib.sha1(rel.lower().encode("utf-8")).hexdigest()[:10]
        dst = os.path.join(OUT_DIR, cid + ".mp3")
        if not os.path.exists(dst):
            make_clip(full, dst)
        stem_has_artist = re.search(r"\s[-–—]\s", os.path.splitext(os.path.basename(rel))[0])
        tag_artist = "" if stem_has_artist else probe_artist(full)
        title, artist, category = parse_name(rel, tag_artist)
        return {"id": cid, "t": title, "a": artist, "c": category, "src": rel}

    songs, errors = [], []
    t0 = time.time()
    with ThreadPoolExecutor(max_workers=workers) as ex:
        futs = {ex.submit(work, it): it for it in files}
        for i, fut in enumerate(as_completed(futs), 1):
            try:
                songs.append(fut.result())
            except Exception as e:  # noqa: BLE001
                errors.append({"src": futs[fut][1], "error": str(e)})
            if i % 100 == 0 or i == len(files):
                print(f"  {i}/{len(files)}  ({time.time() - t0:.0f}s, errores: {len(errors)})", flush=True)

    songs.sort(key=lambda s: s["src"].lower())
    with open(MANIFEST, "w", encoding="utf-8") as f:
        json.dump({"clipSeconds": CLIP_SECONDS, "songs": songs}, f, ensure_ascii=False, indent=0)
    with open(os.path.join(ROOT, "tools", "clips_errors.json"), "w", encoding="utf-8") as f:
        json.dump(errors, f, ensure_ascii=False, indent=1)
    print(f"Listo: {len(songs)} clips, {len(errors)} errores. Catálogo: {MANIFEST}", flush=True)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
