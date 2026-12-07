#!/usr/bin/env python3
"""Sincroniza contenido/referentes.md con el Google Doc de referentes.

Descarga el Doc exportado como Markdown (las imágenes vienen embebidas en
base64), busca las secciones que tienen un nombre de archivo de imagen
(p. ej. "torrent35.jpg") y agrega al final de referentes.md las que todavía no
están, guardando su imagen en imagenes/referentes/.

El export del Doc achica las imágenes (~602 px). Por eso primero se buscan los
originales en la carpeta de Drive REFERENTES/imagenes (por nombre, sin importar
la extensión) y se bajan a imagenes/referentes/. Si ahí ya hay un archivo con el
mismo nombre que no es la copia del Doc (p. ej. un original subido a mano), se
usa ese y no se toca.

Las entradas que ya existen en el .md NO se modifican, para no pisar las
correcciones hechas a mano. Para rehacer una entrada, bórrala del .md (y su
imagen) y vuelve a correr el script.

Uso:  python3 scripts/sync_referentes.py [--dry-run]
"""

import base64
import html
import os
import re
import sys
import urllib.request
from pathlib import Path
from urllib.parse import urlparse

DOC_ID = os.environ.get("DOC_ID", "1IanvUpH2ZdVfKeIRI0DPBFfOE0LND5OIgGLkUMoFvns")
EXPORT_URL = f"https://docs.google.com/document/d/{DOC_ID}/export?format=md"
# Carpeta REFERENTES/imagenes de Drive, con los originales en alta resolución.
CARPETA_ID = os.environ.get("REFERENTES_CARPETA_ID", "1F8CgfenQyUOwHTlOWpZnli5U9iEemZzt")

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

RE_DRIVE = re.compile(
    r'<a href="https://drive\.google\.com/(file/d|drive/folders)/([\w-]+)[^"]*".*?'
    r'class="flip-entry-title">([^<]*)<',
    re.S,
)
EXTS_DRIVE = {".jpg", ".jpeg", ".jfif", ".png", ".gif", ".webp", ".heic", ".tif", ".tiff"}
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


def raiz_drive(nombre: str) -> str:
    """'arakawa37.jpeg.jpg' -> 'arakawa37', 'Biblio 39.JPEG' -> 'biblio39'."""
    p = Path(nombre)
    while p.suffix.lower() in EXTS_DRIVE:
        p = p.with_suffix("")
    return re.sub(r"\s+", "", p.name).lower()


def listar_drive() -> dict:
    """{raíz del nombre: (nombre, file_id)} de las imágenes de la carpeta de Drive
    (sin subcarpetas). La carpeta tiene que estar compartida con el enlace."""
    req = urllib.request.Request(
        f"https://drive.google.com/embeddedfolderview?id={CARPETA_ID}",
        headers={"User-Agent": "sync-referentes"},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        pagina = r.read().decode("utf-8")
    if "flip-entries" not in pagina:
        raise RuntimeError("no se pudo leer; ¿sigue compartida con 'cualquier persona con el enlace'?")
    return {
        raiz_drive(nombre): (nombre, id_)
        for tipo, id_, nombre in ((t, i, html.unescape(n).strip()) for t, i, n in RE_DRIVE.findall(pagina))
        if tipo == "file/d" and Path(nombre).suffix.lower() in EXTS_DRIVE
    }


def extension(datos: bytes):
    """Extensión según el contenido real del archivo (None si no es un formato web)."""
    if datos[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if datos[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if datos[:4] == b"GIF8":
        return ".gif"
    if datos[:4] == b"RIFF" and datos[8:12] == b"WEBP":
        return ".webp"
    return None


def traer_originales(doc: str, dry: bool = False):
    """Baja de la carpeta de Drive los originales de las imágenes del Doc que en
    imagenes/referentes/ todavía no existen o siguen siendo la copia achicada.
    Se guardan con el mismo nombre; después revisar() cambia el enlace en
    referentes.md y borra la copia del Doc.

    También baja el original de las entradas que no tienen imagen en el Doc (por
    ejemplo, si la imagen quedó pegada en el título): basta con que el nombre
    de archivo de la entrada esté en la carpeta de Drive."""
    del_doc = {  # raíz del nombre -> copia del Doc (None si la entrada no tiene imagen)
        Path(archivo).stem.lower(): (base64.b64decode(b64) if b64 else None)
        for _, archivo, _, b64, _ in leer_doc(doc)
    }
    try:
        remotos = listar_drive()
    except Exception as e:  # noqa: BLE001  (sin Drive, el resto del sync sigue igual)
        print(f"! Carpeta de Drive de referentes: {e}; no se buscan originales.")
        return
    bajadas = 0
    for raiz, (nombre, file_id) in sorted(remotos.items()):
        if raiz not in del_doc:
            continue  # no está en el Doc
        copia = del_doc[raiz]
        actuales = locales(raiz + ".jpg")
        if copia is None and actuales:
            continue  # sin imagen en el Doc, pero ya está en el repo
        if any(p.read_bytes() != copia for p in actuales):
            continue  # ya hay un original en el repo
        try:
            req = urllib.request.Request(
                f"https://drive.usercontent.google.com/download?id={file_id}&export=download&confirm=t",
                headers={"User-Agent": "sync-referentes"},
            )
            with urllib.request.urlopen(req, timeout=300) as r:
                datos = r.read()
        except Exception as e:  # noqa: BLE001
            print(f"! {nombre}: no se pudo bajar de Drive ({e}); se omite.")
            continue
        ext = extension(datos)
        if ext is None:
            print(f"! {nombre}: formato no soportado en la web (usa jpg, png, gif o webp); se omite.")
            continue
        if datos == copia:
            continue
        # Se respeta el nombre que ya tiene en el repo (mayúsculas incluidas). Si la
        # extensión coincide con la de la copia del Doc, se reemplaza directamente.
        base = actuales[0].stem if actuales else raiz
        destino = next((p for p in actuales if p.suffix.lower() == ext), IMGS / (base + ext))
        print(f"↓ {nombre} (Drive) → imagenes/referentes/{destino.name}")
        bajadas += 1
        if not dry:
            destino.write_bytes(datos)
    print(f"{bajadas or 'No hay'} original(es) nuevo(s) desde Drive{' (dry run)' if dry else ''}.\n")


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
            "resolución a la carpeta de Drive `REFERENTES/imagenes` con el mismo nombre (la "
            "extensión puede ser otra) y vuelve a correr la action.",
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
                  f"sube el original a la carpeta de Drive REFERENTES/imagenes")


def main():
    dry = "--dry-run" in sys.argv
    doc = descargar()
    traer_originales(doc, dry)

    actual =MD.read_text(encoding="utf-8")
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
