import { useEffect, useState } from "react";
import { marked } from "marked";
import ZONAS from "./portada-zonas.json";

// Portada: de fondo el diagrama "Sistemas de des~orientación" (dibujado a mano y
// vectorizado: imagenes/sistemas-de-desorientacion.svg). Encima hay zonas
// invisibles; al pasar el mouse por una aparece su contorno (trazado a mano
// sobre el dibujo) y el nombre de la sección. Con un clic se va a la sección.
//
// portada-zonas.json tiene, por zona, el área donde se activa ("zona") y la
// línea que la rodea ("trazo"), en coordenadas del dibujo (4992 × 3900 px).
// Las zonas cubren toda la vista sin huecos (cada punto es de la región marcada
// más cercana) y el contorno va un poco por dentro, para que siempre cierre.

const FONDO = { href: "imagenes/sistemas-de-desorientacion.svg", w: 4992, h: 3900 };
// Parte del dibujo que se muestra: deja fuera el margen vacío de abajo.
const VISTA = "0 0 4992 3450";

// nombre: lo que aparece al pasar el mouse ("\n" corta la línea); x, y: el
// centro de la zona, donde va el nombre; tam: tamaño de letra si no es el común.
// href lleva a otra página; sin href, abre la tarjeta del proyecto.
const SECCIONES = [
  { zona: "amarillo", nombre: "Proyecto", x: 955, y: 925 },
  { zona: "azul", nombre: "Referentes", href: "referentes.html", x: 1955, y: 430, tam: 230 },
  { zona: "morado", nombre: "Lugar\nepistemológico", href: "marcoteorico.html", x: 3520, y: 1240 },
  { zona: "verde", nombre: "Modos de hacer", href: "metodologia.html", x: 1450, y: 2690 },
  { zona: "naranjo", nombre: "Ensayos", href: "ensayos.html", x: 4230, y: 2680 },
];

function Zona({ s, onAbrir }) {
  const { zona, trazo } = ZONAS[s.zona];
  const lineas = s.nombre.split("\n");
  const contenido = (
    <>
      <path className="portada-zona" d={zona} />
      <path className="portada-trazo" d={trazo} />
      {/* dos capas: primero un borde color papel para que se lea sobre el dibujo,
          encima la letra con un trazo del mismo rojo que la engruesa */}
      {["portada-nombre portada-nombre-fondo", "portada-nombre"].map((clase) => (
        <text key={clase} className={clase} x={s.x} y={s.y} style={s.tam ? { fontSize: s.tam } : undefined}>
          {lineas.map((l, i) => (
            <tspan key={i} x={s.x} dy={i === 0 ? `${-(lineas.length - 1) * 0.55}em` : "1.1em"}>
              {l}
            </tspan>
          ))}
        </text>
      ))}
    </>
  );
  if (s.href) {
    return (
      <a className="portada-seccion" href={s.href} aria-label={s.nombre.replace("\n", " ")}>
        {contenido}
      </a>
    );
  }
  return (
    <g
      className="portada-seccion"
      role="button"
      tabIndex={0}
      aria-label={s.nombre.replace("\n", " ")}
      onClick={onAbrir}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onAbrir();
        }
      }}
    >
      {contenido}
    </g>
  );
}

export default function Portada({ archivo = "contenido/descripcion.md" }) {
  const [abierta, setAbierta] = useState(false);
  const [html, setHtml] = useState("");

  useEffect(() => {
    fetch(archivo)
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => setHtml(marked.parse(t)))
      .catch(() => setHtml(""));
  }, [archivo]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setAbierta(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <svg className="portada" viewBox={VISTA} preserveAspectRatio="xMidYMid meet" aria-label="Sistemas de des~orientación">
        <image className="portada-fondo" href={FONDO.href} width={FONDO.w} height={FONDO.h} aria-hidden="true" />
        {SECCIONES.map((s) => (
          <Zona key={s.zona} s={s} onAbrir={() => setAbierta(true)} />
        ))}
      </svg>
      {abierta && (
        <div className="overlay" onClick={() => setAbierta(false)}>
          <article
            className="overlay-panel overlay-ancho"
            role="dialog"
            aria-modal="true"
            aria-label="Proyecto"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="overlay-cerrar" aria-label="Cerrar" onClick={() => setAbierta(false)}>
              ×
            </button>
            <div dangerouslySetInnerHTML={{ __html: html }} />
          </article>
        </div>
      )}
    </>
  );
}
