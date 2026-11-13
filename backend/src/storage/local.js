import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

export class LocalReceiptStorage {
  constructor(root) {
    this.root = resolve(root);
  }

  pathFor(key) {
    if (!/^[0-9a-f-]{36}\.jpg$/.test(key)) throw new Error('Clave de almacenamiento inválida.');
    const path = resolve(this.root, key);
    if (!path.startsWith(`${this.root}${sep}`)) throw new Error('Ruta de almacenamiento inválida.');
    return path;
  }

  async save(key, buffer) {
    await mkdir(this.root, { recursive: true });
    const finalPath = this.pathFor(key);
    const temporaryPath = `${finalPath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, buffer, { flag: 'wx', mode: 0o600 });
      await rename(temporaryPath, finalPath);
    } catch (error) {
      try { await unlink(temporaryPath); } catch { /* No se alcanzó a crear o ya se movió. */ }
      throw error;
    }
  }

  read(key) {
    return readFile(this.pathFor(key));
  }

  async remove(key) {
    try { await unlink(this.pathFor(key)); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
}
