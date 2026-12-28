import { BrandMark } from "@arquita/ui/components/brand-mark";

import { Actions } from "./actions";
import { Arrow } from "./arrow";
import { Stop } from "./stop";
import { Way } from "./way";

export function Hero() {
  return (
    <section className="hero">
      <Stop name="inicio" />
      <Way piece="hero" layout="wide" />
      <span className="hero-mark">
        <BrandMark className="size-(--mark)" />
      </span>
      <div className="hero-text">
        <h1>Arquita</h1>
        <p className="hero-lead">
          Para contadores: elegís una gestión de ARCA y la hace para todos tus clientes juntos.
        </p>
        <Actions at="inicio" />
        <div className="hero-hook">
          <Way piece="hero" layout="phone" />
        </div>
      </div>
      <Arrow at="inicio" to="hoy">
        ¿Cuántas veces entrás a ARCA?
      </Arrow>
    </section>
  );
}
