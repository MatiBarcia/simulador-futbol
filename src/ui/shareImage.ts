// Dibuja una tabla como imagen para compartirla (WhatsApp, redes). Todo en el navegador, sin servidor.
import type { Team, TeamId } from '../domain/types.ts';
import { bigLogo } from './format.ts';

export interface ImageTable {
  title: string;
  subtitle: string;
  columns: string[];
  rows: { teamId: TeamId; values: string[]; tone?: 'good' | 'bad' | 'leader' }[];
}

const WIDTH = 1080;
const PAD = 48;
const HEAD = 190;
const TH = 50;
const ROW = 52;
const FOOT = 80;
const COL = 120;
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const TONES = { good: '#16a34a', bad: '#dc2626', leader: '#d4a017' };

const loadImage = (src: string) =>
  new Promise<HTMLImageElement | undefined>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // sin esto el navegador no deja exportar el dibujo
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = src;
    setTimeout(() => resolve(undefined), 4000); // sin señal: sale sin ese escudo
  });

export async function drawTable(table: ImageTable, teams: Map<TeamId, Team>): Promise<Blob> {
  const logos = await Promise.all(
    table.rows.map((r) => {
      const url = teams.get(r.teamId)?.logoUrl;
      return url ? loadImage(bigLogo(url)) : undefined;
    }),
  );
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEAD + TH + table.rows.length * ROW + FOOT;
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, canvas.width, canvas.height);
  const green = c.createLinearGradient(0, 0, WIDTH, HEAD);
  green.addColorStop(0, '#052e16');
  green.addColorStop(1, '#166534');
  c.fillStyle = green;
  c.fillRect(0, 0, WIDTH, HEAD);

  const text = (s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', max?: number) => {
    c.font = `${font} ${FONT}`;
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.fillText(s, x, y, max);
  };
  text(table.title, PAD, 76, '700 56px', '#ffffff', 'left', WIDTH - PAD * 2);
  text(table.subtitle, PAD, 138, '400 32px', '#bbf7d0', 'left', WIDTH - PAD * 2);

  const colX = (i: number) => WIDTH - PAD - COL / 2 - (table.columns.length - 1 - i) * COL;
  table.columns.forEach((h, i) => text(h, colX(i), HEAD + TH / 2, '600 26px', '#66706a', 'center'));
  table.rows.forEach((r, i) => {
    const y = HEAD + TH + i * ROW;
    if (i % 2 === 0) {
      c.fillStyle = '#f3f7f4';
      c.fillRect(0, y, WIDTH, ROW);
    }
    if (r.tone) {
      c.fillStyle = TONES[r.tone];
      c.fillRect(0, y, 10, ROW);
    }
    const mid = y + ROW / 2;
    text(String(i + 1), PAD + 22, mid, '400 28px', '#66706a', 'center');
    const logo = logos[i];
    if (logo) c.drawImage(logo, PAD + 62, y + 6, ROW - 12, ROW - 12);
    text(teams.get(r.teamId)?.shortName ?? r.teamId, PAD + 118, mid, '600 31px', '#1a1f1b', 'left', colX(0) - COL / 2 - PAD - 130);
    r.values.forEach((v, j) => text(v, colX(j), mid, j === 0 ? '700 32px' : '400 29px', '#1a1f1b', 'center'));
  });
  text(`${location.host}${import.meta.env.BASE_URL}`.replace(/\/$/, ''), WIDTH / 2, canvas.height - FOOT / 2, '500 28px', '#66706a', 'center');

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo crear la imagen'))), 'image/png'));
}

/** En el celular abre el menú de compartir; si el navegador no puede, la descarga. */
export async function shareOrDownload(blob: Blob, name: string): Promise<void> {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // cerró el menú
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
