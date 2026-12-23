import type { ReactElement } from 'react';

export type NavIconId = 'zonas' | 'anual' | 'promedios' | 'fixture' | 'copas' | 'simulador' | 'inicio' | 'goleadores' | 'mas';

// Íconos propios de trazo, todos en una grilla de 24 y del color del texto.
const ICONS: Record<NavIconId, ReactElement> = {
  // Partidos: una pelota.
  inicio: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 8 3.8 2.8-1.4 4.4H9.6l-1.4-4.4zM12 3v5M3.4 9.6l4.8 1.2M20.6 9.6l-4.8 1.2M6.6 19.2l3-4M17.4 19.2l-3-4" />
    </>
  ),
  // Goleadores: un botín.
  goleadores: <path d="M3 6v9h15.5a2.5 2.5 0 0 0 0-5L12 8.5 9.5 5 7 7zM5 15v3M10 15v3M15 15v3M11.5 11l1.2-2.2" />,
  mas: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.4" />,
  // Posiciones: un podio.
  zonas: <path d="M9 20V6h6v14M9 11H3v9h18v-6h-6" />,
  // Tabla anual: una tabla con sus filas.
  anual: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 9.5h18M3 14.7h18M9 9.5V20" />
    </>
  ),
  // Promedios: una división (puntos ÷ partidos).
  promedios: (
    <>
      <path d="M4 12h16" />
      <circle cx="12" cy="6" r="1.6" fill="currentColor" />
      <circle cx="12" cy="18" r="1.6" fill="currentColor" />
    </>
  ),
  // Fixture: un calendario.
  fixture: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4M8 14h2M14 14h2M8 17.5h2" />
    </>
  ),
  // Copas: un trofeo.
  copas: <path d="M7 4h10v6a5 5 0 0 1-10 0zM7 6H3.5a3.5 3.5 0 0 0 4 5M17 6h3.5a3.5 3.5 0 0 1-4 5M12 15v5M8 20h8" />,
  // Simulador: un dado.
  simulador: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01" strokeWidth="2.6" />
    </>
  ),
};

export function NavIcon({ id }: { id: NavIconId }) {
  return (
    <svg className="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[id]}
    </svg>
  );
}
