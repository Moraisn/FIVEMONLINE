// Messages Lua → interface au format Vision : { action, data } (fw-ui exporte SendAction).
import { useEffect, useRef } from 'react';

export const useNuiEvent = <T = unknown>(action: string, handler: (data: T) => void) => {
  const saved = useRef(handler);
  useEffect(() => { saved.current = handler; }, [handler]);
  useEffect(() => {
    const listener = (event: MessageEvent<{ action?: string; data: T }>) => {
      if (event.data && event.data.action === action) saved.current(event.data.data);
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [action]);
};

/** Aperçu navigateur : simule des messages Lua. */
export const debugData = <P>(events: { action: string; data: P }[], timer = 1000) => {
  setTimeout(() => events.forEach((e) => window.postMessage(e, '*')), timer);
};
