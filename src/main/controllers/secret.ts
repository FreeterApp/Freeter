import { ipcSecretChannel, SecretArgs, secretClipboardClearSeconds, SecretOperations } from '@common/ipc/channels';
import { hostFreeterApp, schemeFreeterFile } from '@common/infra/network';
import { BrowserWindow } from '@/application/interfaces/browserWindow';
import { Controller } from './controller';

export const clipboardClearDelayMs = secretClipboardClearSeconds * 1000;

interface Deps {
  getWindow(): BrowserWindow | null;
  writeText(text: string): void;
  readText(): string;
  onQuit?(listener: () => void): void;
  store: Omit<SecretOperations, 'copy'>;
}

export function createSecretController({getWindow, writeText, readText, onQuit, store}: Deps): Controller<SecretArgs, string | boolean | void> {
  let clearTimer: ReturnType<typeof setTimeout> | undefined;
  let copied: string | undefined;

  // Clears the clipboard, unless the user has copied something else since.
  function clearCopied() {
    clearTimeout(clearTimer);
    clearTimer = undefined;
    const secret = copied;
    copied = undefined;
    if (secret === undefined) {return;}
    try {
      if (readText() === secret) {writeText('');}
    } catch {
      console.warn('Could not clear the copied secret from the clipboard.');
    }
  }

  function scheduleClear(secret: string) {
    clearTimeout(clearTimer);
    copied = secret;
    clearTimer = setTimeout(clearCopied, clipboardClearDelayMs);
    clearTimer.unref?.();
  }

  onQuit?.(clearCopied);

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
          case 'prune': return await store.prune(id);
          case 'keyStatus': return await store.keyStatus();
          case 'reset': return await store.reset();
          case 'copy': {
            const secret = await store.read(id);
            if (secret === undefined) {throw new Error('No secret');}
            writeText(secret);
            scheduleClear(secret);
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
