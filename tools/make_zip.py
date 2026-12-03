"""Empaqueta los clips en canciones.zip para cargarlos en el móvil (Ajustes → Canciones).

Uso: python -I tools/make_zip.py      ->  canciones.zip en la carpeta del proyecto
Sin compresión (los mp3 ya están comprimidos): así el móvil lo lee rápido y por trozos.
"""
import json
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CATALOG = os.path.join(ROOT, "app", "data", "songs.json")
CLIPS = os.path.join(ROOT, "app", "clips")
OUT = os.path.join(ROOT, "canciones.zip")


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    with open(CATALOG, encoding="utf-8") as f:
        cat = json.load(f)
    songs = [s for s in cat["songs"] if os.path.exists(os.path.join(CLIPS, s["id"] + ".mp3"))]
    slim = {"clipSeconds": cat.get("clipSeconds", 15),
            "songs": [{"id": s["id"], "t": s["t"], "a": s["a"], "c": s["c"]} for s in songs]}
    tmp = OUT + ".part"
    with zipfile.ZipFile(tmp, "w", compression=zipfile.ZIP_STORED, allowZip64=False) as z:
        z.writestr("songs.json", json.dumps(slim, ensure_ascii=False))
        for i, s in enumerate(songs, 1):
            z.write(os.path.join(CLIPS, s["id"] + ".mp3"), f"clips/{s['id']}.mp3")
            if i % 500 == 0:
                print(f"  {i}/{len(songs)}", flush=True)
    os.replace(tmp, OUT)
    print(f"Listo: {OUT} ({os.path.getsize(OUT) / 1e6:.0f} MB, {len(songs)} canciones)")


if __name__ == "__main__":
    main()
