import { Button } from "@arquita/ui/components/button";
import type { ReactNode } from "react";

import { type Client, carolina, digits, losAlamos, raul } from "../lib/clients";
import { Person, Receipts } from "./app-window";
import { Arrow } from "./arrow";
import { Icon } from "./icon";
import { Stop } from "./stop";
import { Way } from "./way";

/** A client asks for something, and the gestión beside the chat has what to answer with. */
export function Messages() {
  return (
    <section className="messages">
      <div className="stage messages-stage">
        <Way piece="chat" layout="wide" />
        <Way piece="chat" layout="phone" />
        <h2 className="messages-title">
          Después llegan los mensajes. Y ya tenés con qué contestar.
        </h2>
        <div className="rounds">
          <Round
            chat={{
              from: "Carolina Sosa",
              initials: "CS",
              day: "Martes 1 de diciembre",
              asks: [
                ["hola Pau! me pasás las facturas de noviembre?", "11:32"],
                ["es para el banco, hoy si podés", "11:32"],
              ],
              file: [receiptsFile, "Excel · 12 KB", "11:34"],
              answer: ["Ahí van, Caro. Son tres.", "11:34"],
              thanks: ["genia, gracias!!", "11:35"],
            }}
            name="Mis Comprobantes"
            what="Los comprobantes de un período, emitidos, recibidos o los dos."
          >
            <div className="panel panel-receipts">
              <PanelHead columns={["Cliente → persona", "Estado", "Comprobantes y archivos"]} />
              <PanelClient client={carolina} state="Listo">
                <Receipts count={carolina.receipts} />
              </PanelClient>
              <table className="receipts-table">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Emisor o receptor</th>
                    <th>Importe total</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map(([date, type, other, amount]) => (
                    <tr key={date}>
                      <td>{date}</td>
                      <td>{type}</td>
                      <td>{other}</td>
                      <td>{amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="panel-file">{receiptsFile}</p>
            </div>
          </Round>
          <Round
            chat={{
              from: "Distribuidora Los Álamos SRL",
              initials: "LÁ",
              day: "Jueves 3 de diciembre",
              asks: [
                ["Buen día Paula, para cobrar me piden la constancia de inscripción", "9:12"],
                ["la tenés a mano?", "9:12"],
              ],
              file: [
                `constancia-inscripcion_${digits(losAlamos.cuit)}_2026-12-03.pdf`,
                "PDF · 58 KB",
                "9:15",
              ],
              answer: ["Va. Vence el lunes, después te paso la nueva.", "9:15"],
              thanks: ["buenísimo, la mando ya", "9:16"],
            }}
            name="Constancia de inscripción"
            what="El PDF oficial y hasta cuándo vale. Te avisa cuando está por vencer."
          >
            <div className="panel">
              <PanelHead columns={["Cliente → persona", "Estado", "Constancias en PDF"]} />
              <PanelClient client={losAlamos} state="Listo">
                1 PDF
              </PanelClient>
              <div className="certificate">
                <Icon name="file" />
                <p>
                  <b>Inscripción</b>
                  <span>
                    Vigente hasta <strong>07/12/2026</strong>
                  </span>
                  <span className="certificate-soon">Vence pronto · 4 días</span>
                </p>
                <Button
                  asChild
                  variant="outline"
                  className="h-11 rounded-lg text-muted-foreground has-[>svg]:px-3.5 lg:h-10 lg:text-foreground lg:has-[>svg]:px-4.5"
                >
                  <span aria-hidden="true" className="text-[15px]">
                    <Icon name="download" />
                    PDF
                  </span>
                </Button>
              </div>
            </div>
          </Round>
          <Round
            chat={{
              from: "Raúl Benítez",
              initials: "RB",
              day: "Miércoles 9 de diciembre",
              asks: [
                ["Paula una consulta, debo algo del monotributo?", "17:48"],
                ["me parece que un mes se me pasó", "17:49"],
              ],
              file: [accountFile, "Excel · 14 KB", "17:53"],
              answer: ["Fueron dos: octubre y noviembre. Son $\u00a040.230,15.", "17:53"],
              thanks: ["uh, hoy lo pago. gracias!", "17:55"],
            }}
            name="CCMA"
            what="La cuenta corriente de monotributistas y autónomos, de hasta 48 meses."
          >
            <div className="panel">
              <PanelHead columns={["Persona", "Estado", "Archivos"]} />
              <PanelClient client={raul} state="Completado">
                Excel · 14 KB
              </PanelClient>
              <table className="account-table">
                <thead>
                  <tr>
                    <th>Período</th>
                    <th>Concepto</th>
                    <th>Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {account.map(([month, concept, balance]) => (
                    <tr key={month}>
                      <td>{month}</td>
                      <td>{concept}</td>
                      <td>{balance}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={2}>
                      Totales
                    </th>
                    <td>-$ 40.230,15</td>
                  </tr>
                </tfoot>
              </table>
              <p className="panel-file">{accountFile}</p>
            </div>
          </Round>
        </div>
      </div>
      <Stop name="chat-1" />
      <Arrow at="chat-1" to="chat-2">
        ¿Y si te piden la constancia?
      </Arrow>
      <Stop name="chat-2" />
      <Arrow at="chat-2" to="chat-3">
        ¿Y si preguntan cuánto deben?
      </Arrow>
      <Stop name="chat-3" />
      <Arrow at="chat-3" to="claves">
        ¿Y las claves de mis clientes?
      </Arrow>
    </section>
  );
}

const receiptsFile = `mis-comprobantes_${digits(carolina.cuit)}_emitidos_2026-11-01_2026-11-30.xlsx`;
const accountFile = `CCMA_${digits(raul.cuit)}_2026-01_2026-11.xlsx`;

const receipts = [
  ["03/11/2026", "Factura C", "Panificadora San Cayetano SA", "$ 148.500,00"],
  ["12/11/2026", "Factura C", "Distribuidora Los Álamos SRL", "$ 92.300,00"],
  ["27/11/2026", "Nota de crédito C", "Transportes del Litoral SAS", "$ 14.000,00"],
] as const;

const account = [
  ["09/2026", "Impuesto integrado", "$ 0,00"],
  ["10/2026", "Aportes SIPA", "-$ 18.240,15"],
  ["11/2026", "Obra social", "-$ 21.990,00"],
] as const;

type Message = [text: string, time: string];
type Chat = {
  from: string;
  initials: string;
  day: string;
  asks: Message[];
  file: [name: string, size: string, time: string];
  answer: Message;
  thanks: Message;
};

function Round({
  chat,
  name,
  what,
  children,
}: {
  chat: Chat;
  name: string;
  what: string;
  children: ReactNode;
}) {
  const [file, size, sent] = chat.file;
  return (
    <div className="round">
      <div className="chat">
        <div className="chat-talk">
          <div className="chat-who">
            <i aria-hidden="true">{chat.initials}</i>
            <b>{chat.from}</b>
          </div>
          <div className="chat-messages">
            <span className="chat-day">{chat.day}</span>
            {chat.asks.map((message) => (
              <Bubble key={message[0]} message={message} />
            ))}
            <div className="chat-file">
              <Icon name="file" />
              <b>{file}</b>
              <small>
                {size}
                <time>{sent}</time>
              </small>
            </div>
            <Bubble message={chat.answer} mine />
            <Bubble message={chat.thanks} />
          </div>
        </div>
        <div className="chat-write" aria-hidden="true">
          Escribí un mensaje
          <Icon name="up" />
        </div>
      </div>
      <i className="way-link way-link-ask" />
      <div className="answer">
        <h3>{name}</h3>
        <p>{what}</p>
        {children}
      </div>
      <i className="way-link way-link-back" />
      <i className="way-link way-link-down" />
    </div>
  );
}

function Bubble({ message, mine }: { message: Message; mine?: boolean }) {
  const [text, time] = message;
  return (
    <p className={mine ? "bubble bubble-mine" : "bubble"}>
      {text} <time>{time}</time>
    </p>
  );
}

function PanelHead({ columns }: { columns: string[] }) {
  return (
    <div className="row row-head" aria-hidden="true">
      {columns.map((column) => (
        <span key={column}>{column}</span>
      ))}
    </div>
  );
}

function PanelClient({
  client,
  state,
  children,
}: {
  client: Client;
  state: string;
  children: ReactNode;
}) {
  return (
    <div className="row panel-client">
      <Person name={client.name} cuit={client.cuit} />
      <u className="pill pill-ready">{state}</u>
      <span className="panel-note">{children}</span>
    </div>
  );
}
