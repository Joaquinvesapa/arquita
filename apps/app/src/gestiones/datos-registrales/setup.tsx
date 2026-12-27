"use client";

import { SistemaRegistralSetup } from "../sistema-registral-setup.tsx";
import type { LauncherProps } from "../types.ts";
import { datosRegistrales } from "./meta.ts";

export function DatosRegistralesSetup({ clients }: LauncherProps) {
  return (
    <SistemaRegistralSetup
      meta={datosRegistrales}
      clients={clients}
      confirm={[
        ["Qué obtenés", "1 PDF por persona, tal cual lo exporta ARCA"],
        ["Se guarda", "183 días desde la descarga"],
      ]}
    />
  );
}
