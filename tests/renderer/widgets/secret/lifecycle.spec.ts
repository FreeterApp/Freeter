import { createCloneWorkflowSubCase } from '@/application/useCases/workflow/subs/cloneWorkflow';
import { fixtureWorkflowA } from '@tests/base/fixtures/workflow';
import { fixtureWidgetLayoutItemA } from '@tests/base/fixtures/widgetLayout';
import { attachSecretCleanup, createSecretCleanup } from '@/data/secretCleanup';
import { createCloneWidgetSubCase, SecretCloneError, withSecretCloneWarning } from '@/application/useCases/widget/subs/cloneWidget';
import { createAppState, createPersistentAppState, currentAppStateVersion } from '@/base/state/app';
import { createVersionedObject } from '@common/base/versionedObject';
import { fixtureAppStore } from '@tests/data/fixtures/appStore';
import { fixtureWidgetA } from '@tests/base/fixtures/widget';

const source = fixtureWidgetA({type:'secret'});

it('uses secret re-encryption instead of generic file copying', async () => {
  const cloneSecret = jest.fn();
  const copyObjectData = jest.fn();
  const clone = createCloneWidgetSubCase({
    widgetDataStorageManager: {getObject:jest.fn(), copyObjectData},
    idGenerator: () => 'copy', cloneSecret
  });
  await clone(source);
  expect(cloneSecret).toHaveBeenCalledWith(source.id, 'copy');
  expect(copyObjectData).not.toHaveBeenCalled();
});

it('retains the record on failed persistence and purges after confirmed deletion', async () => {
  const remove = jest.fn();
  const data = {getJson:jest.fn(), setJson:jest.fn()};
  const cleanup = createSecretCleanup(data, {remove, prune: jest.fn()}, () => undefined);
  const original = {[source.id]:source};
  cleanup.track({}, original);
  data.getJson.mockResolvedValueOnce({old:true});
  await cleanup.storage.setJson('app', {current:true});
  expect(remove).not.toHaveBeenCalled();
  data.getJson.mockResolvedValue({current:true});
  await cleanup.storage.setJson('app', {current:true});
  expect(remove).toHaveBeenCalledWith(source.id);
});

it('rolls back only newly cloned secrets across a project when a later copy fails', async () => {
  const removeSecret = jest.fn();
  const clone = createCloneWorkflowSubCase({
    removeSecret,
    idGenerator: () => 'new-workflow',
    cloneWidgetLayoutItemSubCase: jest.fn()
      .mockResolvedValueOnce([fixtureWidgetLayoutItemA(), {...source, id:'first-copy'}])
      .mockResolvedValueOnce([fixtureWidgetLayoutItemA(), {...source, id:'second-copy'}])
      .mockRejectedValueOnce(new Error('locked'))
  });
  const copied: string[] = [];
  const deps = {widgets:{[source.id]:source}};
  const item = fixtureWidgetLayoutItemA({widgetId:source.id});
  await clone(fixtureWorkflowA({layout:[item]}), deps, copied);
  expect(removeSecret).not.toHaveBeenCalled();
  await expect(clone(fixtureWorkflowA({layout:[item, item]}), deps, copied)).rejects.toThrow('locked');
  expect(removeSecret.mock.calls).toEqual([['first-copy'], ['second-copy']]);
});

it('reports a failed or impossible secret copy as a warning instead of an error', async () => {
  const failing = createCloneWidgetSubCase({
    widgetDataStorageManager: {getObject:jest.fn(), copyObjectData:jest.fn()},
    idGenerator: () => 'copy', cloneSecret: jest.fn(async () => { throw new Error('Missing source secret'); })
  });
  await expect(failing(source)).rejects.toBeInstanceOf(SecretCloneError);
  const unavailable = createCloneWidgetSubCase({
    widgetDataStorageManager: {getObject:jest.fn(), copyObjectData:jest.fn()}, idGenerator: () => 'copy'
  });
  await expect(unavailable(source)).rejects.toBeInstanceOf(SecretCloneError);

  const showWarning = jest.fn(async () => undefined);
  await withSecretCloneWarning(() => failing(source).then(() => undefined), showWarning)();
  expect(showWarning).toHaveBeenCalledWith(expect.stringContaining('Could not duplicate a secret'));
  await expect(withSecretCloneWarning(async () => { throw new Error('other'); }, showWarning)()).rejects.toThrow('other');
});

