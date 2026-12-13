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
  const cleanup = createSecretCleanup(data, {remove}, () => undefined);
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
  const cleanup = createSecretCleanup(data, {remove}, () => state);
  cleanup.track({}, {[source.id]:source});
  await cleanup.storage.setJson('app', {current:true});
  expect(remove).not.toHaveBeenCalled();

  state.ui.copy.widgets.entities = {};
  await cleanup.storage.setJson('app', {current:true});
  expect(remove).toHaveBeenCalledWith(source.id);
});

it('removes the record after a secret widget is deleted from the app store and the state is saved', async () => {
  const state = createAppState();
  state.entities.widgets[source.id] = source;
  const [appStore] = await fixtureAppStore(state);
  const remove = jest.fn();
  const data = {getJson: jest.fn(async () => ({current: true})), setJson: jest.fn()};
  const cleanup = createSecretCleanup(data, {remove}, () => appStore.get());
  attachSecretCleanup(appStore, cleanup);
  appStore.set({...appStore.get(), entities: {...appStore.get().entities, widgets: {}}});
  await cleanup.storage.setJson('app', {current: true});
  expect(remove).toHaveBeenCalledWith(source.id);
});

it('preserves records across a failed load and a second launch with fresh state', async () => {
  let disk: unknown = {broken: true};
  const data = {
    getJson: async () => disk,
    setJson: async (_key: string, value: unknown) => { disk = value; }
  };
  const remove = jest.fn();
  const api = {remove, prune: jest.fn()};
  for (const topBar of [true, false]) {
    const state = createAppState();
    const cleanup = createSecretCleanup(data, api, () => state);
    await cleanup.storage.getJson('app');
    const saved = createVersionedObject(createPersistentAppState({...state, ui: {...state.ui, topBar}}), currentAppStateVersion);
    await cleanup.storage.setJson('app', saved);
  }
  expect(api.prune).not.toHaveBeenCalled();
  expect(remove).not.toHaveBeenCalled();
});
