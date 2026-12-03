"""Consulta el ranking de uso de palabras en español (lista de frecuencia de subtítulos, 50k formas).

Uso:  python -I tools/freq.py palabra1 palabra2 ...
Imprime: palabra  ranking  (o "—" si no está entre las 50.000 más usadas)
Ranking bajo = palabra muy común.  Guía orientativa:
  <= 8000   -> común (candidata a fácil)
  4000-25000 -> normal
  > 20000 o ausente -> difícil
"""
import sys, unicodedata, os

HERE = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(HERE, "freq", "es_50k.txt")


def strip(s):
    return "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn" or c == "̃")


def load():
    exact, loose = {}, {}
    with open(PATH, encoding="utf-8") as f:
        for i, line in enumerate(f, 1):
            w = line.split(" ", 1)[0].strip().lower()
            exact.setdefault(w, i)
            loose.setdefault(strip(w), i)
    return exact, loose


def rank(word, exact=None, loose=None):
    if exact is None:
        exact, loose = load()
    w = word.lower()
    if w in exact:
        return exact[w]
    return loose.get(strip(w))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    exact, loose = load()
    for w in sys.argv[1:]:
        r = rank(w, exact, loose)
        print(f"{w}\t{r if r else '—'}")
