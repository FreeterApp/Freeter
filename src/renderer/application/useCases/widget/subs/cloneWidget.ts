/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { DataStorageRenderer } from '@/application/interfaces/dataStorage';
import { IdGenerator } from '@/application/interfaces/idGenerator';
import { Widget } from '@/base/widget';
import { ObjectManager } from '@common/base/objectManager';

export class SecretCloneError extends Error {}

/** Shows a warning instead of failing when a secret could not be duplicated. */
export function withSecretCloneWarning<Args extends unknown[]>(
  operation: (...args: Args) => Promise<void>,
  showWarning: (message: string) => Promise<unknown>
) {
  return async (...args: Args) => {
    try {
      await operation(...args);
    } catch (error) {
      if (!(error instanceof SecretCloneError)) {
        throw error;
      }
      await showWarning(error.message);
    }
  };
}

type Deps = {
  widgetDataStorageManager: ObjectManager<DataStorageRenderer>;
  idGenerator: IdGenerator;
  cloneSecret?: (from: string, to: string) => Promise<void>;
}
export function createCloneWidgetSubCase({
  widgetDataStorageManager,
  idGenerator,
  cloneSecret,
}: Deps) {
  async function subCase(widget: Widget): Promise<Widget> {
    const newWidget: Widget = {
      ...widget,
      id: idGenerator()
    }
    if (widget.type === 'secret') {
      if (!cloneSecret) {
        throw new SecretCloneError('Secret storage unavailable');
      }
      try {
        await cloneSecret(widget.id, newWidget.id);
      } catch {
        throw new SecretCloneError('Could not duplicate a secret. Check your local key and storage, then try again.');
      }
    } else {
      await widgetDataStorageManager.copyObjectData(widget.id, newWidget.id);
    }
    return newWidget;
  }

  return subCase;
}

export type CloneWidgetSubCase = ReturnType<typeof createCloneWidgetSubCase>;
