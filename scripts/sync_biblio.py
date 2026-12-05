#!/usr/bin/env python3
"""Sincroniza contenido/biblio.md con el Google Doc "Bibliografía".

Cada párrafo del Doc es una entrada. Se conservan las cursivas y los enlaces
(biblio.html muestra el .md con marked); se limpian los escapes y espacios
dobles del export de Google.

El Doc es la fuente de verdad: biblio.md se reescribe entero en cada sync,
así que las correcciones se hacen en el Doc, no en el .md.

El Doc debe estar compartido como "cualquier persona con el enlace".

Uso:  python3 scripts/sync_biblio.py [--dry-run]
"""

import os
import re
import sys
import urllib.request
from pathlib import Path

DOC_ID = os.environ.get("DOC_ID_BIBLIO", "1iDFK6nEqSwWfAkiNdTjtv773M4I6h9zzIaPjfeO4JOY")
EXPORT_URL = f"https://docs.google.com/document/d/{DOC_ID}/export?format=md"

RAIZ = Path(__file__).resolve().parent.parent
MD = RAIZ / "contenido" / "biblio.md"

CABECERA = f"""<!--
Este archivo se genera solo desde el documento de Google "Bibliografía":
https://docs.google.com/document/d/{DOC_ID}/edit

NO lo edites a mano: se reescribe entero cada vez que se corre la action
"Actualizar contenido desde Google" (scripts/sync_biblio.py).
Las correcciones se hacen en el Doc. Una entrada por párrafo.
-->

# Bibliografía"""

RE_DEF_IMG = re.compile(r"^\[image\d+\]:\s*<data:image/.*$")
RE_IMG = re.compile(r"!\[[^\]]*\](\[[^\]]*\]|\([^)]*\))")
RE_LINK = re.compile(r"\[([^\]]*)\]\(([^)\s]+)\)")
RE_ESCAPE = re.compile(r"\\([\\`_{}\[\]()#+\-.!:~<>|&\"'=])")
# Una línea que empieza como entrada nueva: "Apellido, X. (2020)" o "(s.f.)".
RE_ENTRADA = re.compile(r"^\S[^()]{0,120}\((?:[^()]*\d{4}[^()]*|s\.\s?f\.)\)")


def descargar() -> str:
    req = urllib.request.Request(EXPORT_URL, headers={"User-Agent": "sync-biblio"})
    with urllib.request.urlopen(req, timeout=120) as r:
        if "markdown" not in r.headers.get("Content-Type", ""):
            sys.exit(
                "El Doc no se pudo exportar como Markdown. "
                "¿Sigue compartido como 'cualquier persona con el enlace'?"
            )
        return r.read().decode("utf-8")


def limpiar(texto: str) -> str:
    texto = RE_IMG.sub("", texto)

    def link(m):
        etiqueta, url = RE_ESCAPE.sub(r"\1", m.group(1)).strip(), m.group(2)
        # Si la etiqueta es la misma URL, se deja como <url>.
        return f" <{url}>" if not etiqueta or etiqueta.startswith("http") else f"[{etiqueta}]({url})"

    texto = RE_LINK.sub(link, texto)
    texto = RE_ESCAPE.sub(r"\1", texto)
    texto = texto.replace("**", "")
    texto = re.sub(r"\s+", " ", texto).strip()
    # "*Título.* " y "*Poiesis,*" funcionan igual en marked; solo se arregla
    # el espacio suelto antes de signos de puntuación.
    return re.sub(r" +([,.;:])(?=\s|$)", r"\1", texto)


def entradas(doc: str):
    lineas = [l for l in doc.splitlines() if not RE_DEF_IMG.match(l)]
    resultado = []
    for bloque in re.split(r"\n\s*\n", "\n".join(lineas)):
        # Un salto de línea simple (Shift+Enter) puede separar dos entradas
        # o cortar una al medio: se separa solo si la línea siguiente parece
        # el comienzo de una entrada ("Apellido, X. (año)").
        actual = []
        for linea in bloque.splitlines():
            if actual and RE_ENTRADA.match(linea.strip()):
                resultado.append(" ".join(actual))
                actual = []
            actual.append(linea)
        resultado.append(" ".join(actual))
    return [e for e in map(limpiar, resultado) if e and not e.startswith("#")]


def main():
    dry = "--dry-run" in sys.argv
    lista = entradas(descargar())
    if not lista:
        sys.exit("El Doc no tiene entradas; no se toca biblio.md.")

    nuevo = "\n\n".join([CABECERA, *lista]) + "\n"
    actual = MD.read_text(encoding="utf-8") if MD.exists() else ""
    print(f"{len(lista)} entrada(s) en el Doc.")
    if nuevo == actual:
        print("biblio.md ya está al día.")
    elif dry:
        print("biblio.md cambiaría (dry run).")
    else:
        MD.write_text(nuevo, encoding="utf-8")
        print("biblio.md actualizado.")


if __name__ == "__main__":
    main()
