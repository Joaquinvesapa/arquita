import { Badge } from "@arquita/ui/components/badge";
import { BrandMark } from "@arquita/ui/components/brand-mark";
import { Button } from "@arquita/ui/components/button";

const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3001";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col items-start justify-center gap-6 px-6">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-9 place-items-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground"
        >
          <BrandMark />
        </span>
        <span className="font-serif text-xl font-semibold">Arquita</span>
      </div>
      <Badge variant="secondary">Para estudios contables</Badge>
      <h1 className="font-serif text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
        Automatizá las gestiones de ARCA de todos tus clientes
      </h1>
      <p className="text-lg text-pretty text-muted-foreground">
        Cargá a tus clientes una sola vez y ejecutá operaciones masivas en ARCA, como descargar Mis
        Comprobantes, sin entrar cliente por cliente.
      </p>
      <Button asChild size="lg">
        <a href={`${appUrl}/login`}>Ingresar</a>
      </Button>
    </main>
  );
}
