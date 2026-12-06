import { useEffect, useMemo, useState } from "react";
import { marked } from "marked";
import { caminosBurbuja, formaBurbuja } from "./aMano.js";

// Metodología: de fondo, una mano de quiromancia (grabado del siglo XVI,
// vectorizado y sin sus textos: imagenes/mano-quiromancia.svg) y cada sección
// del .md en la punta de un dedo. No es un diagrama: nada se arrastra ni se desplaza.

const FONDO = { href: "imagenes/mano-quiromancia.svg", w: 1048, h: 1442 };
// Coordenadas del grabado, con un margen para que las burbujas no se corten.
const VISTA = "-40 -40 1130 1520";

// Puntas de los dedos, de izquierda a derecha: meñique, anular, medio, índice, pulgar.
// Si hay más de cinco secciones, las que sobran van sobre la palma.
const PUNTAS = [
  { x: 192, y: 305 },
  { x: 347, y: 128 },
  { x: 512, y: 45 },
  { x: 678, y: 142 },
  { x: 952, y: 612 },
];
const PALMA = [
  { x: 330, y: 1000 },
  { x: 650, y: 1060 },
  { x: 520, y: 860 },
  { x: 300, y: 760 },
];
const BURBUJA = { w: 200, h: 110 };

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

function Burbuja({ seccion, centro, onAbrir }) {
  const { w, h } = BURBUJA;
  const { relleno, trazo } = useMemo(() => caminosBurbuja(formaBurbuja(), w, h), [w, h]);
  // el título en una o dos líneas
  const palabras = seccion.titulo.split(/\s+/);
  const lineas = seccion.titulo.length > 14 && palabras.length > 1
    ? [palabras.slice(0, Math.ceil(palabras.length / 2)).join(" "), palabras.slice(Math.ceil(palabras.length / 2)).join(" ")]
    : [seccion.titulo];
  return (
    <g
      className="mano-burbuja"
      transform={`translate(${centro.x - w / 2} ${centro.y - h / 2})`}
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
      <path className="burbuja-relleno" d={relleno} />
      <path className="burbuja-trazo" d={trazo} />
      <text x={w / 2} y={h / 2}>
        {lineas.map((l, i) => (
          <tspan key={i} x={w / 2} dy={i === 0 ? `${-(lineas.length - 1) * 0.55}em` : "1.1em"}>
            {l}
          </tspan>
        ))}
      </text>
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

  const lugares = [...PUNTAS, ...PALMA];

  return (
    <>
      <svg className="mano" viewBox={VISTA} preserveAspectRatio="xMidYMid meet" aria-label="Metodología">
        <image className="mano-fondo" href={FONDO.href} width={FONDO.w} height={FONDO.h} aria-hidden="true" />
        {secciones?.slice(0, lugares.length).map((s, i) => (
          <Burbuja key={s.titulo + i} seccion={s} centro={lugares[i]} onAbrir={setAbierta} />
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
