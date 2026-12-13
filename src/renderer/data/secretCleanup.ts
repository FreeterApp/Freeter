import { AppStore } from '@/application/interfaces/store';
import { AppState } from '@/base/state/app';
import { EntitiesState } from '@/base/state/entities';
import { SecretOperations } from '@common/ipc/channels';
import { DataStorageJson } from '@common/application/interfaces/dataStorage';
import { isVersionedObject } from '@common/base/versionedObject';

type Widgets = EntitiesState['widgets'];
type CleanupApi = Pick<SecretOperations, 'remove' | 'prune'>;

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

function getSavedWidgetIds(saved: unknown): string[] | undefined {
  const widgets = (saved as {obj?: {entities?: {widgets?: unknown}}} | null)?.obj?.entities?.widgets;
  return widgets && typeof widgets === 'object' ? Object.keys(widgets) : undefined;
}

export function createSecretCleanup(data: DataStorageJson, api: CleanupApi, getState: () => AppState | undefined) {
  const pending = new Set<string>();
  // Orphans are swept only when a saved state was loaded, so a failed load can never wipe all records.
  let loaded = false;
  let pruned = false;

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

  async function pruneOrphans(saved: unknown) {
    const savedIds = getSavedWidgetIds(saved);
    if (!loaded || pruned || !savedIds) {return;}
    const state = getState();
    const keep = new Set([
      ...savedIds,
      ...Object.keys(state?.entities.widgets ?? {}),
      ...(state ? getCopiedSecretIds(state) : [])
    ]);
    try {
      await api.prune([...keep]);
      pruned = true;
    } catch {
      console.warn('Unused secret records will be removed on a later save.');
    }
  }

  const storage: DataStorageJson = {
    async getJson(key) {
      const result = await data.getJson(key);
      // Freeter starts from a fresh state when the saved one is unusable; sweeping against it would delete every record.
      if (result && isVersionedObject(result) && getSavedWidgetIds(result)) {loaded = true;}
      return result;
    },
    async setJson(key, state) {
      const removed = [...pending];
      await data.setJson(key, state);
      if (!removed.length && (pruned || !loaded)) {return;}
      // The file storage can resolve even when a write failed.
      if (JSON.stringify(await data.getJson(key)) !== JSON.stringify(state)) {return;}
      await removeDeleted(removed);
      await pruneOrphans(state);
    }
  };
  return {storage, track};
}

export function attachSecretCleanup(appStore: AppStore, cleanup: ReturnType<typeof createSecretCleanup>) {
  return appStore.subscribeWithStrictEq(state => state.entities.widgets, cleanup.track);
}
