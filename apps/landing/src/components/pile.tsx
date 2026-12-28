import { Button } from "@arquita/ui/components/button";

import { ARRIVALS, FLIGHTS, pileKeyframes } from "../lib/pile-motion";
import { bigButton } from "./actions";
import { Arrow } from "./arrow";
import { Stop } from "./stop";
import { Way } from "./way";

/** One of forty, the pile that grows, and the question that turns it into one sheet. */
export function Pile() {
  return (
    <section className="pile-scene">
      <style>{pileKeyframes}</style>
      <Stop name="hoy" />
      <Way piece="pile" layout="wide" />
      <div className="pile-stage">
        <h2 className="pile-title">Dejá de entrar a ARCA cliente por cliente.</h2>
        <Way piece="pile" layout="phone" />
        <div className="pile">
          <div className="sheet pile-front">
            <p className="sheet-note">Un estudio de ejemplo, con 40 clientes. Así es hoy.</p>
            <p className="sr-only">Cliente 1 de 40.</p>
            <div className="number" aria-hidden="true">
              <span className="pile-digits">
                {Array.from({ length: 40 }, (_, i) => (
                  <b key={i}>{i + 1}</b>
                ))}
              </span>
              <s>de 40</s>
            </div>
            <p className="sheet-line pile-line">
              <span>Su clave, entrar, buscar, descargar, salir.</span>
              <span className="pile-line-key" aria-hidden="true">
                ¿Cuál era la clave? Buscarla. Y entrar.
              </span>
              <span className="pile-line-period" aria-hidden="true">
                Período equivocado. De nuevo a buscar.
              </span>
            </p>
          </div>
          <div className="pile-sheets" aria-hidden="true">
            {ARRIVALS.map((px, i) => (
              <i key={px} style={{ "--n": i + 1, "--arrival": `${px}px` }} />
            ))}
          </div>
          {Array.from({ length: FLIGHTS }, (_, i) => (
            <i
              key={i}
              className="pile-flight"
              style={{
                "--turn": i,
                "--flight": `pile-flight-${i}`,
                "--flight-phone": i < 3 ? `pile-flight-phone-${i}` : "none",
              }}
            />
          ))}
        </div>
      </div>
      <Arrow at="hoy" to="vez">
        ¿Y los otros 39?
      </Arrow>
      <Stop name="vez" />
      <div className="question">
        <div className="question-sheet">
          <h2>¿Y si fuera una sola vez?</h2>
          <p>
            Cargás cada cliente una vez, con su{" "}
            <span className="max-lg:hidden">CUIT, su condición frente al IVA y su </span>clave
            fiscal. Después<span className="max-lg:hidden">, esto</span>:
          </p>
          <Button asChild className={bigButton}>
            <a href="#gestion" data-at="vez" data-via="app">
              Lanzar para 40 clientes
            </a>
          </Button>
        </div>
      </div>
    </section>
  );
}
