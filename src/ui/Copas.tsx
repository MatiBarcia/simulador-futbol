import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { SeasonData, Team, TeamId } from '../domain/types.ts';
import { buildTitleGraph, TITLE_NAMES, TITLE_RULES, TREE_COLUMNS, type Odds, type TitleGraph, type TitleNode } from '../engine/titleGraph.ts';
import { dateFormat, shortDate } from './format.ts';
import { pct } from './simulator/labels.ts';
import { TeamCell } from './TeamCell.tsx';
import { TrophyIcon } from './TrophyIcon.tsx';
import { usePrecomputed } from './usePrecomputed.ts';

interface Props {
  seasons: SeasonData[];
  cups: SeasonData[];
  current: number;
  teams: Map<TeamId, Team>;
}

/** Árbol de títulos nacionales: la Recopa arriba y, hacia abajo, los títulos que definen quién la juega. */
export function Copas({ seasons, cups, current, teams }: Props) {
  const { precomputed } = usePrecomputed(seasons, cups);
  const years = [current + 1, current + 2];
  const [year, setYear] = useState(current + 1);
  const graph = useMemo(
    () => buildTitleGraph({ seasons, cups, current, odds: precomputed?.teams, tournamentId: precomputed?.tournamentId }, year),
    [seasons, cups, current, precomputed, year],
  );

  return (
    <section className="card">
      <h3>Camino a la Recopa de Campeones</h3>
      <p className="note">
        Cada título define quién juega el de arriba. Los que todavía no se definieron muestran la chance de cada equipo, según las simulaciones del
        Simulador.
      </p>
      <div className="toolbar">
        <div className="segmented" role="tablist">
          {years.map((y) => (
            <button key={y} role="tab" aria-selected={y === year} onClick={() => setYear(y)}>
              Recopa {y}
            </button>
          ))}
        </div>
      </div>
      <TitleTree graph={graph} teams={teams} />
    </section>
  );
}

interface Line {
  key: string;
  d: string;
  done: boolean;
}

type Box = { left: number; right: number; top: number; bottom: number; center: number };

/** Margen para que una línea no salga pegada al borde redondeado de una tarjeta. */
const EDGE_MARGIN = 18;
/** A qué altura sobre la tarjeta de abajo dobla la línea (la mitad del espacio entre filas). */
const BEND_ABOVE = 18;
const RADIUS = 8;

/**
 * Línea de un título (arriba) al que lo define (abajo). Si las tarjetas se superponen en horizontal, una recta vertical;
 * si no, baja, dobla una sola vez justo arriba de la tarjeta de abajo y entra vertical (como en un organigrama).
 */
function connector(parent: Box, child: Box, entryOffset: number): string {
  const lo = Math.max(parent.left, child.left) + EDGE_MARGIN;
  const hi = Math.min(parent.right, child.right) - EDGE_MARGIN;
  if (lo <= hi) {
    const x = Math.min(Math.max(child.center, lo), hi);
    return `M${x},${parent.bottom} V${child.top}`;
  }
  const toRight = child.center > parent.center;
  const x1 = toRight ? parent.right - EDGE_MARGIN : parent.left + EDGE_MARGIN;
  const x2 = child.center + entryOffset;
  const y = child.top - BEND_ABOVE;
  const r = Math.min(RADIUS, Math.abs(x2 - x1) / 2, BEND_ABOVE);
  const dir = toRight ? 1 : -1;
  return `M${x1},${parent.bottom} V${y - r} Q${x1},${y} ${x1 + dir * r},${y} H${x2 - dir * r} Q${x2},${y} ${x2},${y + r} V${child.top}`;
}

