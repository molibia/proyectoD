import { useEffect, useState } from "react";
import { marked } from "marked";

const MD = "contenido/referentes.md";
const INTERVALO = 100; // ms que se muestra cada imagen en el modo GIF

// Cada "## Título" es un referente: su primera imagen y el texto que la sigue.
// Las rutas de las imágenes se resuelven relativas al .md (por eso "../").
function parsear(md) {
  const base = new URL(MD, location.href);
  return md
    .split(/^## /m)
    .slice(1)
    .map((bloque) => {
      const [titulo, ...resto] = bloque.split("\n");
      const cuerpo = resto.join("\n");
      const img = cuerpo.match(/!\[([^\]]*)\]\(([^)\s]+)\)/);
      if (!img) return null;
      return {
        titulo: titulo.trim(),
        alt: img[1],
        src: new URL(img[2], base).href,
        texto: cuerpo.replace(img[0], "").trim(),
      };
    })
    .filter(Boolean);
}

// Devuelve una copia en orden aleatorio (Fisher–Yates): cada carga de la página
// muestra los referentes en un orden distinto.
function barajar(lista) {
  const a = [...lista];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Carga y decodifica una imagen. Resuelve con el item, o con null si falla.
function precargar(it) {
  const img = new Image();
  img.src = it.src;
  return img
    .decode()
    .then(() => it)
    .catch(() => null);
}

// Columnas y filas que llenan la pantalla con celdas de proporción cercana a 4:3,
// sin dejar demasiadas celdas vacías.
function grilla(n, w, h) {
  let mejor = { cols: 1, filas: n, puntaje: Infinity };
  for (let cols = 1; cols <= n; cols++) {
    const filas = Math.ceil(n / cols);
    const proporcion = w / cols / (h / filas);
    const puntaje =
      Math.abs(Math.log(proporcion / 1.33)) + ((cols * filas - n) / n) * 0.4;
    if (puntaje < mejor.puntaje) mejor = { cols, filas, puntaje };
  }
  return mejor;
}

function useTamanoVentana() {
  const [tam, setTam] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => {
    const onResize = () => setTam({ w: innerWidth, h: innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return tam;
}

function Tarjeta({ item, onCerrar }) {
  return (
    <div className="overlay" onClick={onCerrar}>
      <article
        className="overlay-panel overlay-referente"
        role="dialog"
        aria-modal="true"
        aria-label={item.titulo}
        onClick={(e) => e.stopPropagation()}
      >
        <button type="button" className="overlay-cerrar" aria-label="Cerrar" onClick={onCerrar}>
          ×
        </button>
        <img src={item.src} alt={item.alt} />
        <div dangerouslySetInnerHTML={{ __html: marked.parse(item.texto) }} />
      </article>
    </div>
  );
}

// Modo GIF: una imagen a pantalla completa que cambia cada INTERVALO ms.
function Gif({ items, onAbrir, pausado }) {
  const [actual, setActual] = useState(0);
  useEffect(() => {
    if (pausado) return;
    const id = setInterval(() => setActual((i) => (i + 1) % items.length), INTERVALO);
    return () => clearInterval(id);
  }, [items, pausado]);
  const it = items[actual];
  return (
    <button
      type="button"
      className="referentes-gif"
      onClick={() => onAbrir(it)}
      aria-label={"Ver referente: " + it.titulo}
    >
      <img src={it.src} alt={it.alt} />
    </button>
  );
}

// Modo mosaico: todas las imágenes a la vez, llenando la pantalla sin scroll y
// sin celdas vacías. Se calcula al cargar, con los referentes que haya en el
// .md, así que se reacomoda solo cuando el .md cambia.
// Quedan dos espacios libres: arriba a la izquierda una celda para la manícula
// de volver, y abajo a la derecha dos para el enlace "(DIAGRAMANCIA)".
// Si sobran celdas, algunas imágenes ocupan dos de ancho.

// Ubica cada imagen en la grilla (fila por fila, saltando los espacios libres)
// y decide cuáles van de dos de ancho para que no quede ninguna celda vacía.
function acomodar(n, cols, filas, volver, diag) {
  const libre = Array.from({ length: filas }, () => Array(cols).fill(true));
  const reservar = (c0, f0, c, f) => {
    for (let y = f0; y < f0 + f; y++) for (let x = c0; x < c0 + c; x++) if (libre[y]) libre[y][x] = false;
  };
  reservar(0, 0, volver.c, volver.f);
  reservar(cols - diag.c, filas - diag.f, diag.c, diag.f);
  let extra = Math.max(0, libre.flat().filter(Boolean).length - n); // cuántas van de dos de ancho
  const total = extra;
  const cada = extra ? n / extra : Infinity; // repartidas a lo largo del mosaico
  const lugares = [];
  let quiere = 0; // anchas que ya tocaba poner y no han cabido
  let tocadas = 0;
  for (let y = 0; y < filas; y++) {
    for (let x = 0; x < cols; x++) {
      if (!libre[y][x] || lugares.length >= n) continue;
      const i = lugares.length;
      if (tocadas < total && i >= (tocadas + 0.5) * cada) {
        quiere++;
        tocadas++;
      }
      const cabe = x + 1 < cols && libre[y][x + 1];
      const quedan = n - i; // imágenes por ubicar, contando esta
      const apurado = extra >= quedan - cols; // al final ya no hay margen: ensanchar donde se pueda
      if (extra && cabe && (quiere > 0 || apurado)) {
        lugares.push({ gridColumn: `${x + 1} / span 2`, gridRow: `${y + 1}` });
        libre[y][x + 1] = false;
        extra--;
        if (quiere > 0) quiere--;
      } else {
        lugares.push({ gridColumn: `${x + 1}`, gridRow: `${y + 1}` });
      }
      libre[y][x] = false;
    }
  }
  return lugares;
}

// La mano ocupa siempre una celda (arriba a la izquierda) y "(DIAGRAMANCIA)"
// las dos últimas (abajo a la derecha). Las dos se centran en su espacio con
// CSS, a partir de las columnas y filas (variables --mosaico-cols y --mosaico-filas).
const VOLVER = { c: 1, f: 1 };
const DIAG = { c: 2, f: 1 };

function Mosaico({ items, onAbrir }) {
  const { w, h } = useTamanoVentana();
  const { cols, filas } = grilla(items.length + 3, w, h);
  const volver = VOLVER, diag = DIAG;

  useEffect(() => {
    const b = document.body;
    b.classList.add("con-mosaico");
    b.style.setProperty("--mosaico-cols", cols);
    b.style.setProperty("--mosaico-filas", filas);
    return () => b.classList.remove("con-mosaico");
  }, [cols, filas]);

  const lugares = acomodar(items.length, cols, filas, volver, diag);
  return (
    <div
      className="referentes-mosaico"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${filas}, minmax(0, 1fr))`,
      }}
    >
      <div
        className="referentes-mosaico-libre"
        aria-hidden="true"
        style={{ gridColumn: `1 / span ${volver.c}`, gridRow: `1 / span ${volver.f}` }}
      />
      <div
        className="referentes-mosaico-libre"
        aria-hidden="true"
        style={{
          gridColumn: `${cols - diag.c + 1} / span ${diag.c}`,
          gridRow: `${filas - diag.f + 1} / span ${diag.f}`,
        }}
      />
      {items.map((it, i) => (
        <button
          key={it.src}
          type="button"
          onClick={() => onAbrir(it)}
          aria-label={"Ver referente: " + it.titulo}
          style={lugares[i]}
        >
          <img src={it.src} alt={it.alt} loading="eager" />
        </button>
      ))}
    </div>
  );
}

export default function Referentes({ modo = "gif" }) {
  const [items, setItems] = useState(null);
  const [progreso, setProgreso] = useState(null); // { listas, total } mientras carga
  const [abierto, setAbierto] = useState(null);

  useEffect(() => {
    fetch(MD)
      .then((r) => r.text())
      .then((t) => {
        const lista = barajar(parsear(t));
        // El mosaico muestra las imágenes a medida que llegan.
        if (modo === "mosaico") return lista;
        // El GIF arranca solo cuando todas las imágenes están listas,
        // para que no aparezcan cuadros vacíos o a medio cargar.
        let listas = 0;
        setProgreso({ listas, total: lista.length });
        return Promise.all(
          lista.map((it) =>
            precargar(it).finally(() => setProgreso({ listas: ++listas, total: lista.length }))
          )
        ).then((cargados) => cargados.filter(Boolean));
      })
      .then(setItems)
      .catch(() => setItems([]));
  }, [modo]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") return setAbierto(null);
      // mosaico: con una tarjeta abierta, las flechas pasan a la anterior /
      // siguiente (da la vuelta). No se anuncia en la página.
      if (modo !== "mosaico" || !abierto || !items?.length) return;
      const paso = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!paso) return;
      e.preventDefault();
      const i = items.indexOf(abierto);
      setAbierto(items[(i + paso + items.length) % items.length]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modo, items, abierto]);

  if (!items)
    return (
      <p className="referentes-cargando" role="status">
        {progreso ? `cargando ${progreso.listas}/${progreso.total}` : "cargando"}
      </p>
    );
  if (!items.length) return <p>No se pudieron cargar los referentes.</p>;

  return (
    <>
      {modo === "mosaico" ? (
        <Mosaico items={items} onAbrir={setAbierto} />
      ) : (
        <Gif items={items} onAbrir={setAbierto} pausado={!!abierto} />
      )}
      {abierto && <Tarjeta item={abierto} onCerrar={() => setAbierto(null)} />}
    </>
  );
}
