import { useEffect, useState } from 'react';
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

export function SecretSettings({id, name, onSave, onCancel}: Props) {
  const api = useSecrets();
  const [title, setTitle] = useState(name);
  const [original, setOriginal] = useState<string>();
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const {revealed, toggle, hide} = useReveal();
  useEffect(() => {
    let active = true;
    api.read(id).then(result => {
      if (active) {
        setOriginal(result ?? '');
        setValue(result ?? '');
      }
    }).catch(() => {
      if (active) {setError('Cannot unlock this secret. Check your local key and reopen settings.');}
    });
    return () => {active = false;};
  }, [api, id]);

  async function save() {
    if (original === undefined || !value || saving) {return;}
    hide();
    setSaving(true);
    try {
      if (value !== original) {await api.save(id, value);}
      onSave(title);
    } catch {
      setError('Could not save this secret. Check your local storage and try again.');
      setSaving(false);
    }
  }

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
        <input id="secret-value" autoComplete="off" spellCheck={false} required
          type={revealed ? 'text' : 'password'} disabled={saving || original === undefined}
          value={value} onChange={event => setValue(event.target.value)} />
        <Button type="button" size="S" iconSvg={eye} pressed={revealed} disabled={saving || !value}
          onClick={toggle} title={revealed ? 'Hide Secret' : 'Show Secret'} />
      </div>
      {error && <div role="alert">{error}</div>}
      <div className={styles.commands}>
        <Button type="submit" caption="Ok" primary disabled={saving || !value} />
        <Button type="button" caption="Cancel" disabled={saving} onClick={onCancel} />
      </div>
    </form>
  </div>;
}
