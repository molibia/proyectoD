#!/usr/bin/env python3
"""Sincroniza contenido/marcoteorico.md con el Google Doc "marco-teorico".

Cada encabezado 2 ("## ") del Doc es una burbuja de marcoteorico.html y el
texto que tiene debajo, en texto plano, es lo que se despliega en su tarjeta.
Lo que no está bajo un encabezado 2 se ignora.

El Doc es la fuente de verdad: marcoteorico.md se reescribe entero en cada
sync, así que las correcciones se hacen en el Doc, no en el .md.

El Doc debe estar compartido como "cualquier persona con el enlace".

Uso:  python3 scripts/sync_marcoteorico.py [--dry-run]
"""

import os
import re
import sys
import urllib.request
from pathlib import Path

DOC_ID = os.environ.get("DOC_ID_MARCO", "1sBkQ66MPm5qJPxu1LZReuDUCOEDTUQTe0hBbmVnFjaY")
EXPORT_URL = f"https://docs.google.com/document/d/{DOC_ID}/export?format=md"

RAIZ = Path(__file__).resolve().parent.parent
MD = RAIZ / "contenido" / "marcoteorico.md"

RE_DEF_IMG = re.compile(r"^\[image\d+\]:\s*<data:image/.*$")
RE_IMG = re.compile(r"!\[[^\]]*\](\[[^\]]*\]|\([^)]*\))")
RE_LINK = re.compile(r"\[([^\]]*)\]\([^)\s]*\)")
RE_ESCAPE = re.compile(r"\\([\\`*_{}\[\]()#+\-.!:~<>|&\"'=])")


def descargar() -> str:
    req = urllib.request.Request(EXPORT_URL, headers={"User-Agent": "sync-marcoteorico"})
    with urllib.request.urlopen(req, timeout=120) as r:
        if "markdown" not in r.headers.get("Content-Type", ""):
            sys.exit(
                "El Doc no se pudo exportar como Markdown. "
                "¿Sigue compartido como 'cualquier persona con el enlace'?"
            )
        return r.read().decode("utf-8")


def plano(texto: str) -> str:
    """Quita el formato Markdown del export y deja texto plano en una línea."""
    texto = RE_IMG.sub("", texto)
    texto = RE_LINK.sub(r"\1", texto)
    texto = texto.replace("**", "").replace("__", "")
    texto = re.sub(r"(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])", r"\1", texto)  # *cursiva*
    texto = re.sub(r"(?<!\w)_(?!\s)([^_\n]+?)(?<!\s)_(?!\w)", r"\1", texto)  # _cursiva_
    texto = RE_ESCAPE.sub(r"\1", texto)
    return re.sub(r"\s+", " ", texto).strip()


def secciones(doc: str):
    """Devuelve [(título, [párrafos])] por cada '## ' del Doc."""
    resultado, actual = [], None
    for linea in doc.splitlines():
        if RE_DEF_IMG.match(linea):
            continue
        if re.match(r"^#{1,2} ", linea):
            actual = None
            if linea.startswith("## ") and (titulo := plano(linea[3:])):
                actual = (titulo, [])
                resultado.append(actual)
            continue
        if actual is not None:
            actual[1].append(linea)

    salida = []
    for titulo, lineas in resultado:
        # Párrafos separados por línea en blanco; los saltos de línea simples
        # (Shift+Enter en el Doc) se juntan en el mismo párrafo.
        parrafos = [p for b in re.split(r"\n\s*\n", "\n".join(lineas)) if (p := plano(b))]
        salida.append((titulo, parrafos))
    return salida


def main():
    dry = "--dry-run" in sys.argv
    secs = secciones(descargar())
    if not secs:
        sys.exit("El Doc no tiene encabezados 2 ('## '); no se toca marcoteorico.md.")

    bloques = ["# Marco teórico"]
    for titulo, parrafos in secs:
        print(f"· {titulo} ({len(parrafos)} párrafo(s))")
        bloques.append("\n\n".join([f"## {titulo}", *parrafos]))
    nuevo = "\n\n".join(bloques) + "\n"

    actual = MD.read_text(encoding="utf-8") if MD.exists() else ""
    if nuevo == actual:
        print("marcoteorico.md ya está al día.")
    elif dry:
        print("marcoteorico.md cambiaría (dry run).")
    else:
        MD.write_text(nuevo, encoding="utf-8")
        print("marcoteorico.md actualizado.")


if __name__ == "__main__":
    main()
