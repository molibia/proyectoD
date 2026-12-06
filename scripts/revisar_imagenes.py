#!/usr/bin/env python3
"""Revisa qué imágenes de referentes siguen siendo la copia achicada del Google Doc.

Primero baja de la carpeta de Drive REFERENTES/imagenes los originales que
falten. Después compara cada imagen de contenido/referentes.md con la que trae
el Doc: si son idénticas, todavía falta subir el original. Si ya subiste el original con otra
extensión (p. ej. marz18.jpg junto a marz18.png), cambia el enlace en
referentes.md y borra la copia del Doc. Actualiza contenido/imagenes-pendientes.md.

Uso:  python3 scripts/revisar_imagenes.py [--dry-run]
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from sync_referentes import avisar, descargar, revisar, traer_originales  # noqa: E402

if __name__ == "__main__":
    dry = "--dry-run" in sys.argv
    doc = descargar()
    traer_originales(doc, dry)
    avisar(revisar(doc, dry))
