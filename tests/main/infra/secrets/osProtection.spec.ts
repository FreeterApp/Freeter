import { isOsProtectionAvailable } from '@/infra/secrets/osProtection';

it('treats the Linux basic_text backend and missing encryption as no protection', () => {
  expect(isOsProtectionAvailable('linux', true, () => 'basic_text')).toBe(false);
  expect(isOsProtectionAvailable('linux', true, () => 'gnome_libsecret')).toBe(true);
  expect(isOsProtectionAvailable('darwin', true, () => 'unknown')).toBe(true);
  expect(isOsProtectionAvailable('win32', false, () => 'unknown')).toBe(false);
});
