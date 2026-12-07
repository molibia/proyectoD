import { useEffect, useState } from "react";
import { marked } from "marked";
import ZONAS_H from "./portada-zonas.json";
import ZONAS_V from "./portada-zonas-vertical.json";

// Portada: de fondo el diagrama "Sistemas de des~orientación" (dibujado a mano y
// vectorizado). Encima hay zonas; al pasar el mouse por una aparece su contorno
// (trazado a mano sobre el dibujo) y el nombre de la sección. Con un clic se va
// a la sección.
//
// Hay dos dibujos: el horizontal (pantallas anchas) y el vertical (pantallas
// altas, como un teléfono). Cada uno con sus zonas: "zona" es el área que se
// activa y "trazo" la línea que la rodea, en coordenadas de su dibujo. Las zonas
// cubren toda la vista sin huecos y el contorno va un poco por dentro.
//
// Versión para teléfono (por ahora en index-cel.html, con data-modo="cel"): el
// dibujo vertical, y como no hay mouse, los contornos se ven siempre (tenues) y
// sin nombres; el primer toque elige una zona (se enciende, aparece su nombre y
// abajo un enlace para entrar) y el segundo toque en la misma zona entra.

const DIBUJOS = {
  horizontal: {
    fondo: { href: "imagenes/sistemas-de-desorientacion.svg", w: 4992, h: 3900 },
    vista: "0 0 4992 3450", // deja fuera el margen vacío de abajo
    zonas: ZONAS_H,
    // nombre: lo que aparece ("\n" corta la línea); x, y: el centro de la zona,
    // donde va el nombre; tam: tamaño de letra si no es el común.
    // href lleva a otra página; sin href, abre la tarjeta del proyecto.
    secciones: [
      { zona: "amarillo", nombre: "Proyecto", x: 955, y: 925 },
      { zona: "azul", nombre: "Referentes", href: "referentes.html", x: 1955, y: 430, tam: 230 },
      { zona: "morado", nombre: "Lugar\nepistemológico", href: "marcoteorico.html", x: 3520, y: 1240 },
      { zona: "verde", nombre: "Modos de hacer", href: "metodologia.html", x: 1450, y: 2690 },
      { zona: "naranjo", nombre: "Ensayos", href: "ensayos.html", x: 4230, y: 2680 },
    ],
  },
  vertical: {
    fondo: { href: "imagenes/sistemas-de-desorientacion-vertical-test.svg", w: 3656, h: 6026 },
    vista: "0 0 3656 6026",
    zonas: ZONAS_V,
    secciones: [
      { zona: "amarillo", nombre: "Proyecto", x: 1500, y: 1000 },
      { zona: "azul", nombre: "Refe-\nrentes", href: "referentes.html", x: 560, y: 2600, tam: 260 },
      { zona: "morado", nombre: "Lugar\nepistemológico", href: "marcoteorico.html", x: 2400, y: 3050, tam: 250 },
      { zona: "verde", nombre: "Modos de hacer", href: "metodologia.html", x: 1450, y: 5250 },
      { zona: "naranjo", nombre: "Ensayos", href: "ensayos.html", x: 3000, y: 5050, tam: 260 },
    ],
  },
};

const sinCorte = (n) => n.replace(/-?\n/g, (c) => (c[0] === "-" ? "" : " "));

function Zona({ s, zonas, elegida, onToque }) {
  const { zona, trazo } = zonas[s.zona];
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
  const clase = "portada-seccion" + (elegida ? " elegida" : "");
  // onToque decide: en pantallas táctiles el primer toque solo elige la zona
  if (s.href) {
    return (
      <a className={clase} href={s.href} aria-label={sinCorte(s.nombre)} onClick={(e) => onToque(e, s)}>
        {contenido}
      </a>
    );
  }
  return (
    <g
      className={clase}
      role="button"
      tabIndex={0}
      aria-label={sinCorte(s.nombre)}
      onClick={(e) => onToque(e, s)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onToque(e, s, true);
        }
      }}
    >
      {contenido}
    </g>
  );
}

export default function Portada({ archivo = "contenido/descripcion.md", cel = false }) {
  const [abierta, setAbierta] = useState(false);
  const [html, setHtml] = useState("");
  const [elegida, setElegida] = useState(null); // zona elegida con el primer toque
  const tactil = cel;
  const d = DIBUJOS[cel ? "vertical" : "horizontal"];

  useEffect(() => {
    fetch(archivo)
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => setHtml(marked.parse(t)))
      .catch(() => setHtml(""));
  }, [archivo]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setAbierta(false);
        setElegida(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const entrar = (s) => {
    if (s.href) window.location.href = s.href;
    else setAbierta(true);
  };

  const onToque = (e, s, teclado = false) => {
    e.stopPropagation();
    if (tactil && !teclado && elegida !== s.zona) {
      e.preventDefault(); // primer toque: solo elegir
      setElegida(s.zona);
      return;
    }
    if (!s.href) setAbierta(true); // los enlaces siguen solos
  };

  const sec = d.secciones.find((s) => s.zona === elegida);

  return (
    <>
      <svg
        className={"portada" + (tactil ? " tactil" : "") + (elegida ? " con-elegida" : "")}
        viewBox={d.vista}
        preserveAspectRatio="xMidYMid meet"
        aria-label="Sistemas de des~orientación"
        onClick={() => setElegida(null)}
      >
        <image className="portada-fondo" href={d.fondo.href} width={d.fondo.w} height={d.fondo.h} aria-hidden="true" />
        {d.secciones.map((s) => (
          <Zona key={s.zona} s={s} zonas={d.zonas} elegida={elegida === s.zona} onToque={onToque} />
        ))}
      </svg>
      {sec && (
        <button type="button" className="portada-ir" onClick={() => entrar(sec)}>
          <span className="manicula" aria-hidden="true" />
          {sinCorte(sec.nombre)}
        </button>
      )}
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
