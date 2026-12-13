import { ProfileForm } from "@/components/profile-form";
import { profileComplete, requireUser } from "@/lib/session";

export default async function ProfilePage() {
  const user = await requireUser({ allowIncomplete: true });
  const incomplete = !profileComplete(user);
  const placeholderEmail = incomplete && user.email.toLowerCase().endsWith(".invalid");

  return (
    <div className="mx-auto flex max-w-[980px] flex-col gap-7">
      <header className="flex flex-col gap-1.5">
        <h1 className="text-3xl font-semibold">Tu perfil</h1>
        <p className="text-muted-foreground">
          Tu nombre aparece arriba a la izquierda en todas las pantallas. Con tu usuario iniciás
          sesión.
        </p>
      </header>
      <ProfileForm
        userId={user.id}
        incomplete={incomplete}
        initial={{
          firstName: user.firstName ?? "",
          lastName: user.lastName ?? "",
          // The placeholder address is internal: the form asks for a real one.
          email: placeholderEmail ? "" : user.email,
          username: user.displayUsername || user.username || "",
        }}
        imageUrl={user.image ?? null}
      />
    </div>
  );
}
