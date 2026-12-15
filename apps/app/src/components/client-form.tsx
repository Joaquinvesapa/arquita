"use client";

import { Button, buttonVariants } from "@arquita/ui/components/button";
import {
  ArrowLeft,
  CircleAlert,
  CircleX,
  Clock,
  Eye,
  EyeOff,
  Info,
  Key,
  Lock,
} from "@arquita/ui/components/icons";
import { Input } from "@arquita/ui/components/input";
import { Label } from "@arquita/ui/components/label";
import { InfoPopover } from "@arquita/ui/components/popover";
import { cn } from "@arquita/ui/lib/utils";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { createClient, updateClient, type ClientErrors } from "@/app/(app)/clientes/actions";
import { Breadcrumb } from "@/components/breadcrumb";
import { maskCuitInput } from "@/components/cuit-input";
import { GuardedLink } from "@/components/guarded-link";
import { useUnsavedChanges } from "@/components/use-unsaved-changes";
import { IVA_CONDITION_LABELS, IVA_NONE_LABEL, type IvaConditionKey } from "@/lib/client-labels";
import { clientReturnHref, type ClientOrigin } from "@/lib/client-origin";
import { IVA_CONDITIONS, validateClientInput, type ClientField } from "@/lib/client-validation";
import type { CredentialStatus } from "@/lib/credential-status";

type Values = {
  name: string;
  cuit: string;
  ivaCondition: string;
  active: boolean;
  hasRelations: boolean;
};

export type ClientFormClient = {
  id: string;
  name: string;
  /** Already formatted XX-XXXXXXXX-X. */
  cuit: string;
  /** Null = "No aplica". */
  ivaCondition: IvaConditionKey | null;
  active: boolean;
  /** The saved "Tiene relaciones" check. */
  hasRelations: boolean;
  /** dd/mm/aaaa of the last good read of the relations; null = never read. */
  relationsSyncedAt: string | null;
  /** Persons other than the client itself already read from ARCA. */
  relationsCount: number;
  /** State of the stored clave; null when the client has none (it must be entered). */
  stored: { status: CredentialStatus; title: string } | null;
};

type ClientFormProps =
  | { mode: "create" }
  | { mode: "edit"; client: ClientFormClient; origin?: ClientOrigin };

const FIELD_ORDER: readonly ClientField[] = ["name", "cuit", "ivaCondition", "clave"];

function withoutClave(errors: ClientErrors): ClientErrors {
  const { clave: _removed, ...rest } = errors;
  return rest;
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

function StoredState({ status, title }: { status: CredentialStatus; title: string }) {
  if (status === "rejected") {
    return (
      <div
        role="alert"
        className="flex gap-3 rounded-[10px] bg-status-failed-bg px-4 py-3.5 text-foreground"
      >
        <CircleX className="mt-0.5 size-5 flex-none text-status-failed" aria-hidden="true" />
        <div className="flex flex-col text-sm">
          <b className="font-semibold">ARCA rechazó la clave guardada</b>
          <span>{title}. Actualizala para que la próxima gestión funcione.</span>
        </div>
      </div>
    );
  }
  if (status === "untested") {
    return (
      <div className="flex gap-3 rounded-[10px] border border-input bg-accent px-4 py-3.5">
        <Clock className="mt-0.5 size-5 flex-none text-primary" aria-hidden="true" />
        <div className="flex flex-col text-sm">
          <b className="font-semibold">{title}</b>
          <span className="text-muted-foreground">
            La clave guardada se prueba en la próxima gestión. Si ARCA la rechaza, te avisamos acá.
          </span>
        </div>
      </div>
    );
  }
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <Lock className="size-4 flex-none" aria-hidden="true" />
      {title}
    </p>
  );
}

