import { BrandMark } from "@arquita/ui/components/brand-mark";
import { Button } from "@arquita/ui/components/button";

import { clients } from "../lib/clients";
import { Icon } from "./icon";

const zipButton = "h-11.5 rounded-lg text-base lg:h-11 has-[>svg]:px-5 lg:text-[13px]";

/**
 * A drawing of the app while a gestión runs over the 40 clients: what it shows is for the eyes,
 * the texts beside it say the same, so a screen reader does not hear it.
 */
export function AppWindow() {
  return (
    <div className="window" aria-hidden="true">
      <div className="window-side">
        <span className="brand">
          <span className="stamp">
            <BrandMark />
          </span>
          Arquita
        </span>
        <span>Panel</span>
        <span>Clientes</span>
        <span>Servicios</span>
        <span className="window-side-on">
          Gestiones <em className="run-before">1</em>
        </span>
        <span className="window-side-off">Archivos</span>
        <small>Estudio</small>
        <span>Mi perfil</span>
        <span className="window-side-off">Configuración</span>
      </div>
      <div className="window-bar">
        <span className="window-menu">
          <Icon name="menu" />
          Menú
        </span>
        <span className="stamp">
          <BrandMark />
        </span>
        <span className="window-user">
          <i>PR</i>Paula Ríos
        </span>
      </div>
      <div className="window-main">
        <div className="window-crumb">Gestiones / Mis Comprobantes · 01/12/2026</div>
        <div className="window-title">
          <b>Mis Comprobantes</b>
          <span className="window-launched">Lanzada el 01/12/2026 a las 09:14 por Paula Ríos</span>
          <span className="overlap">
            <span className="pill pill-running run-before">En curso</span>
            <span className="pill pill-ready run-after">Completada</span>
          </span>
          <Button
            asChild
            variant="outline"
            className="window-again h-10 rounded-lg px-4.5 text-[15px] max-[82.49rem]:hidden"
          >
            <span>Volver a lanzar</span>
          </Button>
        </div>
        <div className="window-summary">
          <div className="window-facts">
            <span>
              <b>Período</b>01/11/2026 – 30/11/2026
            </span>
            <span>
              <b>Tipos</b>Emitidos
            </span>
            <span>
              <b>Clientes</b>40
            </span>
            <span>
              <b>Personas (trabajos)</b>40
            </span>
          </div>
          <div className="progress">
            <span className="progress-count">
              <span>
                {Array.from({ length: 41 }, (_, i) => (
                  <i key={i}>{i}</i>
                ))}
              </span>
            </span>
            <span> de 40 trabajos listos</span>
            <small className="run-before">Podés cerrar esta pantalla.</small>
          </div>
          <div className="progress-bar">
            <i />
            <i className="run-after" />
          </div>
        </div>
        <div className="window-actions">
          <span className="chip chip-on">Todos 40</span>
          <span className="chip run-after">Listos 40</span>
          <span className="window-files run-after">80 archivos</span>
          <span className="overlap window-zip">
            <Button asChild variant="outline" className={zipButton}>
              <span>
                <Icon name="download" />
                Descargar todo (ZIP)
              </span>
            </Button>
            <Button asChild className={`run-after ${zipButton}`}>
              <span>
                <Icon name="download" />
                Descargar todo (ZIP)
              </span>
            </Button>
          </span>
        </div>
        <div className="window-table">
          <div className="row row-head">
            <span>Cliente → persona</span>
            <span>Estado</span>
            <span>Comprobantes y archivos</span>
          </div>
          <div className="window-rows">
            <Rows />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The 40 rows, and over them their three states as columns: the ones in queue, a gap of two rows
 * with the ones running, and the ones ready. With the scroll only the columns move, a row at a
 * time, which looks like each row changing its state and costs a few layers instead of 40 rows.
 */
function Rows() {
  return (
    <div className="rows">
      {clients.map(({ name, cuit }) => (
        <div key={cuit} className="row">
          <Person name={name} cuit={cuit} />
        </div>
      ))}
      <div className="states states-queued">
        {clients.map(({ cuit }) => (
          <span key={cuit}>
            <u className="pill">En cola</u>
          </span>
        ))}
      </div>
      <div className="states states-running">
        <div>
          {clients.map(({ cuit }) => (
            <span key={cuit}>
              <u className="pill pill-running" />
            </span>
          ))}
        </div>
      </div>
      <div className="states states-ready">
        <div>
          {clients.map(({ cuit, receipts }) => (
            <span key={cuit}>
              <u className="pill pill-ready">Listo</u>
              <Receipts count={receipts} />
            </span>
          ))}
        </div>
      </div>
      <i className="rows-hers" />
    </div>
  );
}

export function Person({ name, cuit }: { name: string; cuit: string }) {
  return (
    <span className="person">
      <b>{name}</b>
      <span>{cuit}</span>
    </span>
  );
}

export function Receipts({ count }: { count: number }) {
  return (
    <span className="receipts">
      <span>{count} comprobantes</span>
      <em>CSV de ARCA</em>
      <em>Excel</em>
    </span>
  );
}
