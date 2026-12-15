"use client";

import { BrandMark } from "@arquita/ui/components/brand-mark";
import { Button } from "@arquita/ui/components/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@arquita/ui/components/card";
import { Eye, EyeOff } from "@arquita/ui/components/icons";
import { Input } from "@arquita/ui/components/input";
import { Label } from "@arquita/ui/components/label";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";

function field(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

function errorMessage(error: { code?: string; status: number; message?: string }): string {
  if (error.code === "INVALID_USERNAME_OR_PASSWORD") return "Usuario o contraseña incorrectos";
  if (error.status === 429) return "Demasiados intentos. Esperá un momento y volvé a probar.";
  return "No pudimos iniciar sesión. Probá de nuevo.";
}

/** Accounts are created by an operator (pnpm user:create); there is no sign-up. */
export function LoginForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending(true);
    const { error } = await authClient.signIn.username({
      username: field(data, "username").trim(),
      password: field(data, "password"),
    });
    setPending(false);
    if (error) {
      toast.error(errorMessage(error));
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return (
    <div className="flex w-full max-w-sm flex-col gap-8">
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="grid size-9 place-items-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground"
        >
          <BrandMark />
        </span>
        <span className="font-serif text-xl font-semibold">Arquita</span>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">Ingresar</CardTitle>
          <CardDescription>Accedé con tu usuario del estudio.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Label htmlFor="username">Usuario</Label>
              <Input
                id="username"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Contraseña</Label>
              <div className="relative">
                <Input
                  id="password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="pr-10"
                  required
                />
                <button
                  type="button"
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                  aria-pressed={showPassword}
                  aria-controls="password"
                  onClick={() => setShowPassword((current) => !current)}
                  className="absolute top-0 right-0 grid size-9 place-items-center rounded-md text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  {showPassword ? (
                    <EyeOff className="size-[18px]" aria-hidden="true" />
                  ) : (
                    <Eye className="size-[18px]" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>
            <Button type="submit" disabled={pending}>
              Ingresar
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
