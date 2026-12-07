import { createRoot } from "react-dom/client";
import "@xyflow/react/dist/style.css";
import "./diagrama.css";
import Diagrama from "./Diagrama.jsx";
import Marco from "./marco.jsx";
import Referentes from "./referentes.jsx";
import Biblio from "./biblio.jsx";
import Mano from "./mano.jsx";
import Portada from "./portada.jsx";
import { nodes, edges } from "./datos.js";

const portada = document.getElementById("portada");
if (portada) createRoot(portada).render(<Portada archivo={portada.dataset.md} cel={portada.dataset.modo === "cel"} />);

// diagrama de burbujas de la portada anterior (ya no se usa en index.html)
const inicio = document.getElementById("diagrama");
if (inicio) createRoot(inicio).render(<Diagrama nodes={nodes} edges={edges} />);

const marco = document.getElementById("diagrama-marco");
if (marco) createRoot(marco).render(<Marco archivo={marco.dataset.md} />);

const referentes = document.getElementById("referentes");
if (referentes) createRoot(referentes).render(<Referentes modo={referentes.dataset.modo} />);

const biblio = document.getElementById("biblio");
if (biblio) createRoot(biblio).render(<Biblio />);

const metodologia = document.getElementById("metodologia");
if (metodologia) createRoot(metodologia).render(<Mano archivo={metodologia.dataset.md} />);