function TitleTree({ graph, teams }: { graph: TitleGraph; teams: Map<TeamId, Team> }) {
  const container = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  const [lines, setLines] = useState<Line[]>([]);

  // Las líneas se dibujan midiendo dónde quedó cada tarjeta (y se vuelven a medir si cambia el tamaño).
  useLayoutEffect(() => {
    const root = container.current;
    if (!root) return;
    const measure = () => {
      const base = root.getBoundingClientRect();
      const boxes = new Map<string, Box>();
      for (const [id, el] of cards.current) {
        const r = el.getBoundingClientRect();
        const left = r.left - base.left;
        boxes.set(id, { left, right: left + r.width, top: r.top - base.top, bottom: r.bottom - base.top, center: left + r.width / 2 });
      }
      // Cuántos títulos de arriba usan a cada uno: si son varios, cada línea entra un poco corrida hacia su lado.
      const users = new Map<string, number>();
      for (const node of Object.values(graph.nodes)) for (const input of node.inputs) users.set(input, (users.get(input) ?? 0) + 1);

      const next: Line[] = [];
      for (const node of Object.values(graph.nodes)) {
        const parent = boxes.get(node.id);
        if (!parent) continue;
        for (const inputId of node.inputs) {
          const child = boxes.get(inputId);
          if (!child) continue;
          const shared = (users.get(inputId) ?? 1) > 1;
          const offset = shared ? Math.sign(parent.center - child.center) * 10 : 0;
          next.push({ key: `${node.id}-${inputId}`, d: connector(parent, child, offset), done: graph.nodes[inputId].state.kind === 'decided' });
        }
      }
      setLines(next);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    for (const el of cards.current.values()) observer.observe(el);
    return () => observer.disconnect();
  }, [graph]);

  return (
    <div className="tree-scroll">
      <div className="title-tree" ref={container}>
        <svg className="tree-lines" aria-hidden>
          {lines.map((l) => (
            <path key={l.key} d={l.d} className={l.done ? 'done' : undefined} />
          ))}
        </svg>
        {graph.levels.map((level, i) => (
          <div key={i} className="tree-level" style={{ gridTemplateColumns: `repeat(${TREE_COLUMNS}, minmax(0, 1fr))` }}>
            {level.map(({ id, col }) => (
              <TitleCard
                key={id}
                node={graph.nodes[id]}
                teams={teams}
                style={{ gridColumn: `${col} / span 2` }}
                ref={(el) => {
                  if (el) cards.current.set(id, el);
                  else cards.current.delete(id);
                }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function TitleCard({ node, teams, style, ref }: {
  node: TitleNode;
  teams: Map<TeamId, Team>;
  style: CSSProperties;
  ref: (el: HTMLElement | null) => void;
}) {
  const s = node.state;
  const name = (id: TeamId) => teams.get(id)?.shortName ?? id;
  return (
    <article ref={ref} className={`title-card state-${s.kind}`} style={style}>
      <header>
        <TrophyIcon kind={node.kind} muted={s.kind === 'future'} />
        <div>
          <h4>
            {TITLE_NAMES[node.kind]} {node.year}
          </h4>
          <p>{TITLE_RULES[node.kind]}</p>
        </div>
      </header>

      {s.kind === 'decided' && (
        <div className="title-result">
          <span className="title-label">Campeón</span>
          <TeamCell team={teams.get(s.champion)} />
          {s.runnerUp && (
            <small>
              a {name(s.runnerUp)}
              {s.score && ` · ${s.score}`}
            </small>
          )}
        </div>
      )}

      {s.kind === 'match' && (
        <div className="title-result">
          <span className="title-label">Se juega el {dateFormat.format(new Date(s.date))}</span>
          {s.teams.map((t, i) => (
            <div key={t} className="odds-row">
              <TeamCell team={teams.get(t)} />
              {s.odds && <strong>{pct(s.odds[i])}</strong>}
            </div>
          ))}
        </div>
      )}

      {s.kind === 'open' && (
        <div className="title-result">
          <span className="title-label">Chance de salir campeón</span>
          <OddsList odds={s.odds} teams={teams} />
          {s.matches && s.matches.length > 0 && (
            <small>
              Faltan: {s.matches.map((m) => `${name(m.homeId)} vs ${name(m.awayId)} (${shortDate.format(new Date(m.date))})`).join(' · ')}
            </small>
          )}
        </div>
      )}

      {s.kind === 'entrants' && (
        <div className="title-result">
          <span className="title-label">Chance de jugarla</span>
          <OddsList odds={s.odds} teams={teams} />
        </div>
      )}

      {s.kind === 'future' && <p className="title-future">Se define más adelante</p>}
    </article>
  );
}

const SHOWN = 4;

function OddsList({ odds, teams }: { odds: Odds[]; teams: Map<TeamId, Team> }) {
  if (odds.length === 0) return <p className="title-future">Todavía no hay probabilidades calculadas</p>;
  const rest = odds.length - SHOWN;
  return (
    <>
      {odds.slice(0, SHOWN).map((o) => (
        <div key={o.teamId} className="odds-row">
          <TeamCell team={teams.get(o.teamId)} />
          <strong>{o.probability >= 1 ? 'Seguro' : pct(o.probability)}</strong>
        </div>
      ))}
      {rest > 0 && <small>y {rest} más</small>}
    </>
  );
}
