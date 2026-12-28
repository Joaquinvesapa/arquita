import { BrandMark } from "@arquita/ui/components/brand-mark";
import { Button } from "@arquita/ui/components/button";

import { LOGIN_URL } from "../links";
import { Actions } from "./actions";
import { Icon } from "./icon";
import { Stop } from "./stop";
import { Way } from "./way";

/** The card of the beginning, with its work done, and the two buttons. */
export function End() {
  return (
    <section className="end">
      <Stop name="final" />
      <Way piece="end" layout="wide" />
      <div className="end-hook">
        <Way piece="end" layout="phone" />
      </div>
      <div className="sheet end-sheet">
        <p className="sheet-note">El mismo estudio, con Arquita.</p>
        <p className="number">
          <span>40</span> <s>de 40</s>
        </p>
        <p className="sheet-line">Elegir, lanzar, descargar.</p>
      </div>
      <h2>Cargalos una vez. Lanzá cuando quieras.</h2>
      <div className="end-actions">
        <Way piece="button" layout="phone" />
        <Actions at="final" />
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div>
        <span className="brand">
          <span className="stamp">
            <BrandMark />
          </span>
          Arquita
        </span>
        <p>Gestiones en ARCA para estudios contables</p>
        <a className="footer-up" href="#inicio" data-at="final">
          <i>
            <Icon name="up" />
          </i>
          Volver arriba
        </a>
        <Button
          asChild
          variant="outline"
          className="h-10 rounded-lg px-4.5 text-foreground max-lg:hidden"
        >
          <a href={LOGIN_URL} data-at="final">
            Ingresar
          </a>
        </Button>
      </div>
    </footer>
  );
}
