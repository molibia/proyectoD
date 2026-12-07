import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { marked } from "marked";

// Metodología: de fondo, una mano dibujada a mano con corchetes que marcan
// zonas (vectorizada y sin sus textos: imagenes/mano-metodologia.svg), y el
// título de cada sección del .md escrito junto a su corchete.
// No es un diagrama: nada se arrastra ni se desplaza.

const FONDO = { href: "imagenes/mano-metodologia.svg", w: 1600, h: 1164 };
// Parte del dibujo que se muestra (deja fuera el margen vacío de arriba).
const VISTA = "0 20 1600 1150";

// Dónde va cada sección, según su título (sin tildes ni mayúsculas), en
// coordenadas del dibujo: centro del texto, ángulo en grados, largo máximo y
// tamaño de letra máximo (el texto se achica si no cabe en el largo).
// partir: el título va en dos líneas, cortado después del «&».
// derecha: x es el borde derecho del texto (justificado a la derecha).
const LUGARES = {
  // a la izquierda del corchete de los dedos cruzados, justificado contra él
  "contacto & contagio": { x: 495, y: 290, ang: 0, largo: 300, alto: 64, partir: true, derecha: true },
  // si vuelven a separarse, una sobre otra en ese mismo lugar
  contacto: { x: 495, y: 255, ang: 0, largo: 300, alto: 64, derecha: true },
  contagio: { x: 495, y: 330, ang: 0, largo: 300, alto: 64, derecha: true },
  montaje: { x: 1000, y: 70, ang: 0, largo: 240, alto: 70 },          // sobre el corchete del anular
  transposicion: { x: 1385, y: 525, ang: 0, largo: 370, alto: 70 },   // a la derecha del corchete del meñique
  marana: { x: 272, y: 822, ang: 0, largo: 200, alto: 70 },           // junto a la línea del pulgar
};
// Dedo de cada sección, para que también se pueda hacer clic en él (área
// invisible sobre el dibujo, en sus coordenadas): puntos del contorno.
const DEDOS = {
  // índice y medio cruzados
  "contacto & contagio":
    "585,165 610,155 660,210 715,150 755,155 750,230 725,300 760,390 780,510 670,515 600,505 605,420 625,320 595,250",
  // anular, con el anillo
  montaje: "850,180 880,175 925,195 935,260 920,410 905,500 890,525 810,515 800,495 820,410 840,300 845,230",
  // meñique
  transposicion: "1080,410 1115,415 1130,440 1110,520 1060,600 990,680 920,600 880,570 960,530 1020,490 1050,450",
  // pulgar
  marana: "250,600 320,590 400,615 490,660 530,665 570,620 560,700 510,800 500,830 440,770 370,720 280,660 250,630",
};
DEDOS.contacto = DEDOS["contacto & contagio"]; // si se separan, el dedo cruzado abre contacto

// Secciones que por ahora no se muestran (títulos sin tildes ni mayúsculas).
const OCULTAS = [];
// Si aparece una sección nueva sin lugar, va sobre la palma.
const PALMA = [
  { x: 700, y: 760, ang: 0, largo: 300, alto: 60 },
  { x: 700, y: 860, ang: 0, largo: 300, alto: 60 },
  { x: 700, y: 660, ang: 0, largo: 300, alto: 60 },
  { x: 700, y: 960, ang: 0, largo: 300, alto: 60 },
];

// Área para hacer clic: la envolvente del dedo y de la caja de su título, así
// no queda espacio vacío entre la palabra y el dedo.
function area(dedo, lugar) {
  const pts = dedo.split(" ").map((p) => p.split(",").map(Number));
  const ancho = lugar.largo, alto = lugar.alto * (lugar.partir ? 2.4 : 1.3);
  const x0 = lugar.derecha ? lugar.x - ancho : lugar.x - ancho / 2;
  const y0 = lugar.y - alto / 2;
  pts.push([x0, y0], [x0 + ancho, y0], [x0 + ancho, y0 + alto], [x0, y0 + alto]);
  // envolvente convexa (cadena monótona)
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const giro = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const media = (lista) => {
    const r = [];
    for (const p of lista) {
      while (r.length >= 2 && giro(r[r.length - 2], r[r.length - 1], p) <= 0) r.pop();
      r.push(p);
    }
    r.pop();
    return r;
  };
  return [...media(pts), ...media([...pts].reverse())].map((p) => p.join(",")).join(" ");
}

const clave = (t) =>
  t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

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
      t.setAttribute("font-size", fs); // dejarlo ya en su tamaño: React no lo repone si no cambió
      const k = fs / 100;
      setCaja({ fs, x: bb.x * k, y: bb.y * k, w: bb.width * k, h: bb.height * k });
    };
    medir();
    // volver a medir cuando cargue Moe: con otra fuente el largo no es el mismo
    document.fonts?.load('100px "Moe Bold"').then(medir, () => {});
  }, [seccion.titulo, lugar]);

  const lineas = lugar.partir ? seccion.titulo.split(/(?<=&)\s+/) : [seccion.titulo];
  const pad = caja ? caja.fs * 0.25 : 0;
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
        <text
          ref={texto}
          fontSize={caja ? caja.fs : 100}
          style={{ visibility: caja ? "visible" : "hidden", textAnchor: lugar.derecha ? "end" : "middle" }}
        >
          {lineas.map((l, i) => (
            <tspan key={i} x="0" dy={i === 0 ? `${-(lineas.length - 1) * 0.55 + 0.06}em` : "1.1em"}>
              {l}
            </tspan>
          ))}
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
        {visibles.map(({ s, lugar }, i) => {
          const dedo = DEDOS[clave(s.titulo)];
          return (
            // cada sección: su área (dedo + palabra + lo que hay entre ellos) y
            // su título; al pasar el mouse por cualquier parte, el título crece
            <g key={s.titulo + i} className="mano-seccion">
              {dedo && (
                <polygon
                  className="mano-dedo-zona"
                  points={area(dedo, lugar)}
                  onClick={() => setAbierta(s)}
                  aria-hidden="true"
                />
              )}
              <Dedo seccion={s} lugar={lugar} onAbrir={setAbierta} />
            </g>
          );
        })}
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
