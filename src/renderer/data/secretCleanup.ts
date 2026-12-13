import { AppStore } from '@/application/interfaces/store';
import { AppState } from '@/base/state/app';
import { EntitiesState } from '@/base/state/entities';
import { SecretOperations } from '@common/ipc/channels';
import { DataStorageJson } from '@common/application/interfaces/dataStorage';

type Widgets = EntitiesState['widgets'];
type CleanupApi = Pick<SecretOperations, 'remove'>;

/** Secret widgets that can still be pasted from the copy buffer. */
export function getCopiedSecretIds(state: AppState) {
  const ids = new Set<string>();
  for (const item of Object.values(state.ui.copy.widgets.entities)) {
    if (item?.entity.type === 'secret') {ids.add(item.entity.id);}
  }
  for (const item of Object.values(state.ui.copy.workflows.entities)) {
    for (const widget of Object.values(item?.deps.widgets ?? {})) {
      if (widget?.type === 'secret') {ids.add(widget.id);}
    }
  }
  return ids;
}

export function createSecretCleanup(data: DataStorageJson, api: CleanupApi, getState: () => AppState | undefined) {
  const pending = new Set<string>();

  function track(current: Widgets, previous: Widgets) {
    for (const id of pending) {
      if (current[id]) {pending.delete(id);}
    }
    for (const id of Object.keys(previous)) {
      if (previous[id]?.type === 'secret' && !current[id]) {pending.add(id);}
    }
  }

  async function removeDeleted(removed: string[]) {
    const state = getState();
    const copied = state ? getCopiedSecretIds(state) : new Set<string>();
    for (const id of removed) {
      if (!pending.has(id) || copied.has(id)) {continue;}
      try {
        await api.remove(id);
        pending.delete(id);
      } catch {
        console.warn('Secret cleanup deferred until the next save.');
      }
    }
  }

  const storage: DataStorageJson = {
    getJson: key => data.getJson(key),
    async setJson(key, state) {
      const removed = [...pending];
      await data.setJson(key, state);
      if (!removed.length) {return;}
      // The file storage can resolve even when a write failed.
      if (JSON.stringify(await data.getJson(key)) !== JSON.stringify(state)) {return;}
      await removeDeleted(removed);
    }
  };
  return {storage, track};
}

export function attachSecretCleanup(appStore: AppStore, cleanup: ReturnType<typeof createSecretCleanup>) {
  return appStore.subscribeWithStrictEq(state => state.entities.widgets, cleanup.track);
}
