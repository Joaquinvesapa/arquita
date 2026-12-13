"use client";

import { Button } from "@gestion-arca/ui/components/button";
import { Input } from "@gestion-arca/ui/components/input";
import { Label } from "@gestion-arca/ui/components/label";
import { CircleAlert, Info, Trash2, Upload } from "@gestion-arca/ui/components/sidebar";
import { cn } from "@gestion-arca/ui/lib/utils";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { z } from "zod";

import { updateProfile, type ProfileErrors, type ProfileField } from "@/app/(app)/perfil/actions";
import { useUnsavedChanges } from "@/components/use-unsaved-changes";
import { profileInitials } from "@/lib/display-name";
import { validateEmail, validateFirstName, validateLastName } from "@/lib/profile";
import { validateUsername } from "@/lib/user-accounts";

const uploadResponse = z.object({ image: z.string().optional(), error: z.string().optional() });

type Values = Record<ProfileField, string>;

const FIELDS: readonly ProfileField[] = ["firstName", "lastName", "email", "username"];

function validate(values: Values): ProfileErrors {
  const errors: ProfileErrors = {};
  const checks: Record<ProfileField, string | null> = {
    firstName: validateFirstName(values.firstName),
    lastName: validateLastName(values.lastName),
    email: validateEmail(values.email),
    username: validateUsername(values.username.trim()),
  };
  for (const name of FIELDS) {
    const message = checks[name];
    if (message) errors[name] = message;
  }
  return errors;
}

export function changeCountText(count: number): string {
  if (count === 0) return "Sin cambios";
  return count === 1 ? "1 cambio sin guardar" : `${count} cambios sin guardar`;
}

function Avatar({
  imageUrl,
  initials,
  className,
}: {
  imageUrl: string | null;
  initials: string;
  className: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center overflow-hidden rounded-full bg-primary font-semibold text-primary-foreground",
        className,
      )}
    >
      {imageUrl ? (
        // oxlint-disable-next-line nextjs/no-img-element -- authenticated avatar, no optimization needed.
        <img src={imageUrl} alt="" className="size-full object-cover" />
      ) : (
        initials
      )}
    </span>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="flex items-start gap-1.5 text-[13px] font-medium text-destructive">
      <CircleAlert className="mt-0.5 size-4 flex-none" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

type ProfileFormProps = {
  userId: string;
  initial: Values;
  imageUrl: string | null;
  /** The profile is not complete yet (S2): shows the onboarding callout. */
  incomplete: boolean;
};

