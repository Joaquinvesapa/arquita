import { ClientForm } from "@/components/client-form";
import { requireUser } from "@/lib/session";

export default async function NewClientPage() {
  await requireUser();
  return <ClientForm mode="create" />;
}
