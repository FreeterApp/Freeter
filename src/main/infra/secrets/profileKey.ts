import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface KeyProtector {
  available(): boolean;
  wrap(value: string): Buffer;
  unwrap(value: Buffer): string;
}

export type KeyStatus = 'ok' | 'none' | 'locked' | 'unreadable';

export function isMissing(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

export async function readOptional(path: string) {
  try {
    return await readFile(path);
  } catch (error) {
    if (isMissing(error)) {return undefined;}
    throw error;
  }
}

export async function writePrivate(path: string, data: Buffer, exclusive = false) {
  await mkdir(dirname(path), {recursive: true, mode: 0o700});
  const temp = path + '.' + randomUUID();
  try {
    await writeFile(temp, data, {flag: 'wx', mode: 0o600});
    if (exclusive) {
      await link(temp, path);
    } else {
      await rename(temp, path);
    }
  } finally {
    await rm(temp, {force: true});
  }
}

function checksum(data: Buffer) {
  return createHash('sha256').update(data).digest();
}

function encode(key: Buffer, protector: KeyProtector) {
  const data = protector.available()
    ? Buffer.concat([Buffer.of(2), protector.wrap(key.toString('base64'))])
    : Buffer.concat([Buffer.of(1), key]);
  return Buffer.concat([checksum(data), data]);
}

function parseKey(bytes: Buffer) {
  const data = bytes.subarray(32);
  if (!checksum(data).equals(bytes.subarray(0, 32))) {return undefined;}
  const payload = data.subarray(1);
  if (data[0] === 1 && payload.length === 32) {return {payload, protected: false};}
  if (data[0] === 2 && payload.length > 0) {return {payload, protected: true};}
  return undefined;
}

function unwrapKey(payload: Buffer, protector: KeyProtector) {
  if (!protector.available()) {throw new Error('Profile key unavailable');}
  const key = Buffer.from(protector.unwrap(payload), 'base64');
  if (key.length !== 32) {throw new Error('Invalid unwrapped key');}
  return key;
}

export function createProfileKey(root: string, protector: KeyProtector) {
  const path = join(root, 'keys', 'profile.key');
  const records = join(root, 'records');
  let creating: Promise<Buffer> | undefined;
  let upgradeChecked = false;

  async function hasRecords() {
    try {
      return (await readdir(records)).some(name => name.endsWith('.enc'));
    } catch (error) {
      if (isMissing(error)) {return false;}
      throw error;
    }
  }

  // A key written while OS protection was unavailable is rewrapped once protection appears.
  async function load(bytes: Buffer) {
    const record = parseKey(bytes);
    if (!record) {throw new Error('Invalid key file');}
    if (record.protected) {return unwrapKey(record.payload, protector);}
    const key = record.payload;
    if (!upgradeChecked) {
      upgradeChecked = true;
      if (protector.available()) {
        try {
          await writePrivate(path, encode(key, protector));
        } catch {
          console.warn('Could not move the secret key under OS protection.');
        }
      }
    }
    return key;
  }

  async function loadOrCreate() {
    const bytes = await readOptional(path);
    if (bytes) {
      return load(bytes);
    }
    await mkdir(records, {recursive: true, mode: 0o700});
    if (await hasRecords()) {
      throw new Error('Missing profile key');
    }
    const key = randomBytes(32);
    await writePrivate(path, encode(key, protector), true);
    return key;
  }

  async function getKey(allowCreate: boolean) {
    if (allowCreate) {
      creating ??= loadOrCreate().finally(() => { creating = undefined; });
      return creating;
    }
    const bytes = await readOptional(path);
    if (!bytes) {
      throw new Error('Missing profile key');
    }
    return load(bytes);
  }

  async function status(): Promise<KeyStatus> {
    const bytes = await readOptional(path);
    if (!bytes) {
      return await hasRecords() ? 'unreadable' : 'none';
    }
    const record = parseKey(bytes);
    if (!record) {return 'unreadable';}
    if (!record.protected) {return 'ok';}
    try {
      unwrapKey(record.payload, protector);
      return 'ok';
    } catch {
      // A valid wrapped key may be temporarily inaccessible even when the OS reports support.
      return 'locked';
    }
  }

  // Moves the key and every record aside instead of deleting them, so they can be restored by hand.
  async function reset() {
    await creating?.catch(() => undefined);
    if (await status() !== 'unreadable') {
      throw new Error('Reset requires a missing or damaged profile key');
    }
    const backup = join(root, 'backups', new Date().toISOString().replace(/[:.]/g, '-'));
    await mkdir(backup, {recursive: true, mode: 0o700});
    const moved: string[] = [];
    try {
      for (const name of ['keys', 'records']) {
        try {
          await rename(join(root, name), join(backup, name));
          moved.push(name);
        } catch (error) {
          if (!isMissing(error)) {throw error;}
        }
      }
    } catch (error) {
      // Put back what was already moved, so the key never ends up apart from its records.
      for (const name of moved) {
        await rename(join(backup, name), join(root, name)).catch(() => undefined);
      }
      throw error;
    }
    upgradeChecked = false;
  }

  return {getKey, status, reset};
}
