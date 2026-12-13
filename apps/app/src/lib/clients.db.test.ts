import { randomBytes, randomUUID } from "node:crypto";

import { decryptSecret } from "@gestion-arca/crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * Integration tests against a real Postgres (the dev database). They create two throw-away users
 * (unique emails) and delete them in `afterAll` (clients/credentials cascade). Opt in with
 * CLIENTS_DB_TEST=1 and DATABASE_URL set; skipped otherwise so `pnpm test` needs no database.
 */
const enabled = process.env.CLIENTS_DB_TEST === "1" && Boolean(process.env.DATABASE_URL);

const valuesFor = (cuit: string, name = "Cliente de prueba") => ({
  name,
  cuit,
  ivaCondition: "MONOTRIBUTISTA" as const,
  clave: "clave-secreta-123",
});

describe.skipIf(!enabled)("clients data access (database)", () => {
  const key = randomBytes(32);
  const otherKey = randomBytes(32);
  const run = randomUUID().slice(0, 8);
  const userA = `t3-a-${run}`;
  const userB = `t3-b-${run}`;
  let db: typeof import("@gestion-arca/db");
  let clients: typeof import("./clients.ts");

  async function createFor(userId: string, cuit: string, name?: string) {
    const result = await clients.createClientForUser(userId, valuesFor(cuit, name), key);
    if (!result.ok) throw new Error(`setup failed: ${JSON.stringify(result)}`);
    return result.id;
  }

  beforeAll(async () => {
    db = await import("@gestion-arca/db");
    clients = await import("./clients.ts");
    await Promise.all(
      [userA, userB].map((id) =>
        db.prisma.user.create({
          data: { id, name: id, email: `${id}@test.invalid`, username: id },
        }),
      ),
    );
  });

  afterAll(async () => {
    await db.prisma.user.deleteMany({ where: { id: { in: [userA, userB] } } });
    await db.prisma.$disconnect();
  });

  it("create stores a ciphertext decryptable with aad = client id, never the plaintext", async () => {
    const id = await createFor(userA, "30712345671", "Almacén Pepe");
    const stored = await db.prisma.arcaCredential.findUniqueOrThrow({ where: { clientId: id } });
    expect(stored.passwordCiphertext).not.toContain("clave-secreta-123");
    expect(decryptSecret(stored.passwordCiphertext, key, id)).toBe("clave-secreta-123");
    expect(() => decryptSecret(stored.passwordCiphertext, key, "otro-id")).toThrow(
      "Unable to decrypt secret",
    );
    expect(stored.loginCuit).toBe("30712345671");
    expect(stored.lastLoginOk).toBeNull();
    const client = await db.prisma.client.findUniqueOrThrow({ where: { id } });
    expect(client).toMatchObject({ userId: userA, active: true, ivaCondition: "MONOTRIBUTISTA" });
  });

  it("creates a client without IVA condition (null), updates to one and back to null", async () => {
    const created = await clients.createClientForUser(
      userA,
      { ...valuesFor("20111111112", "Sin condición"), ivaCondition: null },
      key,
    );
    if (!created.ok) throw new Error(JSON.stringify(created));
    const id = created.id;
    expect((await clients.getClient(userA, id))?.ivaCondition).toBeNull();
    expect((await db.prisma.client.findUniqueOrThrow({ where: { id } })).ivaCondition).toBeNull();

    const toMono = await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("20111111112", "Sin condición"), clave: null },
      null,
    );
    expect(toMono).toEqual({ ok: true, id });
    expect((await clients.getClient(userA, id))?.ivaCondition).toBe("MONOTRIBUTISTA");

    const toNull = await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("20111111112", "Sin condición"), ivaCondition: null, clave: null },
      null,
    );
    expect(toNull).toEqual({ ok: true, id });
    expect((await clients.getClient(userA, id))?.ivaCondition).toBeNull();

    const none = await clients.listClients(userA, { ivaCondition: "NONE" });
    expect(none.clients.map((c) => c.id)).toEqual([id]);
    expect(none.clients[0]?.ivaCondition).toBeNull();
    const mono = await clients.listClients(userA, { ivaCondition: "MONOTRIBUTISTA" });
    expect(mono.clients.map((c) => c.id)).not.toContain(id);
  });

  it("a failed encryption leaves no client behind (single transaction)", async () => {
    const result = await clients.createClientForUser(
      userA,
      valuesFor("20284561237"),
      Buffer.alloc(5),
    );
    expect(result).toEqual({
      ok: false,
      errors: {},
      formError: "No pudimos guardar el cliente. Probá de nuevo.",
    });
    expect(await db.prisma.client.count({ where: { userId: userA, cuit: "20284561237" } })).toBe(0);
  });

  it("rejects a duplicate CUIT for the same user but allows it for another user", async () => {
    const dup = await clients.createClientForUser(userA, valuesFor("30712345671", "Otro"), key);
    expect(dup).toEqual({
      ok: false,
      errors: { cuit: "Ya tenés un cliente con este CUIT: Almacén Pepe" },
    });
    expect(await db.prisma.client.count({ where: { userId: userA, cuit: "30712345671" } })).toBe(1);

    const other = await clients.createClientForUser(userB, valuesFor("30712345671", "De B"), key);
    expect(other.ok).toBe(true);
  });

  it("maps a lost race on [userId, cuit] (P2002) to the duplicate message", async () => {
    // The first findFirst is the pre-check: pretend there is no duplicate to reach the insert.
    const spy = vi.spyOn(db.prisma.client, "findFirst").mockResolvedValueOnce(null);
    const result = await clients.createClientForUser(
      userA,
      valuesFor("30712345671", "Carrera"),
      key,
    );
    spy.mockRestore();
    expect(result).toEqual({
      ok: false,
      errors: { cuit: "Ya tenés un cliente con este CUIT: Almacén Pepe" },
    });
  });

  it("A cannot read, update or toggle B's client, exactly like a missing id", async () => {
    const bId = await createFor(userB, "27319874564", "Cliente de B");

    expect(await clients.getClient(userA, bId)).toBeNull();
    expect(await clients.getClient(userA, randomUUID())).toBeNull();
    expect((await clients.listClients(userA)).clients.map((c) => c.id)).not.toContain(bId);

    const notFound = {
      ok: false,
      errors: {},
      formError: "No encontramos ese cliente",
      notFound: true,
    };
    const values = { ...valuesFor("27319874564", "Hackeado"), clave: "nueva" };
    expect(await clients.updateClientForUser(userA, bId, values, key)).toEqual(notFound);
    expect(await clients.updateClientForUser(userA, randomUUID(), values, key)).toEqual(notFound);
    expect(await clients.setClientActiveForUser(userA, bId, false)).toEqual(notFound);
    expect(await clients.setClientActiveForUser(userA, randomUUID(), false)).toEqual(notFound);

    const intact = await db.prisma.client.findUniqueOrThrow({ where: { id: bId } });
    expect(intact).toMatchObject({ name: "Cliente de B", active: true });
    const cred = await db.prisma.arcaCredential.findUniqueOrThrow({ where: { clientId: bId } });
    expect(decryptSecret(cred.passwordCiphertext, key, bId)).toBe("clave-secreta-123");
  });

  it("editing without a new clave leaves the ciphertext and login state unchanged", async () => {
    const id = await createFor(userA, "27319874564", "Para editar");
    await db.prisma.arcaCredential.update({
      where: { clientId: id },
      data: {
        lastLoginOk: true,
        lastLoginAt: new Date(),
        sessionCiphertext: "v1.session",
        sessionSavedAt: new Date(),
      },
    });
    const before = await db.prisma.arcaCredential.findUniqueOrThrow({ where: { clientId: id } });

    const result = await clients.updateClientForUser(
      userA,
      id,
      {
        ...valuesFor("27319874564", "Editado"),
        ivaCondition: "RESPONSABLE_INSCRIPTO",
        clave: null,
      },
      null,
    );
    expect(result).toEqual({ ok: true, id });

    const after = await db.prisma.arcaCredential.findUniqueOrThrow({ where: { clientId: id } });
    expect(after.passwordCiphertext).toBe(before.passwordCiphertext);
    expect(after.lastLoginOk).toBe(true);
    expect(after.sessionCiphertext).toBe("v1.session");
    const client = await clients.getClient(userA, id);
    expect(client).toMatchObject({ name: "Editado", ivaCondition: "RESPONSABLE_INSCRIPTO" });
    expect(client?.credential?.status).toBe("saved");
  });

  it("a new clave is re-encrypted with aad = client id and resets lastLoginOk/At", async () => {
    const id = await createFor(userA, "20284561237", "Cambio de clave");
    await db.prisma.arcaCredential.update({
      where: { clientId: id },
      data: {
        lastLoginOk: false,
        lastLoginAt: new Date(),
        sessionCiphertext: "v1.session",
        sessionSavedAt: new Date(),
        lastLoginError: "CAPTCHA_REQUIRED",
      },
    });
    const before = await db.prisma.arcaCredential.findUniqueOrThrow({ where: { clientId: id } });

    const result = await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("20284561237", "Cambio de clave"), clave: "clave-nueva" },
      otherKey,
    );
    expect(result).toEqual({ ok: true, id });

    const after = await db.prisma.arcaCredential.findUniqueOrThrow({ where: { clientId: id } });
    expect(after.passwordCiphertext).not.toBe(before.passwordCiphertext);
    expect(after.passwordCiphertext).not.toContain("clave-nueva");
    expect(decryptSecret(after.passwordCiphertext, otherKey, id)).toBe("clave-nueva");
    expect(after.lastLoginOk).toBeNull();
    expect(after.lastLoginAt).toBeNull();
    // The saved ARCA session and the last login error belonged to the old clave.
    expect(after.sessionCiphertext).toBeNull();
    expect(after.sessionSavedAt).toBeNull();
    expect(after.lastLoginError).toBeNull();
  });

  it("changing the CUIT keeps loginCuit in sync and rejects a CUIT the user already has", async () => {
    const id = await createFor(userA, "20000000060", "Cambio de CUIT");
    await db.prisma.arcaCredential.update({
      where: { clientId: id },
      data: {
        sessionCiphertext: "v1.session",
        sessionSavedAt: new Date(),
        lastLoginError: "ACCOUNT_LOCKED",
      },
    });
    const ok = await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("20000000079", "Cambio de CUIT"), clave: null },
      null,
    );
    expect(ok).toEqual({ ok: true, id });
    const cred = await db.prisma.arcaCredential.findUniqueOrThrow({ where: { clientId: id } });
    expect(cred.loginCuit).toBe("20000000079");
    // A session of the old CUIT must never be reused for the new one.
    expect(cred.sessionCiphertext).toBeNull();
    expect(cred.sessionSavedAt).toBeNull();
    expect(cred.lastLoginError).toBeNull();

    const dup = await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("30712345671"), clave: null },
      null,
    );
    expect(dup).toEqual({
      ok: false,
      errors: { cuit: "Ya tenés un cliente con este CUIT: Almacén Pepe" },
    });
    const unchanged = await db.prisma.client.findUniqueOrThrow({ where: { id } });
    expect(unchanged.cuit).toBe("20000000079");
  });

  it("toggles active and filters/counts by status, search and IVA condition", async () => {
    const id = await createFor(userB, "30000000015", "Zeta Inactivo");
    expect(await clients.setClientActiveForUser(userB, id, false)).toEqual({ ok: true, id });

    const all = await clients.listClients(userB);
    expect(all.counts).toEqual({ active: 2, inactive: 1, all: 3 });
    const inactive = await clients.listClients(userB, { status: "inactive" });
    expect(inactive.clients.map((c) => c.id)).toEqual([id]);
    expect(inactive.counts).toEqual({ active: 2, inactive: 1, all: 3 });
    expect((await clients.listClients(userB, { status: "active" })).clients).toHaveLength(2);

    const byName = await clients.listClients(userB, { search: "zeta" });
    expect(byName.clients.map((c) => c.id)).toEqual([id]);
    expect(byName.counts).toEqual({ active: 0, inactive: 1, all: 1 });
    const byCuit = await clients.listClients(userB, { search: "27-31987456" });
    expect(byCuit.clients.map((c) => c.cuit)).toEqual(["27319874564"]);
    const byIva = await clients.listClients(userB, { ivaCondition: "RESPONSABLE_INSCRIPTO" });
    expect(byIva.clients).toEqual([]);
  });

  it("a malformed id behaves like a missing one", async () => {
    const notFound = {
      ok: false,
      errors: {},
      formError: "No encontramos ese cliente",
      notFound: true,
    };
    expect(await clients.getClient(userA, "no-es-uuid")).toBeNull();
    expect(await clients.setClientActiveForUser(userA, "x' OR 1=1", true)).toEqual(notFound);
    expect(
      await clients.updateClientForUser(
        userA,
        "no-es-uuid",
        { ...valuesFor("20284561237"), clave: null },
        null,
      ),
    ).toEqual(notFound);
  });

  it("an inactive client can be reactivated", async () => {
    const id = await createFor(userA, "20000000125", "Reactivable");
    expect(await clients.setClientActiveForUser(userA, id, false)).toEqual({ ok: true, id });
    expect((await clients.getClient(userA, id))?.active).toBe(false);
    expect(await clients.setClientActiveForUser(userA, id, true)).toEqual({ ok: true, id });
    expect((await clients.getClient(userA, id))?.active).toBe(true);
  });

  it("update writes name, data and active=false in one call, and can reactivate", async () => {
    const id = await createFor(userA, "20000000206", "Con estado");
    const off = await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("20000000206", "Con estado 2"), clave: null, active: false },
      null,
    );
    expect(off).toEqual({ ok: true, id });
    expect(await clients.getClient(userA, id)).toMatchObject({
      name: "Con estado 2",
      active: false,
    });

    await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("20000000206", "Con estado 2"), clave: null, active: true },
      null,
    );
    expect((await clients.getClient(userA, id))?.active).toBe(true);
  });

  it("a rejected update (duplicate CUIT) does not change active", async () => {
    const id = await createFor(userA, "20000000303", "No cambia estado");
    const dup = await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("30712345671"), clave: null, active: false },
      null,
    );
    expect(dup.ok).toBe(false);
    expect((await clients.getClient(userA, id))?.active).toBe(true);
  });

  it("an update without `active` leaves the state as it was", async () => {
    const id = await createFor(userA, "20000000400", "Sin active");
    await clients.setClientActiveForUser(userA, id, false);
    await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("20000000400", "Sin active 2"), clave: null },
      null,
    );
    expect(await clients.getClient(userA, id)).toMatchObject({
      name: "Sin active 2",
      active: false,
    });
  });

  it("create stores the relations check and flags a read; the default is off", async () => {
    const plain = await createFor(userA, "20000000508", "Sin relaciones");
    expect(await clients.getClient(userA, plain)).toMatchObject({
      hasRelations: false,
      relationsSyncedAt: null,
      relationsSyncError: null,
    });

    const on = await clients.createClientForUser(
      userA,
      { ...valuesFor("20000000516", "Con relaciones"), hasRelations: true },
      key,
    );
    expect(on).toEqual({ ok: true, id: expect.any(String), readRelations: true });
    if (!on.ok) throw new Error("setup failed");
    expect((await clients.getClient(userA, on.id))?.hasRelations).toBe(true);
  });

  it("update reads relations when the check is newly on or they were never read, not otherwise", async () => {
    const id = await createFor(userA, "20000000524", "Marcable");
    const values = { ...valuesFor("20000000524", "Marcable"), clave: null };

    // Off -> off: nothing to read.
    expect(await clients.updateClientForUser(userA, id, values, null)).toEqual({ ok: true, id });
    // Newly on.
    expect(
      await clients.updateClientForUser(userA, id, { ...values, hasRelations: true }, null),
    ).toEqual({ ok: true, id, readRelations: true });
    expect((await clients.getClient(userA, id))?.hasRelations).toBe(true);
    // Still on and never read: saved while relations were never read.
    expect(
      await clients.updateClientForUser(userA, id, { ...values, hasRelations: true }, null),
    ).toEqual({ ok: true, id, readRelations: true });

    // Read once: saving again does not read them again.
    await db.prisma.client.update({ where: { id }, data: { relationsSyncedAt: new Date() } });
    expect(
      await clients.updateClientForUser(userA, id, { ...values, hasRelations: true }, null),
    ).toEqual({ ok: true, id });

    // Off keeps what was read; turning it on again does read them.
    expect(
      await clients.updateClientForUser(userA, id, { ...values, hasRelations: false }, null),
    ).toEqual({ ok: true, id });
    expect(await clients.getClient(userA, id)).toMatchObject({ hasRelations: false });
    expect(
      await clients.updateClientForUser(userA, id, { ...values, hasRelations: true }, null),
    ).toEqual({ ok: true, id, readRelations: true });
  });

  it("an update that does not mention the check leaves it as it was", async () => {
    const id = await createFor(userA, "20000000532", "Sin tocar");
    await clients.updateClientForUser(
      userA,
      id,
      { ...valuesFor("20000000532", "Sin tocar"), clave: null, hasRelations: true },
      null,
    );
    await clients.updateClientForUser(
      userA,
      id,
      { name: "Sin tocar 2", cuit: "20000000532", ivaCondition: null, clave: null },
      null,
    );
    expect((await clients.getClient(userA, id))?.hasRelations).toBe(true);
  });

  it("another user's client never gets its relations check changed", async () => {
    const bId = await createFor(userB, "20000000540", "De B");
    const result = await clients.updateClientForUser(
      userA,
      bId,
      { ...valuesFor("20000000540", "De B"), clave: null, hasRelations: true },
      null,
    );
    expect(result).toMatchObject({ ok: false, notFound: true });
    expect((await clients.getClient(userB, bId))?.hasRelations).toBe(false);
  });

  it("never returns the ciphertext or the clave", async () => {
    const list = await clients.listClients(userA);
    const detail = await clients.getClient(userA, list.clients[0]!.id);
    const dump = JSON.stringify({ list, detail });
    expect(dump).not.toContain("passwordCiphertext");
    expect(dump).not.toContain("clave-secreta-123");
    expect(dump).not.toContain("v1.");
  });
});
