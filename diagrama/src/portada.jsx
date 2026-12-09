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
// En pantallas más altas que anchas va el dibujo vertical. En pantallas sin
// mouse (teléfonos, tablets), los contornos se ven siempre (tenues) y sin
// nombres; el primer toque elige una zona (se enciende, aparece su nombre y
// abajo un enlace para entrar) y el segundo toque en la misma zona entra.
// index-cel.html (data-modo="cel") fuerza las dos cosas, para probarlo en el
// computador.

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
    fondo: { href: "imagenes/sistemas-de-desorientacion-vertical.svg", w: 3051, h: 3523 },
    vista: "0 0 3051 3523",
    zonas: ZONAS_V,
    secciones: [
      { zona: "amarillo", nombre: "Proyecto", x: 555, y: 854, tam: 260 },
      { zona: "azul", nombre: "Referentes", href: "referentes.html", x: 1463, y: 250, tam: 230 },
      { zona: "morado", nombre: "Lugar\nepistemológico", href: "marcoteorico.html", x: 2065, y: 1179, tam: 240 },
      { zona: "verde", nombre: "Modos\nde hacer", href: "metodologia.html", x: 444, y: 2600, tam: 230 },
      { zona: "naranjo", nombre: "Ensayos", href: "ensayos.html", x: 2019, y: 2816, tam: 280 },
    ],
  },
};

// pantalla más alta que ancha → dibujo vertical
const ALTA = "(max-aspect-ratio: 1/1)";
// sin mouse → zonas a la vista y dos toques
const TACTIL = "(hover: none)";

function useMedia(q) {
  const [si, setSi] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const cambio = () => setSi(m.matches);
    m.addEventListener("change", cambio);
    return () => m.removeEventListener("change", cambio);
  }, [q]);
  return si;
}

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

export default function Portada({
  archivo = "contenido/descripcion.md",
  about = "contenido/about.md",
  naufragio = "contenido/naufragio.md",
  cel = false,
}) {
  const [abierta, setAbierta] = useState(false); // false, "proyecto", "about" o "naufragio"
  const [html, setHtml] = useState("");
  const [htmlAbout, setHtmlAbout] = useState("");
  const [htmlNaufragio, setHtmlNaufragio] = useState("");
  const [elegida, setElegida] = useState(null); // zona elegida con el primer toque
  const alta = useMedia(ALTA) || cel;
  const tactil = useMedia(TACTIL) || cel;
  const d = DIBUJOS[alta ? "vertical" : "horizontal"];

  // al cambiar de dibujo o de modo, nada queda elegido
  useEffect(() => setElegida(null), [alta, tactil]);

  useEffect(() => {
    fetch(archivo)
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => setHtml(marked.parse(t)))
      .catch(() => setHtml(""));
  }, [archivo]);

  // el Doc "about" usa saltos de línea simples: se respetan (breaks)
  useEffect(() => {
    fetch(about)
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => setHtmlAbout(marked.parse(t, { breaks: true })))
      .catch(() => setHtmlAbout(""));
  }, [about]);

  // el poema del nudo (Doc "navegar-el-naufragio"): también con saltos simples
  useEffect(() => {
    fetch(naufragio)
      .then((r) => (r.ok ? r.text() : ""))
      .then((t) => setHtmlNaufragio(marked.parse(t, { breaks: true })))
      .catch(() => setHtmlNaufragio(""));
  }, [naufragio]);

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
    else setAbierta("proyecto");
  };

  const onToque = (e, s, teclado = false) => {
    e.stopPropagation();
    if (tactil && !teclado && elegida !== s.zona) {
      e.preventDefault(); // primer toque: solo elegir
      setElegida(s.zona);
      return;
    }
    if (!s.href) setAbierta("proyecto"); // los enlaces siguen solos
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
      <button type="button" className="ir-about" aria-label="Acerca de esta web" onClick={() => setAbierta("about")}>
        ¿?
      </button>
      {abierta && (
        <div className="overlay" onClick={() => setAbierta(false)}>
          <article
            className={"overlay-panel" + (abierta === "proyecto" ? " overlay-ancho" : " overlay-" + abierta)}
            role="dialog"
            aria-modal="true"
            aria-label={{ proyecto: "Proyecto", about: "Acerca de", naufragio: "Navegar el naufragio" }[abierta]}
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="overlay-cerrar" aria-label="Cerrar" onClick={() => setAbierta(false)}>
              ×
            </button>
            <div dangerouslySetInnerHTML={{ __html: { proyecto: html, about: htmlAbout, naufragio: htmlNaufragio }[abierta] }} />
            {/* al final de la descripción, el nudo abre la tarjeta del poema */}
            {abierta === "proyecto" && (
              <button type="button" className="nudo" aria-label="Navegar el naufragio" onClick={() => setAbierta("naufragio")}>
                <img src="imagenes/nudo.svg" alt="" width="224" height="83" />
              </button>
            )}
          </article>
        </div>
      )}
    </>
  );
}
