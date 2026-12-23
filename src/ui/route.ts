import { useEffect, useState } from 'react';
import type { TeamId } from '../domain/types.ts';

/** Las secciones del menú, en orden. `short`: el nombre que entra en la barra de abajo del celular. */
export const TABS = [
  { id: 'inicio', label: 'Partidos', short: 'Partidos' },
  { id: 'zonas', label: 'Posiciones', short: 'Posiciones' },
  { id: 'fixture', label: 'Fixture', short: 'Fixture' },
  { id: 'simulador', label: 'Simulador', short: 'Simulador' },
  { id: 'anual', label: 'Tabla anual', short: 'Anual' },
  { id: 'promedios', label: 'Promedios', short: 'Promedios' },
  { id: 'goleadores', label: 'Goleadores', short: 'Goleadores' },
  { id: 'copas', label: 'Copas', short: 'Copas' },
] as const;
export type TabId = (typeof TABS)[number]['id'];

/** Páginas a las que se llega tocando un equipo o un partido: no están en el menú. */
export type PageId = TabId | 'equipo' | 'partido';

export interface Route {
  page: PageId;
  sub?: string;
}

export const teamHref = (id: TeamId) => `#equipo/${encodeURIComponent(id)}`;
export const matchHref = (id: string) => `#partido/${encodeURIComponent(id)}`;

/** La dirección es `#seccion` o `#seccion/subopcion`, así cada vista se puede compartir con un link. */
function parseHash(): Route {
  const [page, sub] = window.location.hash.slice(1).split('/');
  const known = page === 'equipo' || page === 'partido' ? page : TABS.find((t) => t.id === page)?.id;
  return { page: known ?? 'inicio', sub: sub ? decodeURIComponent(sub) : undefined };
}

export const go = (page: PageId, sub?: string) => {
  window.location.hash = sub ? `${page}/${encodeURIComponent(sub)}` : page;
};

/**
 * La sección abierta. Al entrar a una página nueva se arranca desde arriba; al volver atrás, desde donde estaba
 * (cada entrada del historial lleva un número y se recuerda su posición).
 */
export function useHashRoute(): Route {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    history.scrollRestoration = 'manual';
    const positions = new Map<string, number>();
    const stamp = () => {
      const key = String(Date.now() + Math.random());
      history.replaceState({ key }, '');
      return key;
    };
    let key = stamp();
    const onScroll = () => positions.set(key, window.scrollY);
    const onHash = () => {
      const known = (history.state as { key?: string } | null)?.key;
      key = known ?? stamp();
      const y = known ? (positions.get(known) ?? 0) : 0;
      setRoute(parseHash());
      // Dos cuadros: primero React dibuja la página nueva, después se puede mover.
      requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo(0, y)));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('hashchange', onHash);
    };
  }, []);
  return route;
}
