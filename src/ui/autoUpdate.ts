/**
 * Que nunca quede abierta una versión vieja de la página: GitHub Pages deja que el navegador guarde index.html hasta
 * 10 minutos, así que al abrir la página, al volver a la pestaña y cada 5 minutos se pregunta al servidor qué versión
 * está publicada. Si cambió (otro script principal), se recarga.
 */
const CHECK_MS = 5 * 60_000;

const scriptOf = (html: string) => /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html)?.[1];

export function startAutoUpdate() {
  const current = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src');
  if (!current) return;
  let reloading = false;
  const check = async () => {
    if (reloading || document.hidden) return;
    try {
      const res = await fetch(import.meta.env.BASE_URL, { cache: 'no-cache' });
      if (!res.ok) return;
      const published = scriptOf(await res.text());
      if (published && published !== current) {
        reloading = true;
        location.reload();
      }
    } catch {
      // sin conexión: se vuelve a probar en la próxima
    }
  };
  void check();
  setInterval(check, CHECK_MS);
  document.addEventListener('visibilitychange', () => void check());
}
