import { AppWindow } from "./app-window";
import { Arrow } from "./arrow";
import { Stop } from "./stop";
import { Way } from "./way";

/** The 40 run inside the app. */
export function Run() {
  return (
    <section className="run">
      <Stop name="app" />
      <Stop name="gestion" />
      <div className="stage run-stage">
        {/* In the wide journey the app and the chats are one pinned scene, with the two pieces. */}
        <div className="way-pan">
          <Way piece="app" layout="wide" />
          <Way piece="chat" layout="wide" />
        </div>
        <Way piece="app" layout="phone" />
        <div className="captions">
          <div>
            <h2>Lanzás una vez. Los 40 quedan en cola.</h2>
            <p>Mis Comprobantes de noviembre, de todos.</p>
          </div>
          <div>
            <h2>Arquita entra a ARCA por cada uno.</h2>
            <p>Con su clave, y se trae sus comprobantes.</p>
          </div>
          <div>
            <h2>Podés cerrar la pantalla y seguir con lo tuyo.</h2>
            <p>
              Si ARCA se cae<span className="max-lg:hidden"> un momento</span>, reintenta sola.
            </p>
          </div>
          <div>
            <h2>Los 40, listos. Bajás todo junto.</h2>
            <p>80 archivos en un solo ZIP.</p>
          </div>
          <div>
            <h2>Y el archivo de cada uno, a mano.</h2>
          </div>
        </div>
        <AppWindow />
      </div>
      <Arrow at="gestion" to="chat-1">
        ¿Y cuando te escriben?
      </Arrow>
    </section>
  );
}
