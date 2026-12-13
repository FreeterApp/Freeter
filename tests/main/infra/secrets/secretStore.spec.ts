import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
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

it('copies nothing for a widget that never had a value', async () => {
  const store = createSecretStore(root, protector);
  await store.clone(first, second);
  expect(await store.has(second)).toBe(false);
});

it('reports an unreadable key and resets storage into a backup', async () => {
  const store = createSecretStore(root, protector);
  expect(await store.keyStatus()).toBe('none');
  await store.save(first, 'one');
  expect(await store.keyStatus()).toBe('ok');
  await writeFile(keyPath(), Buffer.from('broken'));
  expect(await store.keyStatus()).toBe('unreadable');
  await expect(store.save(second, 'two')).rejects.toThrow();

  await store.reset();
  expect(await store.keyStatus()).toBe('none');
  await store.save(second, 'two');
  expect(await store.read(second)).toBe('two');
  const [backup] = await readdir(join(root, 'backups'));
  expect(await readdir(join(root, 'backups', backup, 'records'))).toEqual([first + '.enc']);

  await rm(keyPath());
  expect(await store.keyStatus()).toBe('unreadable');
});

it('moves an unprotected key under OS protection once it becomes available', async () => {
  await createSecretStore(root, protector).save(first, 'one');
  const plain = await readFile(keyPath());
  const store = createSecretStore(root, {...protector, available: () => true});
  expect(await store.read(first)).toBe('one');
  const upgraded = await readFile(keyPath());
  expect(upgraded).not.toEqual(plain);
  expect(upgraded[32]).toBe(2);
  expect(await createSecretStore(root, {...protector, available: () => true}).read(first)).toBe('one');
});

it('reports a locked keyring instead of a lost key', async () => {
  await createSecretStore(root, {...protector, available: () => true}).save(first, 'one');
  const locked = createSecretStore(root, protector);
  expect(await locked.keyStatus()).toBe('locked');
  await expect(locked.read(first)).rejects.toThrow();
  expect(await createSecretStore(root, {...protector, available: () => true}).read(first)).toBe('one');
});

it('puts the key back when the records cannot be moved during a reset', async () => {
  const store = createSecretStore(root, protector);
  await store.save(first, 'one');
  const original = await readFile(keyPath());
  await writeFile(keyPath(), 'damaged');
  const fs = jest.requireActual<typeof import('node:fs/promises')>('node:fs/promises');
  const realRename = fs.rename;
  const rename = jest.spyOn(fs, 'rename');
  rename.mockImplementation(async (from, to) => {
    if (String(from).endsWith('records')) {throw Object.assign(new Error('busy'), {code: 'EBUSY'});}
    return realRename(from, to);
  });
  await expect(store.reset()).rejects.toThrow('busy');
  rename.mockRestore();
  expect(await readFile(keyPath(), 'utf8')).toBe('damaged');
  await writeFile(keyPath(), original);
  expect(await store.keyStatus()).toBe('ok');
  expect(await store.read(first)).toBe('one');
});

it('keeps a valid protected key when the OS cannot unwrap it temporarily', async () => {
  const system = {...protector, available: () => true};
  await createSecretStore(root, system).save(first, 'one');
  const unwrap = jest.fn(system.unwrap).mockImplementation(() => { throw new Error('Try later'); });
  const store = createSecretStore(root, {...system, unwrap});
  await expect(store.read(first)).rejects.toThrow();
  expect(await store.keyStatus()).toBe('locked');
  await expect(store.reset()).rejects.toThrow();
  unwrap.mockImplementation(system.unwrap);
  expect(await store.read(first)).toBe('one');
});

it('refuses a stale reset request if the original key is readable again', async () => {
  const store = createSecretStore(root, protector);
  await store.save(first, 'one');
  await expect(store.reset()).rejects.toThrow();
  expect(await store.read(first)).toBe('one');
});
