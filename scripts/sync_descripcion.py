#!/usr/bin/env python3
"""Sincroniza contenido/descripcion.md con el Google Doc "Descripcion".

Es el texto de la tarjeta que se abre en la portada (index.html) desde la zona
"Proyecto". Se conserva el formato del Doc (negritas, cursivas, enlaces); las
imágenes se ignoran.

El Doc es la fuente de verdad: descripcion.md se reescribe entero en cada
sync, así que las correcciones se hacen en el Doc, no en el .md.

El Doc debe estar compartido como "cualquier persona con el enlace".

Uso:  python3 scripts/sync_descripcion.py [--dry-run]
"""

import os
import re
import sys
import urllib.request
from pathlib import Path

DOC_ID = os.environ.get("DOC_ID_DESCRIPCION", "1UIp-zMsRGJBzaUKWCq7dO5hlocL6wE8hyEOZ5pfaP60")
EXPORT_URL = f"https://docs.google.com/document/d/{DOC_ID}/export?format=md"

RAIZ = Path(__file__).resolve().parent.parent
MD = RAIZ / "contenido" / "descripcion.md"

RE_DEF_IMG = re.compile(r"^\[image\d+\]:\s*<data:image/.*$")
RE_IMG = re.compile(r"!\[[^\]]*\](\[[^\]]*\]|\([^)]*\))")


def descargar() -> str:
    req = urllib.request.Request(EXPORT_URL, headers={"User-Agent": "sync-descripcion"})
    with urllib.request.urlopen(req, timeout=120) as r:
        if "markdown" not in r.headers.get("Content-Type", ""):
            sys.exit(
                "El Doc no se pudo exportar como Markdown. "
                "¿Sigue compartido como 'cualquier persona con el enlace'?"
            )
        return r.read().decode("utf-8")


def limpiar(doc: str) -> str:
    lineas = [l.rstrip() for l in doc.splitlines() if not RE_DEF_IMG.match(l)]
    texto = RE_IMG.sub("", "\n".join(lineas))
    return re.sub(r"\n{3,}", "\n\n", texto).strip() + "\n"


def main():
    dry = "--dry-run" in sys.argv
    nuevo = limpiar(descargar())
    if not nuevo.strip():
        sys.exit("El Doc está vacío; no se toca descripcion.md.")
    actual = MD.read_text(encoding="utf-8") if MD.exists() else ""
    if nuevo == actual:
        print("descripcion.md ya está al día.")
    elif dry:
        print("descripcion.md cambiaría (dry run).")
    else:
        MD.write_text(nuevo, encoding="utf-8")
        print("descripcion.md actualizado.")


if __name__ == "__main__":
    main()
