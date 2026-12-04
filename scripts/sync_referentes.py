#!/usr/bin/env python3
"""Sincroniza contenido/referentes.md con el Google Doc de referentes.

Descarga el Doc exportado como Markdown (las imágenes vienen embebidas en
base64), busca las secciones que tienen un nombre de archivo de imagen
(p. ej. "torrent35.jpg") y agrega al final de referentes.md las que todavía no
están, guardando su imagen en imagenes/referentes/.

El export del Doc achica las imágenes (~602 px). Si en imagenes/referentes/ ya
hay un archivo con el mismo nombre (p. ej. el original en alta resolución subido
a mano), se usa ese archivo y no se sobrescribe con el del Doc.

Las entradas que ya existen en el .md NO se modifican, para no pisar las
correcciones hechas a mano. Para rehacer una entrada, bórrala del .md (y su
imagen) y vuelve a correr el script.

Uso:  python3 scripts/sync_referentes.py [--dry-run]
"""

import base64
import os
import re
import sys
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

DOC_ID = os.environ.get("DOC_ID", "1IanvUpH2ZdVfKeIRI0DPBFfOE0LND5OIgGLkUMoFvns")
EXPORT_URL = f"https://docs.google.com/document/d/{DOC_ID}/export?format=md"

RAIZ = Path(__file__).resolve().parent.parent
MD = RAIZ / "contenido" / "referentes.md"
IMGS = RAIZ / "imagenes" / "referentes"
PENDIENTES = RAIZ / "contenido" / "imagenes-pendientes.md"

RE_DEF_IMG = re.compile(r"^\[(image\d+)\]:\s*<data:image/([\w.+-]+);base64,([^>]+)>\s*$")
EXT = {"jpeg": ".jpg", "png": ".png", "gif": ".gif", "webp": ".webp"}
RE_ENTRADA = re.compile(r"!\[([^\]]*)\]\(\.\./imagenes/referentes/([^)\s]+)\)")
RE_REF_IMG = re.compile(r"!\[[^\]]*\]\[(image\d+)\]")
# Acepta errores de tipeo: extensiones repetidas ("loran45.png.png") y espacios
# dentro del nombre ("biblio 39.jpeg").
RE_ARCHIVO = re.compile(r"^\s*([\w-]+(?:[ \t]+[\w-]+)*)[ \t]*((?:\.(?:jpe?g|png|gif|webp))+)\s*$", re.I)


def nombre_archivo(m: re.Match) -> str:
    """'biblio 39.jpeg.jpeg' -> 'biblio39.jpeg' (sin espacios, última extensión)."""
    return re.sub(r"\s+", "", m.group(1)) + "." + m.group(2).rsplit(".", 1)[1]
RE_ESCAPE = re.compile(r"\\([\\`*_{}\[\]()#+\-.!:~<>|&\"'=])")
RE_LINK = re.compile(r"\[([^\]]*)\]\(([^)\s]+)\)")


def descargar() -> str:
    req = urllib.request.Request(EXPORT_URL, headers={"User-Agent": "sync-referentes"})
    with urllib.request.urlopen(req, timeout=120) as r:
        if "markdown" not in r.headers.get("Content-Type", ""):
            sys.exit(
                "El Doc no se pudo exportar como Markdown. "
                "¿Sigue compartido como 'cualquier persona con el enlace'?"
            )
        return r.read().decode("utf-8")


def locales(archivo: str):
    """Imágenes en imagenes/referentes con el mismo nombre que 'archivo' (sin
    importar la extensión ni mayúsculas)."""
    stem = Path(archivo).stem.lower()
    return [
        p for p in sorted(IMGS.iterdir())
        if p.stem.lower() == stem and p.suffix.lower() in {".jpg", ".jpeg", ".png", ".gif", ".webp"}
    ]


def local(archivo: str):
    return next(iter(locales(archivo)), None)


def limpiar(texto: str) -> str:
    """Quita escapes y negritas del export y acorta los enlaces a su dominio."""
    texto = RE_ESCAPE.sub(r"\1", texto).replace("**", "").strip()

    def link(m):
        etiqueta, url = m.group(1).strip(), m.group(2)
        if etiqueta.startswith("http") or not etiqueta:
            etiqueta = urlparse(url).netloc.removeprefix("www.") or url
        return f"[{etiqueta}]({url})"

    texto = RE_LINK.sub(link, texto)
    # "[[dominio](url)]" -> "[dominio](url)"
    texto = re.sub(r"\[(\[[^\]]*\]\([^)]*\))\]", r"\1", texto)
    return re.sub(r"\s+", " ", texto).strip()


def secciones(md: str):
    """Devuelve (título, [líneas]) por cada '## ' con texto propio.

    Los '## ' vacíos o que solo contienen una imagen se juntan con la sección
    anterior (el Doc a veces tiene encabezados vacíos entre medio).
    """
    actual = None
    for linea in md.splitlines():
        if linea.startswith("## "):
            titulo = limpiar(RE_REF_IMG.sub("", linea[3:]))
            if titulo:
                if actual:
                    yield actual
                actual = (titulo, [])
                continue
            linea = linea[3:]
        if actual:
            actual[1].append(linea)
    if actual:
        yield actual


