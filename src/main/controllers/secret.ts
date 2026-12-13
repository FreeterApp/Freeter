import { ipcSecretChannel, SecretArgs, SecretOperations } from '@common/ipc/channels';
import { hostFreeterApp, schemeFreeterFile } from '@common/infra/network';
import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { Controller } from './controller';

interface Deps {
  getWindow(): BrowserWindow | null;
  writeText(text: string): void;
  store: Omit<SecretOperations, 'copy'>;
}

export function createSecretController({getWindow, writeText, store}: Deps): Controller<SecretArgs, string | boolean | void> {
  return {
    channel: ipcSecretChannel,
    async handle(event, ...args) {
      const current = getWindow();
      if (!current || event.getSenderBrowserWindow() !== current || !event.isSenderFrameMain ||
          event.senderFrame?.url !== `${schemeFreeterFile}://${hostFreeterApp}/index.html`) {
        throw new Error('Invalid secret request');
      }
      const [operation, id, value] = args;
      try {
        switch (operation) {
          case 'has': return await store.has(id);
          case 'read': return await store.read(id);
          case 'save': return await store.save(id, value);
          case 'remove': return await store.remove(id);
          case 'clone': return await store.clone(id, value);
          case 'keyStatus': return await store.keyStatus();
          case 'reset': return await store.reset();
          case 'copy': {
            const secret = await store.read(id);
            if (secret === undefined) {throw new Error('No secret');}
            writeText(secret);
            return undefined;
          }
          default: throw new Error('Invalid operation');
        }
      } catch (error) {
        // Error messages from the store and crypto never contain the secret value.
        console.error(`Secret operation "${String(operation)}" failed:`, error instanceof Error ? error.message : error);
        throw new Error('Secret operation failed');
      }
    }
  };
}