export function ProfileForm({ initial, imageUrl: initialImage, incomplete }: ProfileFormProps) {
  const router = useRouter();
  const [saved, setSaved] = React.useState<Values>(initial);
  const [values, setValues] = React.useState<Values>(initial);
  const [errors, setErrors] = React.useState<ProfileErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();
  const [imageUrl, setImageUrl] = React.useState<string | null>(initialImage);
  const [photoBusy, setPhotoBusy] = React.useState(false);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const refs = {
    firstName: React.useRef<HTMLInputElement>(null),
    lastName: React.useRef<HTMLInputElement>(null),
    email: React.useRef<HTMLInputElement>(null),
    username: React.useRef<HTMLInputElement>(null),
  } satisfies Record<ProfileField, React.RefObject<HTMLInputElement | null>>;

  const changed = FIELDS.filter((name) => values[name] !== saved[name]).length;
  const dirty = changed > 0;
  useUnsavedChanges(dirty, "tu perfil");

  function setField(field: ProfileField, value: string) {
    const next = { ...values, [field]: value };
    setValues(next);
    // An already shown error follows the typing; untouched fields stay quiet until submit.
    if (errors[field]) setErrors((current) => ({ ...current, [field]: validate(next)[field] }));
  }

  function focusFirstInvalid(found: ProfileErrors) {
    const first = FIELDS.find((name) => found[name]);
    if (first) refs[first].current?.focus();
  }

  function discard() {
    setValues(saved);
    setErrors({});
    setFormError(null);
    refs.firstName.current?.focus();
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    setFormError(null);
    if (Object.keys(found).length > 0) {
      focusFirstInvalid(found);
      return;
    }
    startSaving(async () => {
      const result = await updateProfile(values);
      if (!result.ok) {
        setErrors(result.errors);
        setFormError(result.formError ?? null);
        focusFirstInvalid(result.errors);
        return;
      }
      const clean: Values = {
        firstName: values.firstName.trim(),
        lastName: values.lastName.trim(),
        email: values.email.trim().toLowerCase(),
        username: values.username.trim(),
      };
      setSaved(clean);
      setValues(clean);
      setErrors({});
      if (incomplete && result.complete) {
        toast.success("Perfil completo. Ya podés usar gestión arca.", {
          action: { label: "Ir al panel", onClick: () => router.push("/") },
        });
      } else {
        toast.success("Perfil guardado");
      }
      router.refresh();
    });
  }

  async function uploadPhoto(file: File) {
    setPhotoBusy(true);
    try {
      const body = new FormData();
      body.set("photo", file);
      const response = await fetch("/api/avatar", { method: "POST", body });
      const data: unknown = await response.json().catch(() => ({}));
      const parsed = uploadResponse.safeParse(data);
      const image = parsed.success ? parsed.data.image : undefined;
      if (!response.ok || !image) {
        toast.error(
          (parsed.success && parsed.data.error) || "No pudimos subir la foto. Probá de nuevo.",
        );
        return;
      }
      setImageUrl(image);
      toast.success("Foto actualizada");
      router.refresh();
    } catch {
      toast.error("No pudimos subir la foto. Probá de nuevo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    try {
      const response = await fetch("/api/avatar", { method: "DELETE" });
      if (!response.ok) {
        toast.error("No pudimos quitar la foto. Probá de nuevo.");
        return;
      }
      setImageUrl(null);
      toast.success("Foto quitada");
      router.refresh();
    } catch {
      toast.error("No pudimos quitar la foto. Probá de nuevo.");
    } finally {
      setPhotoBusy(false);
    }
  }

  const typedUsername = values.username.trim();
  const showUsernameNote =
    typedUsername !== "" &&
    typedUsername.toLowerCase() !== saved.username.toLowerCase() &&
    validateUsername(typedUsername) === null;
  const previewName = `${values.firstName} ${values.lastName}`.trim();

  const ids = {
    firstName: "fn",
    lastName: "ln",
    email: "email",
    username: "un",
  } satisfies Record<ProfileField, string>;

  function inputProps(name: ProfileField) {
    return {
      id: ids[name],
      name,
      value: values[name],
      ref: refs[name],
      onChange: (event: React.ChangeEvent<HTMLInputElement>) => setField(name, event.target.value),
      "aria-invalid": errors[name] ? true : undefined,
    };
  }

  return (
    <div className="flex flex-col gap-6">
      {incomplete ? (
        <div
          role="note"
          className="flex gap-3 rounded-[10px] border border-border bg-accent px-4 py-3.5"
        >
          <Info className="mt-0.5 size-5 flex-none text-primary" aria-hidden="true" />
          <div className="flex flex-col text-sm">
            <b className="font-semibold">Completá tu perfil para empezar</b>
            <span className="text-muted-foreground">
              Cargá tu nombre, tu apellido y un email. Después vas a poder cargar clientes y lanzar
              gestiones.
            </span>
          </div>
        </div>
      ) : null}
      <div className="grid items-start gap-10 lg:grid-cols-[300px_minmax(0,640px)]">
        <aside
          aria-labelledby="h-prev"
          className="flex flex-col items-start gap-1.5 rounded-[10px] border border-border bg-card p-6 lg:sticky lg:top-0"
        >
          <p
            id="h-prev"
            className="text-xs font-semibold tracking-wide text-muted-foreground uppercase"
          >
            Así te ven en gestión arca
          </p>
          <Avatar
            imageUrl={imageUrl}
            initials={profileInitials(values.firstName, values.lastName, values.username)}
            className="mt-2 size-[120px] text-4xl"
          />
          <p className="mt-3 font-serif text-[22px] leading-tight font-semibold [overflow-wrap:anywhere]">
            {previewName || "Sin nombre"}
          </p>
          <p className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
            @{typedUsername || "usuario"}
            <br />
            {values.email.trim() || "Sin email"}
          </p>
          <div className="mt-4 mb-1 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={photoBusy}
              onClick={() => fileRef.current?.click()}
            >
              <Upload aria-hidden="true" />
              {imageUrl ? "Cambiar foto" : "Subir foto"}
            </Button>
            {imageUrl ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={photoBusy}
                onClick={() => void removePhoto()}
              >
                <Trash2 aria-hidden="true" />
                Quitar foto
              </Button>
            ) : null}
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              hidden
              aria-label="Foto de perfil"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void uploadPhoto(file);
              }}
            />
          </div>
          <p className="text-[13px] text-muted-foreground">
            JPG, PNG o WebP de hasta 5 MB. Se guarda al instante.
          </p>
        </aside>

        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <section
            aria-labelledby="h-pers"
            className="rounded-[10px] border border-border bg-card p-6"
          >
            <h2 id="h-pers" className="mb-4 text-xl font-semibold">
              Datos personales
            </h2>
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="fn">Nombre</Label>
                <Input
                  {...inputProps("firstName")}
                  autoComplete="given-name"
                  aria-describedby="fn-err"
                />
                <FieldError id="fn-err" message={errors.firstName} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="ln">Apellido</Label>
                <Input
                  {...inputProps("lastName")}
                  autoComplete="family-name"
                  aria-describedby="ln-err"
                />
                <FieldError id="ln-err" message={errors.lastName} />
              </div>
            </div>
          </section>

          <section
            aria-labelledby="h-cuenta"
            className="rounded-[10px] border border-border bg-card p-6"
          >
            <h2 id="h-cuenta" className="mb-4 text-xl font-semibold">
              Cuenta
            </h2>
            <div className="flex flex-col gap-5">
              <div className="flex flex-col gap-2">
                <Label htmlFor="email">Email</Label>
                <Input
                  {...inputProps("email")}
                  type="email"
                  autoComplete="email"
                  aria-describedby="email-help email-err"
                />
                <p id="email-help" className="text-[13px] text-muted-foreground">
                  Para avisarte cuando terminan tus gestiones. No se usa para iniciar sesión.
                </p>
                <FieldError id="email-err" message={errors.email} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="un">Usuario</Label>
                <Input
                  {...inputProps("username")}
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  aria-describedby="un-help un-err un-note"
                />
                <p id="un-help" className="text-[13px] text-muted-foreground">
                  Con este usuario iniciás sesión. Letras, números, puntos, guiones y guiones bajos
                  (de 3 a 30).
                </p>
                <FieldError id="un-err" message={errors.username} />
                {showUsernameNote ? (
                  <p
                    id="un-note"
                    className="flex items-start gap-1.5 rounded-md bg-accent px-2.5 py-2 text-[13px]"
                  >
                    <Info className="mt-0.5 size-4 flex-none" aria-hidden="true" />
                    <span>Al guardar, vas a iniciar sesión como «{typedUsername}».</span>
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          {formError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {formError}
            </p>
          ) : null}
          <div className="flex items-center gap-2 pb-8">
            <span
              aria-live="polite"
              className={cn("text-sm text-muted-foreground", dirty && "font-semibold text-primary")}
            >
              {changeCountText(changed)}
            </span>
            <span className="flex-1" />
            <Button type="button" variant="ghost" disabled={!dirty || saving} onClick={discard}>
              Descartar
            </Button>
            <Button type="submit" disabled={!dirty || saving}>
              Guardar cambios
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