def leer_doc(doc: str):
    """Devuelve las secciones del Doc como (título, archivo, tipo, base64, texto).

    'archivo' es el nombre escrito en el Doc (ya limpio); tipo/base64 son None si
    la sección no trae imagen.
    """
    imagenes, lineas = {}, []
    for linea in doc.splitlines():
        m = RE_DEF_IMG.match(linea)
        if m:
            imagenes[m.group(1)] = (m.group(2), m.group(3))
        else:
            lineas.append(linea)

    for titulo, cuerpo in secciones("\n".join(lineas)):
        texto = "\n".join(cuerpo)
        archivo = next((nombre_archivo(m) for l in cuerpo if (m := RE_ARCHIVO.match(l))), None)
        if not archivo:
            continue
        ref = RE_REF_IMG.search(texto)
        tipo, b64 = imagenes.get(ref.group(1), (None, None)) if ref else (None, None)
        yield titulo, archivo, tipo, b64, texto


def revisar(doc: str, dry: bool = False):
    """Busca en referentes.md las imágenes que siguen siendo la copia achicada del Doc.

    Si junto a una de ellas ya está el original (mismo nombre, otra extensión),
    cambia el enlace al original y borra la copia. Las que siguen pendientes se
    listan en contenido/imagenes-pendientes.md. Devuelve [(título, archivo)].
    """
    del_doc = {
        Path(archivo).stem.lower(): base64.b64decode(b64)
        for _, archivo, _, b64, _ in leer_doc(doc) if b64
    }
    md = MD.read_text(encoding="utf-8")
    pendientes = []
    for titulo, nombre in RE_ENTRADA.findall(md):
        ruta = IMGS / nombre
        copia = del_doc.get(ruta.stem.lower())
        if copia is None or not ruta.exists() or ruta.read_bytes() != copia:
            continue  # no viene del Doc: es un original
        otro = next((p for p in locales(nombre) if p != ruta), None)
        if otro:
            print(f"✓ {titulo}: se usa el original {otro.name} en lugar de {ruta.name}")
            if not dry:
                md = md.replace(f"imagenes/referentes/{ruta.name})", f"imagenes/referentes/{otro.name})")
                ruta.unlink()
        else:
            pendientes.append((titulo, ruta.name))

    if not dry:
        MD.write_text(md, encoding="utf-8")
        texto = [
            "# Imágenes pendientes",
            "",
            "Estas imágenes se sacaron temporalmente del Google Doc, que las achica "
            "(~602 px de ancho), y por eso se ven borrosas. Sube el original en alta "
            "resolución a `imagenes/referentes/` con el mismo nombre (la extensión puede "
            "ser otra) y corre `python3 scripts/revisar_imagenes.py`, o vuelve a correr la action.",
            "",
        ]
        texto += [f"- [ ] **{t}**: `{n}`" for t, n in pendientes] or ["No hay imágenes pendientes."]
        PENDIENTES.write_text("\n".join(texto) + "\n", encoding="utf-8")
    return pendientes


def avisar(pendientes):
    if not pendientes:
        print("No hay imágenes pendientes.")
        return
    print(f"{len(pendientes)} imagen(es) sin original (se usa la copia del Doc):")
    for titulo, nombre in pendientes:
        print(f"  - {nombre}  ({titulo})")
        if os.environ.get("GITHUB_ACTIONS") == "true":
            # Aparece como advertencia amarilla en la página de la action.
            print(f"::warning title=Imagen pendiente::{nombre} ({titulo}) se sacó del Doc; "
                  f"sube el original a imagenes/referentes/")


def main():
    dry = "--dry-run" in sys.argv
    doc = descargar()

    actual = MD.read_text(encoding="utf-8")
    existentes = {Path(n).stem.lower() for _, n in RE_ENTRADA.findall(actual)}

    nuevas = []
    for titulo, archivo, tipo, b64, texto in leer_doc(doc):
        if Path(archivo).stem.lower() in existentes:
            continue
        original = local(archivo)
        if not original and not b64:
            print(f"! '{titulo}' ({archivo}) no tiene imagen en el Doc; se omite.")
            continue

        parrafos = []
        for bloque in re.split(r"\n\s*\n|  \n", RE_REF_IMG.sub("", texto)):
            bloque = "\n".join(l for l in bloque.splitlines() if not RE_ARCHIVO.match(l))
            if (p := limpiar(bloque)):
                parrafos.append(p)

        if original:
            # Ya hay una imagen con ese nombre en imagenes/referentes (el original
            # en alta resolución): se usa esa y no la copia achicada del Doc.
            archivo, b64 = original.name, None
        else:
            # La extensión sale del tipo real de la imagen, no del nombre escrito en el Doc.
            archivo = Path(archivo).stem + EXT.get(tipo.lower(), Path(archivo).suffix)
        nuevas.append((titulo, archivo, b64, parrafos))
        existentes.add(Path(archivo).stem.lower())

    bloques = []
    for titulo, archivo, b64, parrafos in nuevas:
        print(f"+ {titulo} ({archivo}{', imagen local' if b64 is None else ', imagen del Doc'})")
        bloques.append(
            "\n\n".join(
                [f"## {titulo}", f"![{titulo}](../imagenes/referentes/{archivo})", *parrafos]
            )
        )
        if not dry and b64 is not None:
            (IMGS / archivo).write_bytes(base64.b64decode(b64))

    if bloques and not dry:
        MD.write_text(actual.rstrip("\n") + "\n\n" + "\n\n".join(bloques) + "\n", encoding="utf-8")
    print(f"{len(nuevas) or 'No hay'} referente(s) nuevo(s){' (dry run)' if dry else ''}.")

    print()
    avisar(revisar(doc, dry))


if __name__ == "__main__":
    main()
