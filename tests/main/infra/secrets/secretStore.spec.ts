import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createSecretStore } from '@/infra/secrets/secretStore';

const first = randomUUID();
const second = randomUUID();
let root: string;
const record = (id: string) => join(root, 'records', id + '.enc');
const keyPath = () => join(root, 'keys', 'profile.key');
const protector = {
  available: () => false,
  wrap: (value: string) => Buffer.from(value.split('').reverse().join('')),
  unwrap: (value: Buffer) => value.toString().split('').reverse().join('')
};
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), 'freeter-test-')); });
afterEach(async () => { await rm(root, {recursive: true, force: true}); });

it.each([true, false])('re-encrypts independent clones after restart (protected: %s)', async available => {
  const open = () => createSecretStore(root, {...protector, available: () => available});
  const store = open();
  expect(await store.read(first)).toBeUndefined();
  await store.save(first, 'example-secret');
  const key = await readFile(keyPath());
  await open().clone(first, second);
  const a = await readFile(record(first));
  const b = await readFile(record(second));
  expect(a.includes('example-secret')).toBe(false);
  expect(a.subarray(1, 13)).not.toEqual(b.subarray(1, 13));
  await store.save(first, 'changed');
  expect(await open().read(second)).toBe('example-secret');
  await store.remove(second);
  expect(await store.has(second)).toBe(false);
  expect(await store.read(first)).toBe('changed');
  expect(await readFile(keyPath())).toEqual(key);
});

it('rejects swapped records and a missing key without overwriting data', async () => {
  const store = createSecretStore(root, protector);
  await Promise.all([store.save(first, 'one'), store.save(second, 'two')]);
  expect(await store.read(first)).toBe('one');
  await writeFile(record(first), await readFile(record(second)));
  await expect(store.read(first)).rejects.toThrow();
  await rm(keyPath());
  await expect(createSecretStore(root, protector).save(second, 'new')).rejects.toThrow();
  await expect(readFile(keyPath())).rejects.toMatchObject({code: 'ENOENT'});
});

it('never silently downgrades a protected profile', async () => {
  await createSecretStore(root, {...protector, available: () => true}).save(first, 'one');
  const previous = await readFile(keyPath());
  await expect(createSecretStore(root, protector).save(first, 'two')).rejects.toThrow();
  expect(await readFile(keyPath())).toEqual(previous);
});

it('does not fall back to a plain key when the OS denies wrapping', async () => {
  const store = createSecretStore(root, {
    ...protector, available: () => true, wrap: () => { throw new Error('Denied'); }
  });
  await expect(store.save(first, 'demo')).rejects.toThrow('Denied');
  await expect(readFile(keyPath())).rejects.toMatchObject({code: 'ENOENT'});
  expect(await store.has(first)).toBe(false);
});

it('does not replace another record during clone and rejects invalid IDs', async () => {
  const store = createSecretStore(root, protector);
  await store.save(first, 'first');
  await store.save(second, 'second');
  await expect(store.clone(first, second)).rejects.toThrow();
  expect(await store.read(second)).toBe('second');
  await expect(store.save('invalid', 'demo')).rejects.toThrow();
});
