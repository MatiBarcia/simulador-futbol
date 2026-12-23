import { useEffect, useState } from 'react';
import { NavIcon } from './NavIcon.tsx';
import { TABS, type PageId } from './route.ts';

/** Las que están siempre a mano; el resto se abre con "Más". */
const MAIN = 4;

/** Barra fija abajo, al alcance del pulgar. Solo se ve en el celular. */
export function MobileNav({ page }: { page: PageId }) {
  const [more, setMore] = useState(false);
  const rest = TABS.slice(MAIN);
  const current = rest.find((t) => t.id === page);
  useEffect(() => {
    if (!more) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMore(false);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [more]);
  return (
    <>
      {more && <div className="more-backdrop" onClick={() => setMore(false)} />}
      <nav className="bottom-nav" aria-label="Secciones">
        {more && (
          <div className="more-sheet" id="mas-secciones">
            {rest.map((t) => (
              <a key={t.id} href={`#${t.id}`} className={t.id === page ? 'is-active' : undefined} aria-current={t.id === page ? 'page' : undefined} onClick={() => setMore(false)}>
                <NavIcon id={t.id} />
                {t.label}
              </a>
            ))}
          </div>
        )}
        {TABS.slice(0, MAIN).map((t) => (
          <a key={t.id} href={`#${t.id}`} className={t.id === page ? 'is-active' : undefined} aria-current={t.id === page ? 'page' : undefined} onClick={() => setMore(false)}>
            <NavIcon id={t.id} />
            {t.short}
          </a>
        ))}
        <button type="button" className={current || more ? 'is-active' : undefined} aria-expanded={more} aria-controls="mas-secciones" onClick={() => setMore((v) => !v)}>
          <NavIcon id={current?.id ?? 'mas'} />
          {current?.short ?? 'Más'}
        </button>
      </nav>
    </>
  );
}
