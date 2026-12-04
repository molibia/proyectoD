// Utilidades para que líneas y óvalos parezcan dibujados a mano.

const azar = (a, b) => a + Math.random() * (b - a);

// ---------- Óvalos irregulares ----------

// Deformación de una burbuja: unas pocas ondas suaves alrededor del contorno
// (amplitud relativa al radio) y un trazo que no cierra exacto.
export function formaBurbuja() {
  return {
    ondas: [2, 3, 4].map((k) => ({
      k,
      a: azar(0.012, 0.03) / (k - 1) * 1.6,
      fase: azar(0, Math.PI * 2),
    })),
    inicio: azar(0, Math.PI * 2), // dónde "apoya el lápiz"
    sobra: azar(0.12, 0.35), // cuánto pasa de largo al cerrar (radianes)
    deriva: azar(-0.025, 0.025), // el final queda un poco afuera o adentro
    presion: presion(), // variación de grosor del trazo
  };
}

// Radio del óvalo deformado en el ángulo `th` (centro en 0,0).
export function radio(forma, rx, ry, th) {
  const base = 1 / Math.hypot(Math.cos(th) / rx, Math.sin(th) / ry);
  const ruido = forma
    ? forma.ondas.reduce((s, o) => s + o.a * Math.cos(o.k * th + o.fase), 0)
    : 0;
  return base * (1 + ruido);
}

const ruta = (pts, cerrar) =>
  pts.map((p, i) => (i ? "L" : "M") + p.x.toFixed(1) + "," + p.y.toFixed(1)).join("") +
  (cerrar ? "Z" : "");

// Caminos SVG del óvalo: `trazo` que se pasa un poco al cerrar y `relleno`
// que sigue exactamente la primera vuelta del trazo (así nunca asoma por fuera
// del borde ni deja huecos, cosa que se nota en la burbuja rellena del centro).
export function caminosBurbuja(forma, w, h, grosor = 3.2) {
  const rx = w / 2 - grosor / 2;
  const ry = h / 2 - grosor / 2;
  const cx = w / 2;
  const cy = h / 2;
  const N = 120;
  const vuelta = Math.PI * 2;
  const total = vuelta + forma.sobra;
  const M = Math.ceil(N * (total / vuelta));
  const trazo = [];
  for (let i = 0; i <= M; i++) {
    const ang = (i / M) * total;
    // La deriva solo aparece en el último tramo, al cerrar (curva suave 0→1).
    const v = Math.min(1, Math.max(0, (ang - vuelta * 0.75) / (total - vuelta * 0.75)));
    const th = forma.inicio + ang;
    const r = radio(forma, rx, ry, th) * (1 + forma.deriva * v * v * (3 - 2 * v));
    trazo.push({ x: cx + r * Math.cos(th), y: cy + r * Math.sin(th), ang });
  }
  const relleno = trazo.filter((p) => p.ang < vuelta);
  return { relleno: ruta(relleno, true), trazo: cinta(trazo, grosor, forma.presion) };
}

// ---------- Trazo de plumón ----------
// Inspirado en líneas hechas con plumón: curvas amplias y seguras (sin temblor
// fino) y un grosor casi parejo que cambia apenas con la presión de la mano.

// Variación de grosor: ondas lentas (largo en píxeles) alrededor de 1.
export function presion() {
  return [
    { a: azar(0.08, 0.14), l: azar(160, 320), fase: azar(0, Math.PI * 2) },
    { a: azar(0.03, 0.06), l: azar(60, 110), fase: azar(0, Math.PI * 2) },
  ];
}

// Gesto de una línea: un arco suave (fracción del largo) y un poco de "S".
export function gesto() {
  return {
    arco: azar(0.012, 0.03) * (Math.random() < 0.5 ? -1 : 1),
    ese: azar(-0.008, 0.008),
    presion: presion(),
  };
}

// Muestrea una lista de segmentos bézier cúbicos [b, c1, c2, c].
function muestrear(segs, paso = 4) {
  const pts = [];
  for (const [b, c1, c2, c] of segs) {
    const largo = Math.hypot(c.x - b.x, c.y - b.y) + 1;
    const n = Math.max(4, Math.ceil(largo / paso));
    for (let i = pts.length ? 1 : 0; i <= n; i++) {
      const t = i / n;
      const mt = 1 - t;
      const f = (k) => mt ** 3 * b[k] + 3 * mt ** 2 * t * c1[k] + 3 * mt * t ** 2 * c2[k] + t ** 3 * c[k];
      pts.push({ x: f("x"), y: f("y") });
    }
  }
  return pts;
}

// Normales y largo acumulado de una polilínea.
function recorrer(pts) {
  const s = [0];
  for (let i = 1; i < pts.length; i++)
    s.push(s[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const n = pts.map((_, i) => {
    const a = pts[Math.max(i - 1, 0)];
    const b = pts[Math.min(i + 1, pts.length - 1)];
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: -(b.y - a.y) / d, y: (b.x - a.x) / d };
  });
  return { s, n, L: s[s.length - 1] || 1 };
}

// Contorno relleno de un trazo de grosor variable, con puntas redondeadas.
function cinta(pts, grosor, ondas) {
  const { s, n, L } = recorrer(pts);
  const izq = [];
  const der = [];
  pts.forEach((p, i) => {
    const u = s[i] / L;
    // Un poco más delgado justo al apoyar y al levantar el plumón.
    const puntas = 0.8 + 0.2 * Math.min(1, u * 12, (1 - u) * 12);
    const var_ = ondas.reduce((acc, o) => acc + o.a * Math.sin((s[i] / o.l) * Math.PI * 2 + o.fase), 1);
    const h = (grosor / 2) * puntas * var_;
    izq.push({ x: p.x + n[i].x * h, y: p.y + n[i].y * h });
    der.push({ x: p.x - n[i].x * h, y: p.y - n[i].y * h });
  });
  const f = (q) => q.x.toFixed(2) + "," + q.y.toFixed(2);
  const r0 = Math.hypot(izq[0].x - der[0].x, izq[0].y - der[0].y) / 2 || 0.1;
  const k = pts.length - 1;
  const r1 = Math.hypot(izq[k].x - der[k].x, izq[k].y - der[k].y) / 2 || 0.1;
  return (
    "M" + f(izq[0]) +
    izq.slice(1).map((q) => "L" + f(q)).join("") +
    `A${r1.toFixed(2)},${r1.toFixed(2)} 0 0 0 ` + f(der[k]) +
    der.slice(0, -1).reverse().map((q) => "L" + f(q)).join("") +
    `A${r0.toFixed(2)},${r0.toFixed(2)} 0 0 0 ` + f(izq[0]) + "Z"
  );
}

// Línea de plumón sobre la curva `segs`: se arquea un poco (sin mover los
// extremos, para que las flechas sigan en el borde) y varía su grosor.
// Devuelve el contorno relleno (`cinta`) y la línea central (`centro`).
export function trazoPlumon(segs, g, grosor = 2.6) {
  const base = muestrear(segs);
  const { n, s, L } = recorrer(base);
  const desvio = Math.min(L * Math.abs(g.arco), 14) * Math.sign(g.arco);
  const pts = base.map((p, i) => {
    const u = s[i] / L;
    const off = desvio * Math.sin(Math.PI * u) + L * g.ese * Math.sin(2 * Math.PI * u);
    return { x: p.x + n[i].x * off, y: p.y + n[i].y * off };
  });
  return { cinta: cinta(pts, grosor, g.presion), centro: ruta(pts, false) };
}
