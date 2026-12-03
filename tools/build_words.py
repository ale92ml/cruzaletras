"""Fusiona y valida el banco de palabras (tools/words/*.json) y lo copia a app/data/.

Uso: python -I tools/build_words.py
- rosco_*.json  -> app/data/rosco.json   {"letters": {"A": [{"w","d","lvl","s"}...]}}  (lvl 1 fácil, 2 normal, 3 difícil, 4 rarísima)
- pistas.json   -> app/data/pistas.json
- memoria.json  -> app/data/memoria.json
Avisa de: regla de la letra, repetidas, respuesta dentro de la definición, conteos por nivel.
Para editar palabras: cambia los archivos de tools/words/ y vuelve a ejecutar este script.
"""
import glob
import json
import os
import statistics
import sys
import unicodedata

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "tools", "words")
OUT = os.path.join(ROOT, "app", "data")
sys.path.insert(0, os.path.join(ROOT, "tools"))
from freq import load as load_freq, rank  # noqa: E402

LETTERS = list("ABCDEFGHIJLMNÑOPQRSTUVXYZ")
CONTAINS = set("ÑQXY")


def norm(s):
    s = s.lower().replace("ñ", "\x01")
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")
    return s.replace("\x01", "ñ")


def fits(letter, word):
    w = norm(word)
    l = norm(letter)
    return l in w if letter in CONTAINS else w.startswith(l)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    letters = {}
    for path in sorted(glob.glob(os.path.join(SRC, "rosco_*.json"))):
        with open(path, encoding="utf-8") as f:
            for k, v in json.load(f).items():
                letters.setdefault(unicodedata.normalize("NFC", k).upper(), []).extend(v)

    problems = []
    seen = {}
    try:
        exact, loose = load_freq()
    except FileNotFoundError:
        exact = loose = None  # sin lista de frecuencias: no se calculan rankings
    ranks = {1: [], 2: [], 3: [], 4: []}
    for L in LETTERS:
        entries = letters.get(L, [])
        if not entries:
            problems.append(f"{L}: SIN PALABRAS")
        for e in entries:
            e["w"] = unicodedata.normalize("NFC", e["w"].strip().lower())
            e["s"] = [unicodedata.normalize("NFC", x.strip().lower()) for x in e.get("s", []) if x.strip()]
            e["s"] = [x for x in dict.fromkeys(e["s"]) if x != e["w"]]
            w = e["w"]
            if not fits(L, w):
                problems.append(f"{L}: '{w}' no cumple la regla de la letra")
            bad_s = [x for x in e["s"] if not fits(L, x)]
            if bad_s:
                problems.append(f"{L}: '{w}' sinónimos fuera de regla {bad_s} (eliminados)")
                e["s"] = [x for x in e["s"] if fits(L, x)]
            if " " in w or "-" in w:
                problems.append(f"{L}: '{w}' tiene espacios/guiones")
            key = (L, norm(w))
            if key in seen:
                problems.append(f"{L}: '{w}' repetida en la misma letra")
            seen[key] = L
            d = norm(e["d"])
            stem = norm(w)[: max(5, len(w) - 2)] if len(w) >= 5 else norm(w)
            if f" {norm(w)} " in f" {d} " or (len(w) >= 6 and stem in d):
                problems.append(f"{L}: '{w}' aparece en su definición: {e['d']}")
            r = rank(w, exact, loose) if exact is not None else None
            ranks.setdefault(e.get("lvl", 2), []).append(r or 60000)
        bad_lvl = [e["w"] for e in entries if e.get("lvl") not in (1, 2, 3, 4)]
        if bad_lvl:
            problems.append(f"{L}: nivel no válido en {bad_lvl}")
        counts = {lv: sum(1 for e in entries if e.get("lvl") == lv) for lv in (1, 2, 3, 4)}
        # cada letra necesita al menos 2 de cada nivel (una por jugador) para cualquier dificultad
        if min(counts.values()) < 2:
            problems.append(f"{L}: pocas palabras por nivel {counts}")

    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "rosco.json"), "w", encoding="utf-8") as f:
        json.dump({"letters": {L: letters.get(L, []) for L in LETTERS}}, f, ensure_ascii=False, separators=(",", ":"))

    with open(os.path.join(SRC, "pistas.json"), encoding="utf-8") as f:
        pistas = json.load(f)
    pal = list(dict.fromkeys(unicodedata.normalize("NFC", p.strip().lower()) for p in pistas["palabras"]))
    with open(os.path.join(OUT, "pistas.json"), "w", encoding="utf-8") as f:
        json.dump({"palabras": pal}, f, ensure_ascii=False, separators=(",", ":"))

    with open(os.path.join(SRC, "memoria.json"), encoding="utf-8") as f:
        mem = json.load(f)
    for t in mem["temas"]:
        t["palabras"] = list(dict.fromkeys(unicodedata.normalize("NFC", p.strip().lower()) for p in t["palabras"]))
        if len(t["palabras"]) < 9:
            problems.append(f"Memoria '{t['tema']}': menos de 9 palabras")
    with open(os.path.join(OUT, "memoria.json"), "w", encoding="utf-8") as f:
        json.dump(mem, f, ensure_ascii=False, separators=(",", ":"))

    total = sum(len(v) for v in letters.values())
    print(f"Rosco: {total} palabras en {len(letters)} letras")
    for lv, name in ((1, "fácil"), (2, "normal"), (3, "difícil"), (4, "rarísima")):
        rs = ranks.get(lv, [])
        if rs:
            print(f"  {name:8s}: {len(rs):4d} palabras · ranking de uso mediano {int(statistics.median(rs))}"
                  f" · fuera del top-50k: {sum(1 for r in rs if r >= 60000)}")
    print(f"Dos pistas: {len(pal)} palabras · Memoria: {len(mem['temas'])} temas")
    print(f"Avisos: {len(problems)}")
    for p in problems:
        print("  -", p)


if __name__ == "__main__":
    main()
