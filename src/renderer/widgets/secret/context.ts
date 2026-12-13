import { createContext, useContext } from 'react';
import { SecretOperations } from '@common/ipc/channels';

type SecretApi = Pick<SecretOperations, 'has' | 'copy' | 'read' | 'save' | 'remove' | 'keyStatus' | 'reset'>;
export const SecretContext = createContext<SecretApi | null>(null);

export function useSecrets() {
  const api = useContext(SecretContext);
  if (!api) {throw new Error('Secret storage unavailable');}
  return api;
}
