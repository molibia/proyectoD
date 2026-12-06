#!/usr/bin/env python3
"""Sincroniza contenido/metodologia.md con el Google Doc "metodología".

Cada encabezado 2 ("## ") del Doc es una burbuja de metodologia.html y lo que
tiene debajo es el contenido de su tarjeta. Se conserva el formato del Doc
(negritas, cursivas, enlaces) y sus imágenes. Lo que no está bajo un
encabezado 2 se ignora.

Las imágenes vienen incrustadas en el export del Doc; se guardan en
imagenes/metodologia/ con el nombre de su sección (contacto-1.png, ...). Esa
carpeta la maneja este script: lo que ya no está en el Doc se borra. El export
achica las imágenes (~602 px de ancho).

El Doc es la fuente de verdad: metodologia.md se reescribe entero en cada
sync, así que las correcciones se hacen en el Doc, no en el .md.

El Doc debe estar compartido como "cualquier persona con el enlace".

Uso:  python3 scripts/sync_metodologia.py [--dry-run]
"""

import base64
import os
import re
import sys
import unicodedata
import urllib.request
from pathlib import Path

DOC_ID = os.environ.get("DOC_ID_METODOLOGIA", "1SkevfYE2qg5MiKFQB3dBECEPkgnl0Haw5f_zjkiJiZ8")
EXPORT_URL = f"https://docs.google.com/document/d/{DOC_ID}/export?format=md"

RAIZ = Path(__file__).resolve().parent.parent
MD = RAIZ / "contenido" / "metodologia.md"
IMGS = RAIZ / "imagenes" / "metodologia"

RE_DEF_IMG = re.compile(r"^\[(image\d+)\]:\s*<data:image/([\w.+-]+);base64,([^>]+)>\s*$")
RE_REF_IMG = re.compile(r"!\[([^\]]*)\]\[(image\d+)\]")
EXT = {"jpeg": ".jpg", "jpg": ".jpg", "png": ".png", "gif": ".gif", "webp": ".webp"}


def descargar() -> str:
    req = urllib.request.Request(EXPORT_URL, headers={"User-Agent": "sync-metodologia"})
    with urllib.request.urlopen(req, timeout=120) as r:
        if "markdown" not in r.headers.get("Content-Type", ""):
            sys.exit(
                "El Doc no se pudo exportar como Markdown. "
                "¿Sigue compartido como 'cualquier persona con el enlace'?"
            )
        return r.read().decode("utf-8")


def slug(texto: str) -> str:
    texto = unicodedata.normalize("NFD", texto.lower())
    texto = "".join(c for c in texto if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]+", "-", texto).strip("-") or "seccion"


def limpiar_titulo(texto: str) -> str:
    texto = re.sub(r"\\(.)", r"\1", texto).replace("**", "").replace("*", "")
    return re.sub(r"\s+", " ", texto).strip()


def procesar(doc: str):
    """Devuelve (secciones, imagenes): secciones = [(título, cuerpo markdown)],
    imagenes = {nombre de archivo: bytes}."""
    datos = {}  # image1 -> (tipo, base64)
    lineas = []
    for linea in doc.splitlines():
        m = RE_DEF_IMG.match(linea)
        if m:
            datos[m.group(1)] = (m.group(2).lower(), m.group(3))
        else:
            lineas.append(linea)

    secciones, actual = [], None
    for linea in lineas:
        if re.match(r"^#{1,2} ", linea):
            actual = None
            if linea.startswith("## ") and (titulo := limpiar_titulo(linea[3:])):
                actual = [titulo, []]
                secciones.append(actual)
            continue
        if actual is not None:
            actual[1].append(linea.rstrip())

    imagenes, salida = {}, []
    for titulo, cuerpo in secciones:
        n = 0

        def poner_imagen(m):
            nonlocal n
            tipo, b64 = datos.get(m.group(2), (None, None))
            if b64 is None:
                return ""
            n += 1
            nombre = f"{slug(titulo)}-{n}{EXT.get(tipo, '.' + tipo)}"
            imagenes[nombre] = base64.b64decode(b64)
            alt = m.group(1) or titulo
            # ruta relativa a metodologia.html, que es donde se muestra
            return f"![{alt}](imagenes/metodologia/{nombre})"

        texto = RE_REF_IMG.sub(poner_imagen, "\n".join(cuerpo))
        texto = re.sub(r"\n{3,}", "\n\n", texto).strip()
        salida.append((titulo, texto))
    return salida, imagenes


def main():
    dry = "--dry-run" in sys.argv
    secciones, imagenes = procesar(descargar())
    if not secciones:
        sys.exit("El Doc no tiene encabezados 2 ('## '); no se toca metodologia.md.")

    bloques = ["# Metodología"]
    for titulo, cuerpo in secciones:
        n_img = cuerpo.count("](imagenes/metodologia/")
        print(f"· {titulo}" + (f" ({n_img} imagen(es))" if n_img else ""))
        bloques.append(f"## {titulo}\n\n{cuerpo}".rstrip())
    nuevo = "\n\n".join(bloques) + "\n"

    # Imágenes: escribir las nuevas o cambiadas y borrar las que ya no están.
    cambios = 0
    if not dry:
        IMGS.mkdir(parents=True, exist_ok=True)
    for nombre, datos in imagenes.items():
        ruta = IMGS / nombre
        if not ruta.exists() or ruta.read_bytes() != datos:
            print(f"+ imagenes/metodologia/{nombre}")
            cambios += 1
            if not dry:
                ruta.write_bytes(datos)
    if IMGS.exists():
        for ruta in sorted(IMGS.iterdir()):
            if ruta.is_file() and ruta.name not in imagenes:
                print(f"- imagenes/metodologia/{ruta.name}")
                cambios += 1
                if not dry:
                    ruta.unlink()

    actual = MD.read_text(encoding="utf-8") if MD.exists() else ""
    if nuevo == actual and not cambios:
        print("metodologia.md ya está al día.")
    elif dry:
        print("metodologia.md o sus imágenes cambiarían (dry run).")
    else:
        MD.write_text(nuevo, encoding="utf-8")
        print("metodologia.md actualizado.")


if __name__ == "__main__":
    main()
