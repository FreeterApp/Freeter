import { useCallback, useEffect, useState } from 'react';
import { WidgetApi } from '@/widgets/appModules';
import { secretClipboardClearSeconds } from '@common/ipc/channels';
import { copyFullTextSvg } from '../note/icons';
import { useSecrets } from './context';
import { useReveal } from './useReveal';
import eye from './eye.svg';
import styles from './secret.module.scss';

interface Props {
  id: string;
  update: WidgetApi['updateActionBar'];
}

function RevealedValue({id, onError}: {id: string; onError(): void}) {
  const api = useSecrets();
  const [value, setValue] = useState('');
  useEffect(() => {
    let active = true;
    api.read(id).then(result => {
      if (!active) {return;}
      // The record can vanish after the widget checked for it; showing the mask would hide that.
      if (result === undefined) {
        onError();
      } else {
        setValue(result);
      }
    }).catch(() => {
      if (active) {
        onError();
      }
    });
    return () => {active = false;};
  }, [api, id, onError]);
  return <>{value || '••••••••'}</>;
}

function SecretValue({id, update}: Props) {
  const api = useSecrets();
  const [present, setPresent] = useState<boolean>();
  const [message, setMessage] = useState('');
  const {revealed, toggle, hide} = useReveal();

  useEffect(() => {
    let active = true;
    api.has(id).then(found => {
      if (active) {setPresent(found);}
    }).catch(() => {
      if (active) {setMessage('Secret storage unavailable');}
    });
    return () => {active = false;};
  }, [api, id]);

  const onError = useCallback(() => {
    hide();
    setMessage('Cannot unlock secret');
  }, [hide]);

  useEffect(() => {
    if (!message || present === undefined) {return undefined;}
    const timeout = window.setTimeout(() => setMessage(''), 2000);
    return () => window.clearTimeout(timeout);
  }, [message, present]);

  useEffect(() => {
    update(!present ? [] : [{
      id: 'COPY-SECRET', title: 'Copy Secret', icon: copyFullTextSvg,
      doAction: async () => {
        hide();
        try {
          await api.copy(id);
          setMessage(`Copied. Clears in ${secretClipboardClearSeconds} s`);
        } catch {
          setMessage('Cannot copy secret');
        }
      }
    }, {
      id: 'SHOW-SECRET', title: revealed ? 'Hide Secret' : 'Show Secret', icon: eye, pressed: revealed,
      doAction: async () => {
        setMessage('');
        toggle();
      }
    }]);
  }, [api, id, update, present, revealed, hide, toggle]);

  const masked = present === undefined ? '' : present === false ? 'Set a secret in Widget Settings.' : '••••••••';
  return <div className={styles.value}>
    <span role="status">{message}</span>
    {!message && (revealed ? <RevealedValue id={id} onError={onError}/> : masked)}
  </div>;
}

export function SecretWidget({activeView, ...props}: Props & {activeView: string}) {
  return <SecretValue key={props.id + activeView} {...props} />;
}
