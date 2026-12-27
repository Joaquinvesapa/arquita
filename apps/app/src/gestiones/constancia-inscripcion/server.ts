import "server-only";
import { constanciaInscripcion } from "@arquita/arca/operations/constancia-inscripcion";

import { sistemaRegistralServer } from "../sistema-registral-server.ts";

export const constanciaServer = sistemaRegistralServer(
  constanciaInscripcion,
  "Alguna de las personas elegidas no se puede usar para la Constancia de inscripción.",
);
