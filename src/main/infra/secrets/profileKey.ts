import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { link, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface KeyProtector {
  available(): boolean;
  wrap(value: string): Buffer;
  unwrap(value: Buffer): string;
}

export async function readOptional(path: string) {
  try {
    return await readFile(path);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {return undefined;}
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

function decode(bytes: Buffer, protector: KeyProtector) {
  const data = bytes.subarray(32);
  if (!checksum(data).equals(bytes.subarray(0, 32))) {throw new Error('Invalid key file');}
  const payload = data.subarray(1);
  if (data[0] === 1 && payload.length === 32) {return payload;}
  if (data[0] === 2 && protector.available()) {
    const key = Buffer.from(protector.unwrap(payload), 'base64');
    if (key.length === 32) {return key;}
  }
  throw new Error('Profile key unavailable');
}

export function createProfileKey(root: string, protector: KeyProtector) {
  const path = join(root, 'keys', 'profile.key');
  const records = join(root, 'records');
  let creating: Promise<Buffer> | undefined;

  async function loadOrCreate() {
    const bytes = await readOptional(path);
    if (bytes) {
      return decode(bytes, protector);
    }
    await mkdir(records, {recursive: true, mode: 0o700});
    if ((await readdir(records)).some(name => name.endsWith('.enc'))) {
      throw new Error('Missing profile key');
    }
    const key = randomBytes(32);
    const data = protector.available()
      ? Buffer.concat([Buffer.of(2), protector.wrap(key.toString('base64'))])
      : Buffer.concat([Buffer.of(1), key]);
    await writePrivate(path, Buffer.concat([checksum(data), data]), true);
    return key;
  }

  return async (allowCreate: boolean) => {
    if (allowCreate) {
      creating ??= loadOrCreate().finally(() => { creating = undefined; });
      return creating;
    }
    const bytes = await readOptional(path);
    if (!bytes) {
      throw new Error('Missing profile key');
    }
    return decode(bytes, protector);
  };
}
