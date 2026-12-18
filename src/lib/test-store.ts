import type { SantaRecord } from "./types";

/** An in-memory stand-in for ./store, for tests: `vi.mock("./store", () => memoryStore())`. */
export function memoryStore() {
  const records = new Map<string, SantaRecord>();
  return {
    records,
    async getSanta(id: string) {
      return records.get(id);
    },
    async createSanta(record: SantaRecord) {
      records.set(record.id, record);
      return record;
    },
    async updateSanta(id: string, update: (current: SantaRecord) => Partial<SantaRecord> | null) {
      const current = records.get(id);
      if (!current) return undefined;
      const patch = update(current);
      if (!patch) return undefined;
      const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
      records.set(id, next);
      return next;
    },
    async findSantaByOrderId(orderId: string) {
      return [...records.values()].find((s) => s.orderId === orderId);
    },
  };
}

export function santaRecord(overrides: Partial<SantaRecord> = {}): SantaRecord {
  const now = new Date().toISOString();
  return {
    id: "s1",
    createdAt: now,
    updatedAt: now,
    status: "pending",
    recipient: { name: "Ada", relationship: "friend", interests: ["cocoa"], about: "", avoid: "" },
    budgetCents: 5000,
    shipTo: {
      name: "Ada Lovelace",
      line1: "12 Elm St",
      line2: "",
      city: "Austin",
      state: "TX",
      postalCode: "78701",
      country: "US",
      email: "ada@example.com",
    },
    message: "",
    surprise: false,
    payment: { mode: "stripe", customerId: "cus_1", setupIntentId: "seti_1" },
    ...overrides,
  };
}
