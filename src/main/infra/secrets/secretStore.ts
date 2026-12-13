import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { readdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createProfileKey, isMissing, KeyProtector, readOptional, writePrivate } from './profileKey';

const version = 1;
const ivLength = 12;
const tagLength = 16;
const tagOffset = 1 + ivLength;
const bodyOffset = tagOffset + tagLength;
const idPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function createSecretStore(root: string, protector: KeyProtector, startedAt = Date.now()) {
  const profileKey = createProfileKey(root, protector);
  const recordsDir = join(root, 'records');
  function path(id: string) {
    if (typeof id !== 'string' || !idPattern.test(id)) {
      throw new Error('Invalid widget ID');
    }
    return join(recordsDir, id + '.enc');
  }

  async function read(id: string) {
    const record = await readOptional(path(id));
    if (!record) {return undefined;}
    if (record[0] !== version || record.length <= bodyOffset) {throw new Error('Invalid record');}
    const key = await profileKey.getKey(false);
    const decipher = createDecipheriv('aes-256-gcm', key, record.subarray(1, tagOffset));
    decipher.setAAD(Buffer.from(version + ':' + id));
    decipher.setAuthTag(record.subarray(tagOffset, bodyOffset));
    return Buffer.concat([decipher.update(record.subarray(bodyOffset)), decipher.final()]).toString();
  }

  async function save(id: string, value: string, exclusive = false) {
    const target = path(id);
    if (typeof value !== 'string' || !value) {throw new Error('Empty secret');}
    const key = await profileKey.getKey(true);
    const iv = randomBytes(ivLength);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(version + ':' + id));
    const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
    await writePrivate(target, Buffer.concat([Buffer.of(version), iv, cipher.getAuthTag(), data]), exclusive);
  }

  // Removes records that no saved widget refers to. Records written during this run are kept,
  // because their widgets may not have reached the saved state yet.
  async function prune(keep: string[]) {
    if (!Array.isArray(keep) || keep.some(id => typeof id !== 'string')) {throw new Error('Invalid widget IDs');}
    const kept = new Set(keep);
    let names: string[];
    try {
      names = await readdir(recordsDir);
    } catch (error) {
      if (isMissing(error)) {return;}
      throw error;
    }
    for (const name of names) {
      const id = name.slice(0, -'.enc'.length);
      if (!name.endsWith('.enc') || !idPattern.test(id) || kept.has(id)) {continue;}
      const file = join(recordsDir, name);
      let modified: number;
      try {
        modified = (await stat(file)).mtimeMs;
      } catch (error) {
        // The record was removed while the sweep was running.
        if (isMissing(error)) {continue;}
        throw error;
      }
      if (modified < startedAt) {
        await rm(file, {force: true});
      }
    }
  }

  return {
    read, save, prune,
    has: async (id: string) => !!await readOptional(path(id)),
    remove: async (id: string) => rm(path(id), {force:true}),
    async clone(from: string, to: string) {
      // A widget without a value has no record, so its copy has none either.
      const value = await read(from);
      if (value !== undefined) {await save(to, value, true);}
    },
    keyStatus: () => profileKey.status(),
    reset: () => profileKey.reset()
  };
}