it('keeps the record of a deleted widget while it can still be pasted', async () => {
  const remove = jest.fn();
  const state = createAppState();
  state.ui.copy.widgets.entities[source.id] = {id: source.id, entity: source, deps: {}};
  const data = {getJson:jest.fn(async () => ({current:true})), setJson:jest.fn()};
  const cleanup = createSecretCleanup(data, {remove, prune: jest.fn()}, () => state);
  cleanup.track({}, {[source.id]:source});
  await cleanup.storage.setJson('app', {current:true});
  expect(remove).not.toHaveBeenCalled();

  state.ui.copy.widgets.entities = {};
  await cleanup.storage.setJson('app', {current:true});
  expect(remove).toHaveBeenCalledWith(source.id);
});

it('sweeps orphaned records once, and only after a saved state was loaded', async () => {
  const prune = jest.fn();
  const saved = {ver: 1, obj: {entities: {widgets: {kept: {}}}}};
  const state = createAppState();
  state.entities.widgets.live = {...source, id: 'live'};
  state.ui.copy.widgets.entities[source.id] = {id: source.id, entity: source, deps: {}};
  const data = {getJson:jest.fn(async () => saved), setJson:jest.fn()};

  const fresh = createSecretCleanup({...data, getJson: jest.fn(async () => saved)}, {remove: jest.fn(), prune}, () => state);
  await fresh.storage.setJson('app', saved);
  expect(prune).not.toHaveBeenCalled();

  const cleanup = createSecretCleanup(data, {remove: jest.fn(), prune}, () => state);
  await cleanup.storage.getJson('app');
  await cleanup.storage.setJson('app', saved);
  await cleanup.storage.setJson('app', saved);
  expect(prune).toHaveBeenCalledTimes(1);
  expect(new Set(prune.mock.calls[0][0])).toEqual(new Set(['kept', 'live', source.id]));
});

it('removes the record after a secret widget is deleted from the app store and the state is saved', async () => {
  const state = createAppState();
  state.entities.widgets[source.id] = source;
  const [appStore] = await fixtureAppStore(state);
  const remove = jest.fn();
  const data = {getJson: jest.fn(async () => ({current: true})), setJson: jest.fn()};
  const cleanup = createSecretCleanup(data, {remove, prune: jest.fn()}, () => appStore.get());
  attachSecretCleanup(appStore, cleanup);
  appStore.set({...appStore.get(), entities: {...appStore.get().entities, widgets: {}}});
  await cleanup.storage.setJson('app', {current: true});
  expect(remove).toHaveBeenCalledWith(source.id);
});

it('never sweeps records when the saved state could not be used', async () => {
  const prune = jest.fn();
  const state = createAppState();
  const data = {getJson: jest.fn(async (): Promise<object> => ({broken: true})), setJson: jest.fn()};
  const cleanup = createSecretCleanup(data, {remove: jest.fn(), prune}, () => state);
  await cleanup.storage.getJson('app');
  const fresh = createVersionedObject(createPersistentAppState(state), currentAppStateVersion);
  data.getJson.mockResolvedValue(fresh);
  await cleanup.storage.setJson('app', fresh);
  expect(prune).not.toHaveBeenCalled();
});

it('reads widget ids from the real saved state format', async () => {
  const prune = jest.fn();
  const state = createAppState();
  state.entities.widgets[source.id] = source;
  const saved = createVersionedObject(createPersistentAppState(state), currentAppStateVersion);
  const data = {getJson: jest.fn(async () => saved), setJson: jest.fn()};
  const cleanup = createSecretCleanup(data, {remove: jest.fn(), prune}, () => undefined);
  await cleanup.storage.getJson('app');
  await cleanup.storage.setJson('app', saved);
  expect(prune).toHaveBeenCalledWith([source.id]);
});
