/**
 * Whether the OS really protects the secret key. On Linux the basic_text backend
 * only obfuscates data, so it counts as no protection.
 */
export function isOsProtectionAvailable(platform: NodeJS.Platform, encryptionAvailable: boolean, getBackend: () => string) {
  return encryptionAvailable && (platform !== 'linux' || getBackend() !== 'basic_text');
}
