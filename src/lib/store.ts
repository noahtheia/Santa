import { promises as fs } from "fs";
import path from "path";
import type { SantaRecord } from "./types";

/**
 * Development-only persistence: one JSON file under .data/ (gitignored).
 *
 * Swap this for a real database (e.g. Postgres) before deploying; serverless
 * hosts have a read-only or ephemeral filesystem. Keep the same three
 * functions and nothing else needs to change.
 */

const DATA_DIR = path.join(process.cwd(), ".data");
const DATA_FILE = path.join(DATA_DIR, "santas.json");

// Serialize writes within this process so concurrent updates don't clobber each other.
let queue: Promise<unknown> = Promise.resolve();
function serialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = queue.then(fn, fn);
  queue = next.catch(() => {});
  return next;
}

async function readAll(): Promise<Record<string, SantaRecord>> {
  try {
    return JSON.parse(await fs.readFile(DATA_FILE, "utf8"));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw err;
  }
}

async function writeAll(all: Record<string, SantaRecord>): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmp = `${DATA_FILE}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(all, null, 2));
  await fs.rename(tmp, DATA_FILE);
}

export async function getSanta(id: string): Promise<SantaRecord | undefined> {
  return (await readAll())[id];
}

export function createSanta(record: SantaRecord): Promise<SantaRecord> {
  return serialized(async () => {
    const all = await readAll();
    all[record.id] = record;
    await writeAll(all);
    return record;
  });
}

/**
 * Apply `update` to the stored record. If `update` returns null the record is
 * left untouched, which lets callers do compare-and-set state transitions.
 */
export function updateSanta(
  id: string,
  update: (current: SantaRecord) => Partial<SantaRecord> | null,
): Promise<SantaRecord | undefined> {
  return serialized(async () => {
    const all = await readAll();
    const current = all[id];
    if (!current) return undefined;
    const patch = update(current);
    if (!patch) return undefined;
    const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
    all[id] = next;
    await writeAll(all);
    return next;
  });
}

/** Find the Secret Santa a partner order belongs to (a scan; fine for the dev store). */
export async function findSantaByOrderId(orderId: string): Promise<SantaRecord | undefined> {
  return Object.values(await readAll()).find((s) => s.orderId === orderId);
}
