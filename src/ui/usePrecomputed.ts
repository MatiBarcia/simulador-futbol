import { useEffect, useMemo, useState } from 'react';
import type { SeasonData } from '../domain/types.ts';
import { PRECOMPUTED_VERSION, simulationInputHash, type PrecomputedSimulation } from '../engine/precomputed.ts';

/**
 * La simulación calculada en la nube (data/lpf/simulation.json). `upToDate` es false si se calculó con datos
 * distintos a los que tiene la página (pasa unos minutos, hasta que el workflow publica la nueva).
 */
export function usePrecomputed(seasons: SeasonData[], cups: SeasonData[]): { precomputed?: PrecomputedSimulation; upToDate: boolean; checked: boolean } {
  const [loaded, setLoaded] = useState<{ data?: PrecomputedSimulation; checked: boolean }>({ checked: false });
  useEffect(() => {
    let cancelled = false;
    // Con la versión en la URL, una copia vieja guardada en el navegador (de otro formato) no tapa a la nueva.
    fetch(`${import.meta.env.BASE_URL}data/lpf/simulation.json?v=${PRECOMPUTED_VERSION}`)
      .then((res) => (res.ok ? (res.json() as Promise<PrecomputedSimulation>) : undefined))
      .catch(() => undefined)
      .then((data) => {
        if (!cancelled) setLoaded({ data: data?.version === PRECOMPUTED_VERSION ? data : undefined, checked: true });
      });
    return () => {
      cancelled = true;
    };
  }, []);
  const hash = useMemo(() => simulationInputHash(seasons, cups), [seasons, cups]);
  return { precomputed: loaded.data, upToDate: loaded.data?.basedOn === hash, checked: loaded.checked };
}
