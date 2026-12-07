import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { marked } from "marked";

// Metodología: de fondo, una mano dibujada (vectorizada de un grabado:
// imagenes/mano-metodologia.svg) y el título de cada sección del .md escrito a
// lo largo de un dedo. No es un diagrama: nada se arrastra ni se desplaza.

const FONDO = { href: "imagenes/mano-metodologia.svg", w: 1219, h: 1290 };
// Coordenadas del dibujo, con un pequeño margen.
const VISTA = "-20 -20 1260 1330";

// Dónde va cada sección, según su título (sin tildes ni mayúsculas), en
// coordenadas del dibujo: centro del texto, ángulo (grados, siguiendo el dedo),
// largo máximo y alto máximo de las letras. El texto se achica si no cabe.
const LUGARES = {
  contacto: { x: 488, y: 250, ang: -75, largo: 160, alto: 26 },       // por fuera del índice (el dedo cruzado de adelante), del lado del pulgar; arriba pisa la punta del medio
  contagio: { x: 696, y: 300, ang: -103, largo: 170, alto: 24 },      // por fuera del dedo medio, hacia el anular
  transposicion: { x: 226, y: 724, ang: 27, largo: 190, alto: 28 },   // pulgar
  marana: { x: 826, y: 268, ang: -81, largo: 180, alto: 30 },         // anular, el del anillo
  montaje: { x: 1022, y: 536, ang: -54, largo: 150, alto: 28 },       // meñique
};
// Secciones que por ahora no se muestran (títulos sin tildes ni mayúsculas).
const OCULTAS = [];
// Si aparece una sección nueva sin lugar, va sobre la palma.
const PALMA = [
  { x: 600, y: 820, ang: 0, largo: 300, alto: 44 },
  { x: 560, y: 960, ang: 0, largo: 300, alto: 44 },
  { x: 640, y: 700, ang: 0, largo: 300, alto: 44 },
  { x: 600, y: 1080, ang: 0, largo: 300, alto: 44 },
];

const clave = (t) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function parsear(md) {
  return md
    .split(/^## /m)
    .slice(1)
    .map((bloque) => {
      const [titulo, ...resto] = bloque.split("\n");
      return { titulo: titulo.trim(), cuerpo: resto.join("\n").trim() };
    })
    .filter((s) => s.titulo);
}

function Dedo({ seccion, lugar, onAbrir }) {
  const texto = useRef(null);
  const [caja, setCaja] = useState(null); // {fs, w, h} ya ajustado al lugar

  useLayoutEffect(() => {
    const medir = () => {
      const t = texto.current;
      if (!t) return;
      t.setAttribute("font-size", "100");
      const bb = t.getBBox();
      const fs = Math.min(lugar.alto, (lugar.largo * 100) / (bb.width || 1));
      const k = fs / 100;
      setCaja({ fs, x: bb.x * k, y: bb.y * k, w: bb.width * k, h: bb.height * k });
    };
    medir();
    document.fonts?.ready.then(medir); // volver a medir cuando cargue Moe
  }, [seccion.titulo, lugar]);

  const pad = caja ? caja.h * 0.25 : 0;
  return (
    <g
      className="mano-dedo"
      transform={`translate(${lugar.x} ${lugar.y}) rotate(${lugar.ang})`}
      role="button"
      tabIndex={0}
      aria-label={seccion.titulo}
      onClick={() => onAbrir(seccion)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onAbrir(seccion);
        }
      }}
    >
      {/* cuerpo: lo que se agranda al pasar el mouse */}
      <g className="mano-dedo-cuerpo">
        {caja && (
          <rect
            x={caja.x - pad}
            y={caja.y - pad / 2}
            width={caja.w + pad * 2}
            height={caja.h + pad}
            rx={pad}
          />
        )}
        <text ref={texto} dy="0.06em" fontSize={caja ? caja.fs : 100} style={{ visibility: caja ? "visible" : "hidden" }}>
          {seccion.titulo}
        </text>
      </g>
    </g>
  );
}

export default function Mano({ archivo = "contenido/metodologia.md" }) {
  const [secciones, setSecciones] = useState(null);
  const [abierta, setAbierta] = useState(null);

  useEffect(() => {
    fetch(archivo)
      .then((r) => r.text())
      .then((t) => setSecciones(parsear(t)))
      .catch(() => setSecciones([]));
  }, [archivo]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setAbierta(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // cada sección con su lugar; las ocultas no van, las sin lugar van a la palma
  let libres = 0;
  const visibles = (secciones || [])
    .filter((s) => !OCULTAS.includes(clave(s.titulo)))
    .map((s) => ({ s, lugar: LUGARES[clave(s.titulo)] || PALMA[libres++] }))
    .filter((v) => v.lugar);

  return (
    <>
      <svg className="mano" viewBox={VISTA} preserveAspectRatio="xMidYMid meet" aria-label="Metodología">
        <image className="mano-fondo" href={FONDO.href} width={FONDO.w} height={FONDO.h} aria-hidden="true" />
        {visibles.map(({ s, lugar }, i) => (
          <Dedo key={s.titulo + i} seccion={s} lugar={lugar} onAbrir={setAbierta} />
        ))}
      </svg>
      {abierta && (
        <div className="overlay" onClick={() => setAbierta(null)}>
          <article
            className="overlay-panel overlay-ancho"
            role="dialog"
            aria-modal="true"
            aria-label={abierta.titulo}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="overlay-cerrar" aria-label="Cerrar" onClick={() => setAbierta(null)}>
              ×
            </button>
            <h2>{abierta.titulo}</h2>
            <div dangerouslySetInnerHTML={{ __html: marked.parse(abierta.cuerpo) }} />
          </article>
        </div>
      )}
    </>
  );
}
