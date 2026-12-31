import { useEffect } from 'react';

interface ShortcutOptions {
  key: string;
  ctrlOrMeta?: boolean;
  enabled?: boolean;
}

export function useKeyboardShortcut(
  { key, ctrlOrMeta = true, enabled = true }: ShortcutOptions,
  handler: () => void,
) {
  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const modifierMatched = ctrlOrMeta ? event.metaKey || event.ctrlKey : true;
      if (modifierMatched && event.key.toLowerCase() === key.toLowerCase()) {
        event.preventDefault();
        handler();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [key, ctrlOrMeta, enabled, handler]);
}
