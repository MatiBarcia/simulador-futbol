import { useEffect, useState } from 'react';

export type Remote<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T };

/**
 * Algo que se pide a la fuente recién cuando se abre la página que lo muestra. `key` identifica el pedido; con `everyMs` se
 * repite mientras la pestaña esté a la vista (partidos en juego). Un error después de haber cargado no borra lo que ya se ve.
 */
export function useRemote<T>(key: string, load: () => Promise<T>, everyMs?: number): Remote<T> {
  const [state, setState] = useState<{ key: string; value: Remote<T> }>({ key, value: { status: 'loading' } });
  useEffect(() => {
    let cancelled = false;
    const run = () =>
      load().then(
        (data) => !cancelled && setState({ key, value: { status: 'ready', data } }),
        () => !cancelled && setState((prev) => (prev.key === key && prev.value.status === 'ready' ? prev : { key, value: { status: 'error' } })),
      );
    void run();
    const timer = everyMs === undefined ? undefined : setInterval(() => !document.hidden && void run(), everyMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
    // `load` se crea en cada dibujo: lo que identifica el pedido es `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, everyMs]);
  return state.key === key ? state.value : { status: 'loading' };
}
