#!/usr/bin/env python3
"""Crea typos/moe-alineada.otf y typos/moe-bold-alineada.otf a partir de
typos/moe.otf y typos/moe-bold.otf.

Moe está dibujada a mano y cada letra quedó a una altura distinta (la base de
la «a» está en 330 unidades, la de la «x» en 21). Este script mueve cada glyph
solo en vertical para que todas se apoyen en un mismo renglón. No cambia la
forma ni el ancho de ninguna letra.

- Minúsculas, mayúsculas, números y la mayoría de los signos: su base va al renglón.
- Letras con trazo hacia abajo (g p q y Q): su parte de arriba va a la altura
  de las demás, así la cola sigue bajando del renglón.
- j: su punto queda a la altura del punto de la i.
- Signos que flotan (- + = ~ comillas): se centran a media altura de las minúsculas.

El renglón se pone en la mediana de las bases actuales, para que el texto no
cambie de posición en la página.

Uso:  python3 scripts/alinear_moe.py                     (las dos)
      python3 scripts/alinear_moe.py origen.otf destino.otf
Necesita fontTools:  pip install fonttools
"""

import statistics
import sys
from pathlib import Path

from fontTools.ttLib import TTFont

RAIZ = Path(__file__).resolve().parent.parent
PARES = [
    (RAIZ / "typos" / "moe.otf", RAIZ / "typos" / "moe-alineada.otf"),
    (RAIZ / "typos" / "moe-bold.otf", RAIZ / "typos" / "moe-bold-alineada.otf"),
]
# Nombres internos de la fuente: así no se confunde con la original si están las dos instaladas.
RENOMBRAR = [
    ("Moe Completa", "Moe Alineada"), ("MoeCompleta", "MoeAlineada"),
    ("Moe Bold", "Moe Alineada Bold"), ("Moe-Bold", "MoeAlineada-Bold"),
]

MINUSCULAS_X = "acemnorsuvwxz"            # sin trazos arriba ni abajo: definen el renglón
MAYUSCULAS = "ABCDEFGHIJKLMNOPRSTUVWXYZÁÉÍÑÓÚÜ"
CON_COLA = "gpqy"                          # bajan del renglón: se alinean por arriba
FLOTANTES = "-+=~\"'‘’‚“”„"                # se centran a media altura de las minúsculas
NO_TOCAR = " \u00a0\r\x00\u00a8\u00b4"      # espacios, diéresis y tilde sueltas


def caja_glyph(g):
    """(yMin, yMax) del glyph sin contar manchitas sueltas del dibujo (p. ej. un
    punto junto a la «Y» o una rayita sobre el «7»): contornos que miden menos de
    40 unidades o que son más delgados que 12. Los puntos de la i, ?, ! o : miden
    más que eso, así que sí cuentan."""
    coords, inicio, ys = g.coordinates, 0, []
    for fin in g.endPtsOfContours:
        pts = coords[inicio:fin + 1]
        inicio = fin + 1
        ancho = max(x for x, _ in pts) - min(x for x, _ in pts)
        alto = max(y for _, y in pts) - min(y for _, y in pts)
        if max(ancho, alto) >= 40 and min(ancho, alto) >= 12:
            ys += [y for _, y in pts]
    return (min(ys), max(ys)) if ys else (g.yMin, g.yMax)


def alinear(ORIGEN: Path, DESTINO: Path):
    print(f"{ORIGEN.name}:")
    fuente = TTFont(ORIGEN)
    glyf = fuente["glyf"]
    cmap = fuente.getBestCmap()

    def glyph(c):
        return glyf[cmap[ord(c)]]

    def caja(c):
        return caja_glyph(glyph(c))

    renglon = round(statistics.median(caja(c)[0] for c in MINUSCULAS_X))
    alto_x = round(statistics.median(caja(c)[1] - caja(c)[0] for c in MINUSCULAS_X))
    alto_may = round(statistics.median(caja(c)[1] - caja(c)[0] for c in MAYUSCULAS))
    print(f"renglón: {renglon}  altura de minúsculas: {alto_x}  altura de mayúsculas: {alto_may}")

    # Cuánto se mueve cada carácter.
    movimientos = {}
    for codigo, nombre in cmap.items():
        c = chr(codigo)
        g = glyf[nombre]
        if c in NO_TOCAR or g.numberOfContours == 0:
            continue
        y0, y1 = caja_glyph(g)
        if c in CON_COLA:
            movimientos[c] = renglon + alto_x - y1
        elif c == "Q":
            movimientos[c] = renglon + alto_may - y1
        elif c in FLOTANTES:
            movimientos[c] = renglon + alto_x / 2 - (y0 + y1) / 2
        elif c == ",":
            # la coma cuelga un poco bajo el renglón
            movimientos[c] = renglon - (y1 - y0) * 0.4 - y0
        else:
            movimientos[c] = renglon - y0
    # la j: su punto a la altura del punto de la i (ya movida)
    if "i" in movimientos and "j" in movimientos:
        movimientos["j"] = caja("i")[1] + movimientos["i"] - caja("j")[1]

    # Varios caracteres pueden compartir glyph (p. ej. las comillas): se mueve una vez.
    por_glyph = {}
    for c, dy in movimientos.items():
        por_glyph.setdefault(cmap[ord(c)], round(dy))

    for nombre, dy in por_glyph.items():
        g = glyf[nombre]
        if g.isComposite():
            for comp in g.components:
                comp.y += dy
        else:
            coords = g.coordinates
            for k in range(len(coords)):
                x, y = coords[k]
                coords[k] = (x, y + dy)
        g.recalcBounds(glyf)

    fuente["head"].yMin = min(glyf[n].yMin for n in glyf.keys() if glyf[n].numberOfContours)
    fuente["head"].yMax = max(glyf[n].yMax for n in glyf.keys() if glyf[n].numberOfContours)

    nombres = fuente["name"]
    for registro in nombres.names:
        if registro.nameID in (1, 3, 4, 6, 16):
            texto = registro.toUnicode()
            for viejo, nuevo in RENOMBRAR:
                if viejo in texto:
                    texto = texto.replace(viejo, nuevo)
                    break
            registro.string = texto

    fuente.save(DESTINO)
    print(f"{len(por_glyph)} glyphs movidos → {DESTINO.relative_to(RAIZ) if DESTINO.is_relative_to(RAIZ) else DESTINO}")


if __name__ == "__main__":
    if len(sys.argv) == 3:
        alinear(Path(sys.argv[1]), Path(sys.argv[2]))
    else:
        for origen, destino in PARES:
            alinear(origen, destino)
