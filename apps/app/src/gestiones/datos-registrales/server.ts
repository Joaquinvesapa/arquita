import "server-only";
import { datosRegistrales } from "@arquita/arca/operations/datos-registrales";

import { sistemaRegistralServer } from "../sistema-registral-server.ts";

export const datosRegistralesServer = sistemaRegistralServer(
  datosRegistrales,
  "Alguna de las personas elegidas no se puede usar para Datos registrales.",
);
