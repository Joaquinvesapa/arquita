import { Arrow } from "./arrow";
import { Icon } from "./icon";
import { Stop } from "./stop";
import { Way } from "./way";

/** How the claves are kept. */
export function Keys() {
  return (
    <section className="keys">
      <Stop name="claves" />
      <Way piece="keys" layout="wide" />
      <p className="keys-more">Se van sumando gestiones de a una.</p>
      <div className="keys-stage">
        <div className="keys-text">
          <h2>Le estás confiando la clave fiscal de tus clientes.</h2>
          <p>
            Se guarda cifrada con AES-256-GCM y nunca se muestra en el navegador. Cada contador ve
            solo sus clientes.
          </p>
          <p>Si una clave está mal, te avisa cuál es y sigue con el resto.</p>
        </div>
        <div className="keys-hook">
          <Way piece="keys" layout="phone" />
        </div>
        <dl className="cipher">
          <dt>
            <Icon name="hidden" />
            Lo que ves en pantalla
          </dt>
          <dd>••••••••••••</dd>
          <dt>
            <Icon name="lock" />
            Lo que se guarda (ejemplo)
          </dt>
          <dd>9f3a c07e 51bd e2a8 4c19 …</dd>
        </dl>
      </div>
      <Arrow at="claves" to="final">
        ¿Y cómo empiezo?
      </Arrow>
    </section>
  );
}
