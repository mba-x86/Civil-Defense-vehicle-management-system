import 'server-only';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';

// Letter scans live on the server's disk: <STORAGE_DIR>/letters/<letter id>/<uuid>.<ext>.
const ROOT = () => path.resolve(process.env.STORAGE_DIR ?? './storage', 'letters');
const SAFE = /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(pdf|jpg|png|webp)$/i;

/** Absolute path for a stored object, or null for anything that is not one of ours (no traversal). */
export function resolveObject(p: string): string | null {
  if (!SAFE.test(p)) return null;
  return path.join(ROOT(), p);
}

export async function putObject(p: string, data: Uint8Array): Promise<void> {
  const abs = resolveObject(p);
  if (!abs) throw new Error('bad path');
  await mkdir(path.dirname(abs), { recursive: true });
  const tmp = `${abs}.part`;
  await writeFile(tmp, data, { flag: 'wx' });
  await rename(tmp, abs);
}

export async function objectSize(p: string): Promise<number | null> {
  const abs = resolveObject(p);
  if (!abs) return null;
  try { return (await stat(abs)).size; } catch { return null; }
}

export async function removeObjects(paths: string[]): Promise<void> {
  await Promise.all(paths.map(p => {
    const abs = resolveObject(p);
    return abs ? rm(abs, { force: true }) : undefined;
  }));
}

export const MIME_BY_EXT: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
