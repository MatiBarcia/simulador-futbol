import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

/** Misma clave que el script de index.html, que aplica el modo antes de dibujar la página. */
const KEY = 'tema';

function storedTheme(): Theme | undefined {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : undefined;
  } catch {
    return undefined; // sin storage (modo privado)
  }
}

/** Switch de modo claro / oscuro. Hasta que se toca, sigue al dispositivo; después queda lo elegido. */
export function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme>(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (!storedTheme()) setTheme(system.matches ? 'dark' : 'light');
    };
    system.addEventListener('change', onChange);
    return () => system.removeEventListener('change', onChange);
  }, []);

  const toggle = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // sin storage: dura lo que dure la pestaña
    }
  };

  return (
    <button type="button" role="switch" aria-checked={theme === 'dark'} aria-label="Modo oscuro" title={theme === 'dark' ? 'Pasar a modo claro' : 'Pasar a modo oscuro'} className="theme-switch" onClick={toggle}>
      <span className="knob" />
      <svg className="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden>
        <circle cx="12" cy="12" r="4.2" />
        <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4" />
      </svg>
      <svg className="moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
        <path d="M20.5 14.2A8.8 8.8 0 0 1 9.8 3.5a8.8 8.8 0 1 0 10.7 10.7z" />
      </svg>
    </button>
  );
}
