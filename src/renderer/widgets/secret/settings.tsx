import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/widgets/appModules';
import { useSecrets } from './context';
import { useReveal } from './useReveal';
import eye from './eye.svg';
import styles from './secret.module.scss';

interface Props {
  id: string;
  name: string;
  onSave(name: string): void;
  onCancel(): void;
}

const keyLostMessage = 'The local key for secrets cannot be read, so no secret can be read or saved. ' +
  'You can reset secret storage: every Secret widget becomes empty, and the old files are moved to a backup folder.';

const keyLockedMessage = 'Your system keyring is locked or unavailable, so secrets cannot be read or saved. ' +
  'Check access and reopen Widget Settings to try again.';

export function SecretSettings({id, name, onSave, onCancel}: Props) {
  const api = useSecrets();
  const [title, setTitle] = useState(name);
  const [original, setOriginal] = useState<string>();
  const [readFailed, setReadFailed] = useState(false);
  const [keyLost, setKeyLost] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const {revealed, toggle, hide} = useReveal();

  const checkKey = useCallback(async () => {
    try {
      const status = await api.keyStatus();
      setKeyLost(status === 'unreadable');
      setConfirmReset(false);
      if (status === 'locked') {
        setError(keyLockedMessage);
        return true;
      }
      if (status === 'unreadable') {
        setError(keyLostMessage);
        return true;
      }
    } catch {
      // Keep the original message when the key status is unknown.
    }
    return false;
  }, [api]);

  useEffect(() => {
    let active = true;
    api.read(id).then(result => {
      if (active) {
        setOriginal(result ?? '');
        setValue(result ?? '');
      }
    }).catch(async () => {
      if (!active) {return;}
      // The name can still be changed and the value replaced, even when the stored one cannot be read.
      setOriginal('');
      setReadFailed(true);
      setError('Cannot read the stored secret. You can still rename the widget or enter a new value.');
      await checkKey();
    });
    return () => {active = false;};
  }, [api, id, checkKey]);

  async function save() {
    if (original === undefined || saving) {return;}
    hide();
    setSaving(true);
    try {
      if (value && value !== original) {
        await api.save(id, value);
      } else if (!value && original) {
        await api.remove(id);
      }
      onSave(title);
    } catch {
      if (!await checkKey()) {
        setError('Could not save this secret. Check your local storage and try again.');
      }
      setSaving(false);
    }
  }

  async function reset() {
    if (!confirmReset) {
      setConfirmReset(true);
      return;
    }
    setSaving(true);
    try {
      await api.reset();
      setKeyLost(false);
      setReadFailed(false);
      setOriginal('');
      setError('');
    } catch {
      setKeyLost(false);
      if (!await checkKey()) {
        setError('Could not reset secret storage. Reopen Widget Settings to check access.');
      }
    }
    setConfirmReset(false);
    setSaving(false);
  }

  const placeholder = readFailed && !value ? 'Leave empty to keep the stored value' : undefined;

  return <div className={styles.overlay}>
    <form className={styles.editor} role="dialog" aria-modal="true" aria-label="Widget Settings"
      onSubmit={event => {event.preventDefault(); void save();}}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          if (!saving) {onCancel();}
        }
      }}>
      <h2>Widget Settings</h2>
      <label htmlFor="secret-name">Name</label>
      <input id="secret-name" type="text" autoFocus disabled={saving} value={title}
        onChange={event => setTitle(event.target.value)} />
      <label htmlFor="secret-value">Secret</label>
      <div className={styles.field}>
        <input id="secret-value" autoComplete="off" spellCheck={false} placeholder={placeholder}
          type={revealed ? 'text' : 'password'} disabled={saving || original === undefined}
          value={value} onChange={event => setValue(event.target.value)} />
        <Button type="button" size="S" iconSvg={eye} pressed={revealed} disabled={saving || !value}
          onClick={toggle} title={revealed ? 'Hide Secret' : 'Show Secret'} />
      </div>
      {error && <div role="alert">{error}</div>}
      <div className={styles.commands}>
        {keyLost && <Button type="button" caption={confirmReset ? 'Confirm Reset' : 'Reset Storage'}
          disabled={saving} onClick={() => void reset()} />}
        <Button type="submit" caption="Ok" primary disabled={saving || original === undefined} />
        <Button type="button" caption="Cancel" disabled={saving} onClick={onCancel} />
      </div>
    </form>
  </div>;
}