export function ClientForm(props: ClientFormProps) {
  const router = useRouter();
  const client = props.mode === "edit" ? props.client : null;
  const initial: Values = {
    name: client?.name ?? "",
    cuit: client?.cuit ?? "",
    // "" is the "No aplica" choice (saved as null).
    ivaCondition: client?.ivaCondition ?? "",
    active: client?.active ?? true,
    hasRelations: client?.hasRelations ?? false,
  };
  const [saved, setSaved] = React.useState<Values>(initial);
  const [values, setValues] = React.useState<Values>(initial);
  const editing = props.mode === "edit";
  // Edit keeps the stored clave unless the user asks to replace it (or there is none).
  const [changeKey, setChangeKey] = React.useState(false);
  const [clave, setClave] = React.useState("");
  const [showClave, setShowClave] = React.useState(false);
  const [errors, setErrors] = React.useState<ClientErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [saving, startSaving] = React.useTransition();

  const returnHref = clientReturnHref(
    props.mode === "edit"
      ? { mode: "edit", id: props.client.id, origin: props.origin }
      : { mode: "create" },
  );

  const nameRef = React.useRef<HTMLInputElement>(null);
  const cuitRef = React.useRef<HTMLInputElement>(null);
  const ivaRef = React.useRef<HTMLInputElement>(null);
  const claveRef = React.useRef<HTMLInputElement>(null);
  const changeKeyRef = React.useRef<HTMLButtonElement>(null);

  const hasStored = client?.stored != null;
  // Saving reads the relations when the check is on and they were never read (S3).
  const willRead =
    values.hasRelations && (!editing || !client?.hasRelations || !client.relationsSyncedAt);
  const keepsStored = editing && hasStored && !changeKey;

  const dirty =
    values.name !== saved.name ||
    values.cuit !== saved.cuit ||
    values.ivaCondition !== saved.ivaCondition ||
    values.active !== saved.active ||
    values.hasRelations !== saved.hasRelations ||
    clave !== "" ||
    (hasStored && changeKey);
  useUnsavedChanges(dirty, editing ? "este cliente" : "el cliente nuevo");

  function currentErrors(next: Values, nextClave: string, nextChangeKey: boolean): ClientErrors {
    const result = validateClientInput(
      {
        name: next.name,
        cuit: next.cuit,
        ivaCondition: next.ivaCondition,
        clave: nextClave,
        hasRelations: next.hasRelations,
      },
      editing && hasStored ? { mode: "edit", changeKey: nextChangeKey } : { mode: "create" },
    );
    return result.ok ? {} : result.errors;
  }

  function update(patch: Partial<Values>) {
    const next = { ...values, ...patch };
    setValues(next);
    // A shown error follows the typing; untouched fields stay quiet until submit.
    const found = currentErrors(next, clave, changeKey);
    setErrors((current) => {
      const copy: ClientErrors = { ...current };
      for (const field of ["name", "cuit", "ivaCondition"] as const) {
        if (current[field]) copy[field] = found[field];
        if (!copy[field]) delete copy[field];
      }
      return copy;
    });
  }

  function toggleRelations(checked: boolean) {
    const next = { ...values, hasRelations: checked };
    setValues(next);
    // A shown clave error follows the check: its message depends on it.
    if (errors.clave) {
      const found = currentErrors(next, clave, changeKey);
      setErrors((current) => {
        const { clave: _removed, ...rest } = current;
        return found.clave ? { ...rest, clave: found.clave } : rest;
      });
    }
  }

  function updateClave(value: string) {
    setClave(value);
    if (errors.clave && value.length > 0) setErrors(withoutClave);
  }

  function focusFirstInvalid(found: ClientErrors) {
    const first = FIELD_ORDER.find((name) => found[name]);
    if (first === "name") nameRef.current?.focus();
    if (first === "cuit") cuitRef.current?.focus();
    if (first === "ivaCondition") ivaRef.current?.focus();
    if (first === "clave") claveRef.current?.focus();
  }

  function startChanging() {
    setChangeKey(true);
    // Wait for the input to mount.
    requestAnimationFrame(() => claveRef.current?.focus());
  }

  function keepStoredClave() {
    setChangeKey(false);
    setClave("");
    setShowClave(false);
    setErrors(withoutClave);
    requestAnimationFrame(() => changeKeyRef.current?.focus());
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const found = currentErrors(values, clave, changeKey);
    setErrors(found);
    if (Object.keys(found).length > 0) {
      focusFirstInvalid(found);
      return;
    }
    startSaving(async () => {
      const input = {
        name: values.name,
        cuit: values.cuit,
        ivaCondition: values.ivaCondition,
        clave: keepsStored ? "" : clave,
        hasRelations: values.hasRelations,
      };
      const result =
        props.mode === "edit"
          ? await updateClient({
              id: props.client.id,
              ...input,
              changeKey: !keepsStored,
              active: values.active,
            })
          : await createClient(input);
      if (!result.ok) {
        setErrors(result.errors);
        setFormError(result.formError ?? null);
        focusFirstInvalid(result.errors);
        return;
      }
      // Clean first: the navigation below must not trigger the unsaved-changes guard.
      setSaved(values);
      setClave("");
      setChangeKey(false);
      if (result.readRelations) {
        toast.success("Cliente guardado. Leyendo relaciones en ARCA…");
        router.push(`/clientes/${result.id}`);
        return;
      }
      if (willRead) {
        // Saved, but the read could not start: the client page offers the button.
        toast.warning("Cliente guardado. No pudimos iniciar la lectura de relaciones.");
        router.push(`/clientes/${result.id}`);
        return;
      }
      toast.success(props.mode === "edit" ? "Cambios guardados" : "Cliente guardado");
      router.push(returnHref);
    });
  }

  return (
    <div className="mx-auto flex max-w-[1060px] flex-col">
      <Breadcrumb
        items={
          props.mode === "edit"
            ? [
                { label: "Clientes", href: "/clientes" },
                { label: props.client.name, href: `/clientes/${props.client.id}` },
                { label: "Editar" },
              ]
            : [{ label: "Clientes", href: "/clientes" }, { label: "Nuevo cliente" }]
        }
      />
      <header className="flex items-center gap-4">
        <GuardedLink
          href={returnHref}
          aria-label="Volver"
          className={cn(buttonVariants({ variant: "outline", size: "icon-lg" }), "flex-none")}
        >
          <ArrowLeft aria-hidden="true" />
        </GuardedLink>
        <h1 className="min-w-0 text-3xl font-semibold [overflow-wrap:anywhere]">
          {props.mode === "edit" ? props.client.name : "Nuevo cliente"}
        </h1>
      </header>

      <form onSubmit={submit} noValidate>
        <div className="mt-7 max-w-[640px]">
          <div className="flex flex-col gap-8">
            <section aria-labelledby="h-datos" className="border-t border-border pt-5">
              <h2 id="h-datos" className="mb-4 text-xl font-semibold">
                Datos del cliente
              </h2>
              <div className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="client-name">Nombre o razón social</Label>
                  <Input
                    id="client-name"
                    ref={nameRef}
                    value={values.name}
                    onChange={(event) => update({ name: event.target.value })}
                    autoComplete="off"
                    className="h-10"
                    aria-invalid={errors.name ? true : undefined}
                    aria-describedby="client-name-err"
                  />
                  <FieldError id="client-name-err" message={errors.name} />
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="client-cuit">CUIT</Label>
                  <Input
                    id="client-cuit"
                    ref={cuitRef}
                    value={values.cuit}
                    onChange={(event) => update({ cuit: maskCuitInput(event.target.value) })}
                    inputMode="numeric"
                    autoComplete="off"
                    placeholder="20-12345678-9"
                    maxLength={13}
                    className="h-10 font-mono tracking-[0.02em] tabular-nums"
                    aria-invalid={errors.cuit ? true : undefined}
                    aria-describedby="client-cuit-help client-cuit-err"
                  />
                  <p id="client-cuit-help" className="text-[13px] text-muted-foreground">
                    11 dígitos. Los guiones se agregan solos.
                  </p>
                  <FieldError id="client-cuit-err" message={errors.cuit} />
                </div>

                <fieldset className="flex flex-col gap-1.5" aria-describedby="client-iva-err">
                  <legend className="mb-1.5 flex items-center gap-1 text-sm font-medium">
                    Condición frente al IVA
                    <InfoPopover>
                      Elegí «No aplica» si el cliente no es monotributista ni responsable inscripto.
                    </InfoPopover>
                  </legend>
                  <div
                    className={cn(
                      "inline-flex gap-0.5 self-start rounded-md border border-input bg-card p-[3px]",
                      errors.ivaCondition && "border-destructive",
                    )}
                  >
                    {(["", ...IVA_CONDITIONS] as const).map((condition, index) => (
                      <label
                        key={condition}
                        className="relative cursor-pointer rounded-md has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/50"
                      >
                        <input
                          type="radio"
                          name="ivaCondition"
                          value={condition}
                          ref={index === 0 ? ivaRef : undefined}
                          checked={values.ivaCondition === condition}
                          onChange={() => update({ ivaCondition: condition })}
                          className="peer absolute inset-0 m-0 cursor-pointer opacity-0"
                        />
                        <span className="flex min-h-10 items-center rounded-[4px] border border-transparent px-[18px] font-medium text-muted-foreground peer-checked:border-primary peer-checked:bg-accent peer-checked:font-semibold peer-checked:text-foreground hover:bg-secondary">
                          {condition === "" ? IVA_NONE_LABEL : IVA_CONDITION_LABELS[condition]}
                        </span>
                      </label>
                    ))}
                  </div>
                  <FieldError id="client-iva-err" message={errors.ivaCondition} />
                </fieldset>
              </div>
            </section>

            <section aria-labelledby="h-clave" className="border-t border-border pt-5">
              <h2 id="h-clave" className="mb-4 text-xl font-semibold">
                Clave fiscal
              </h2>
              <div className="flex flex-col gap-5">
                {client?.stored ? (
                  <StoredState status={client.stored.status} title={client.stored.title} />
                ) : null}
                <div className="flex flex-col gap-1.5">
                  <span id="client-clave-label" className="text-sm font-medium">
                    Clave fiscal
                  </span>
                  {keepsStored ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        ref={changeKeyRef}
                        type="button"
                        variant="outline"
                        size="lg"
                        onClick={startChanging}
                      >
                        <Key aria-hidden="true" />
                        Cambiar clave
                      </Button>
                    </div>
                  ) : (
                    <>
                      <div className="relative">
                        <Input
                          id="client-clave"
                          ref={claveRef}
                          type={showClave ? "text" : "password"}
                          value={clave}
                          onChange={(event) => updateClave(event.target.value)}
                          autoComplete="new-password"
                          spellCheck={false}
                          autoCapitalize="none"
                          className="h-10 pr-12"
                          aria-labelledby="client-clave-label"
                          aria-invalid={errors.clave ? true : undefined}
                          aria-describedby="client-clave-err"
                        />
                        <button
                          type="button"
                          aria-label={showClave ? "Ocultar clave" : "Mostrar clave"}
                          aria-pressed={showClave}
                          onClick={() => setShowClave((current) => !current)}
                          className="absolute top-0.5 right-0.5 grid size-9 place-items-center rounded-md text-muted-foreground outline-none hover:bg-secondary hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
                        >
                          {showClave ? (
                            <EyeOff className="size-[18px]" aria-hidden="true" />
                          ) : (
                            <Eye className="size-[18px]" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {editing && hasStored ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="self-start"
                          onClick={keepStoredClave}
                        >
                          Mantener la clave guardada
                        </Button>
                      ) : null}
                    </>
                  )}
                  <FieldError id="client-clave-err" message={errors.clave} />
                </div>
              </div>
            </section>

            <section aria-labelledby="h-relaciones" className="border-t border-border pt-5">
              <h2 id="h-relaciones" className="mb-4 flex items-center gap-1 text-xl font-semibold">
                Relaciones
                <InfoPopover>
                  Solo leemos. No modificamos, aceptamos ni revocamos nada en ARCA.
                </InfoPopover>
              </h2>
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  id="client-relations"
                  checked={values.hasRelations}
                  onChange={(event) => toggleRelations(event.target.checked)}
                  aria-describedby="client-relations-help"
                  className="mt-0.5 size-[22px] flex-none cursor-pointer accent-primary"
                />
                <div className="flex flex-col gap-0.5">
                  <label htmlFor="client-relations" className="cursor-pointer font-semibold">
                    Tiene relaciones además de la suya
                  </label>
                  <p id="client-relations-help" className="text-[13px] text-muted-foreground">
                    Fideicomiso, sucesión u otra persona que represente.
                  </p>
                </div>
              </div>
              {values.hasRelations && !(editing && client?.relationsSyncedAt) ? (
                <p className="mt-4 flex items-start gap-1.5 rounded-[10px] border border-border-strong bg-accent px-4 py-3.5 text-[13px]">
                  <Clock className="mt-0.5 size-4 flex-none text-primary" aria-hidden="true" />
                  <span>Al guardar leemos sus relaciones en ARCA: hasta 2 minutos.</span>
                </p>
              ) : null}
              {editing && !values.hasRelations && client && client.relationsCount > 0 ? (
                <p className="mt-3 flex items-start gap-1.5 rounded-md bg-accent px-2.5 py-2 text-[13px]">
                  <Info className="mt-0.5 size-4 flex-none text-primary" aria-hidden="true" />
                  <span>
                    {client.relationsCount === 1
                      ? "Su persona deja de ofrecerse en las gestiones."
                      : `Sus ${client.relationsCount} personas dejan de ofrecerse en las gestiones.`}
                  </span>
                </p>
              ) : null}
            </section>

            {editing ? (
              <section aria-labelledby="h-estado" className="border-t border-border pt-5">
                <h2 id="h-estado" className="mb-4 text-xl font-semibold">
                  Estado
                </h2>
                <div className="flex flex-col gap-1.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={values.active}
                    aria-describedby="client-active-help"
                    onClick={() => update({ active: !values.active })}
                    className="inline-flex min-h-10 items-center gap-3 self-start rounded-md py-1 font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "relative h-6 w-10 flex-none rounded-full bg-input transition-colors after:absolute after:top-[3px] after:left-[3px] after:size-[18px] after:rounded-full after:bg-card after:transition-transform motion-reduce:transition-none motion-reduce:after:transition-none",
                        values.active && "bg-primary after:translate-x-4",
                      )}
                    />
                    <span>Cliente activo</span>
                  </button>
                  <p id="client-active-help" className="text-[13px] text-muted-foreground">
                    Inactivo: no aparece al lanzar gestiones.
                  </p>
                </div>
              </section>
            ) : null}
          </div>
        </div>

        {formError ? (
          <p role="alert" className="mt-6 text-sm font-medium text-destructive">
            {formError}
          </p>
        ) : null}

        {/* <main> has pb-8: sticky offsets stop at its padding edge, so -bottom-8/-mb-8 make the bar flush with the scroll area. */}
        <div className="sticky -bottom-8 z-10 mt-6 -mb-8 flex items-center gap-3 border-t border-border bg-card py-3.5">
          <span
            aria-live="polite"
            className={cn(
              "flex items-center gap-2 text-sm text-muted-foreground",
              dirty && "font-semibold text-foreground",
            )}
          >
            {dirty ? (
              <>
                <span className="size-2 rounded-full bg-status-running" aria-hidden="true" />
                Tenés cambios sin guardar
              </>
            ) : editing ? (
              "Sin cambios"
            ) : null}
          </span>
          <span className="flex-1" />
          <GuardedLink
            href={returnHref}
            className={buttonVariants({ variant: "ghost", size: "lg" })}
          >
            Volver
          </GuardedLink>
          <Button type="submit" size="lg" disabled={(editing && !dirty) || saving}>
            {willRead
              ? "Guardar y leer relaciones"
              : editing
                ? "Guardar cambios"
                : "Guardar cliente"}
          </Button>
        </div>
      </form>
    </div>
  );
}
