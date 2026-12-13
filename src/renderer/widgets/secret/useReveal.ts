import { useCallback, useEffect, useState } from 'react';

export function useReveal() {
  const [revealed, setRevealed] = useState(false);
  const hide = useCallback(() => setRevealed(false), []);
  useEffect(() => {
    if (!revealed) {return undefined;}
    const timeout = window.setTimeout(hide, 10000);
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.clearTimeout(timeout);
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', hide);
    };
  }, [revealed, hide]);
  const toggle = useCallback(() => setRevealed(value => !value), []);
  return {revealed, toggle, hide};
}
