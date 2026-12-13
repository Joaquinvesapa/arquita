"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

/** While a gestión is active the page asks the server for its state this often. */
const POLL_MS = 3_000;

/** Keeps a server-rendered page fresh while `active`; renders nothing. */
export function GestionLive({ active }: { active: boolean }) {
  const router = useRouter();
  React.useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [active, router]);
  return null;
}
