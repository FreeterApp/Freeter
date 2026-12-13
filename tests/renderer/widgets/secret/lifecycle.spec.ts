import { createCloneWorkflowSubCase } from '@/application/useCases/workflow/subs/cloneWorkflow';
import { fixtureWorkflowA } from '@tests/base/fixtures/workflow';
import { fixtureWidgetLayoutItemA } from '@tests/base/fixtures/widgetLayout';
import { createSecretCleanup } from '@/data/secretCleanup';
import { createCloneWidgetSubCase } from '@/application/useCases/widget/subs/cloneWidget';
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
  const cleanup = createSecretCleanup(data, remove);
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
