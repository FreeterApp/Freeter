import { EntitiesState } from '@/base/state/entities';
import { DataStorageJson } from '@common/application/interfaces/dataStorage';

type Widgets = EntitiesState['widgets'];

export function createSecretCleanup(data: DataStorageJson, remove: (id: string) => Promise<void>) {
  const pending = new Set<string>();

  function track(current: Widgets, previous: Widgets) {
    for (const id of pending) {
      if (current[id]) {pending.delete(id);}
    }
    for (const id of Object.keys(previous)) {
      if (previous[id]?.type === 'secret' && !current[id]) {pending.add(id);}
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
      for (const id of removed) {
        if (!pending.has(id)) {continue;}
        try {
          await remove(id);
          pending.delete(id);
        } catch {
          console.warn('Secret cleanup deferred until the next save.');
        }
      }
    }
  };
  return {storage, track};
}
