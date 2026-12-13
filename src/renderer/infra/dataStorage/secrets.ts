import { ipcSecretChannel, SecretOperations } from '@common/ipc/channels';
import { electronIpcRenderer } from '@/infra/mainApi/mainApi';

function request<K extends keyof SecretOperations>(operation: K, ...args: Parameters<SecretOperations[K]>) {
  return electronIpcRenderer.invoke<[K, ...Parameters<SecretOperations[K]>], Awaited<ReturnType<SecretOperations[K]>>>(ipcSecretChannel, operation, ...args);
}

export const secrets: SecretOperations = {
  read: id => request('read', id),
  has: id => request('has', id),
  copy: id => request('copy', id),
  save: (id, value) => request('save', id, value),
  clone: (from, to) => request('clone', from, to),
  remove: id => request('remove', id),
  prune: keep => request('prune', keep),
  keyStatus: () => request('keyStatus'),
  reset: () => request('reset')
};
