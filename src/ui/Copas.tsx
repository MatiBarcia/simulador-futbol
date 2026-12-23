import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { SeasonData, Team, TeamId } from '../domain/types.ts';
import { buildTitleGraph, TITLE_NAMES, TITLE_RULES, TREE_COLUMNS, type Odds, type TitleGraph, type TitleNode } from '../engine/titleGraph.ts';
import { dateFormat, shortDate } from './format.ts';
import { pct, pctFine } from './simulator/labels.ts';
import { TeamCell } from './TeamCell.tsx';
import { TrophyIcon } from './TrophyIcon.tsx';
import { usePrecomputed } from './usePrecomputed.ts';

interface Props {
  seasons: SeasonData[];
  cups: SeasonData[];
  current: number;
  /** Año de la Recopa: se elige desde el menú. */
  year: number;
  teams: Map<TeamId, Team>;
}

/** Árbol de títulos nacionales: la Recopa arriba y, hacia abajo, los títulos que definen quién la juega. */
export function Copas({ seasons, cups, current, year, teams }: Props) {
  const { precomputed } = usePrecomputed(seasons, cups);
  const graph = useMemo(
    () => buildTitleGraph({ seasons, cups, current, odds: precomputed?.teams, tournamentId: precomputed?.tournamentId }, year),
    [seasons, cups, current, precomputed, year],
  );

  return (
    <section className="card">
      <h3>Camino a la Recopa de Campeones {year}</h3>
      <p className="note">
        Cada título define quién juega el de arriba. Tocá un cuadro (o pasale el mouse por encima) para ver el detalle.
      </p>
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
  /** La tarjeta ampliada (una sola a la vez). */
  const [open, setOpen] = useState<string>();

  // Al tocar en otro lado, se cierra.
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!cards.current.get(open)?.contains(e.target as Node)) setOpen(undefined);
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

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
                open={open === id}
                onOpen={(value) => setOpen((now) => (value ? id : now === id ? undefined : now))}
                // Las filas de abajo se amplían hacia arriba, para no salirse del recuadro.
                up={i >= graph.levels.length / 2}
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

interface CardProps {
  node: TitleNode;
  teams: Map<TeamId, Team>;
  open: boolean;
  onOpen: (open: boolean) => void;
  /** Se amplía hacia arriba en vez de hacia abajo. */
  up: boolean;
  style: CSSProperties;
  ref: (el: HTMLElement | null) => void;
}

/** Cuadro chico con lo esencial; con el mouse encima (o al tocarlo) se amplía por arriba de los demás, sin mover el árbol. */
function TitleCard({ node, teams, open, onOpen, up, style, ref }: CardProps) {
  const title = `${TITLE_NAMES[node.kind]} ${node.year}`;
  const icon = <TrophyIcon kind={node.kind} muted={node.state.kind === 'future'} />;
  return (
    <article
      ref={ref}
      className={`title-card state-${node.state.kind} ${open ? 'is-open' : ''}`}
      style={style}
      onPointerEnter={(e) => e.pointerType === 'mouse' && onOpen(true)}
      onPointerLeave={(e) => e.pointerType === 'mouse' && onOpen(false)}
      onClick={(e) => onOpen((e.nativeEvent as PointerEvent).pointerType === 'mouse' || !open)}
      onKeyDown={(e) => (e.key === 'Escape' || e.key === 'Tab') && onOpen(false)}
    >
      <button type="button" className="title-compact" aria-expanded={open}>
        {icon}
        <span className="title-text">
          <strong>{title}</strong>
          <Summary node={node} teams={teams} />
        </span>
      </button>
      {open && (
        <div className={`title-expanded ${up ? 'opens-up' : ''}`}>
          <header>
            {icon}
            <div>
              <h4>{title}</h4>
              <p>{TITLE_RULES[node.kind]}</p>
            </div>
          </header>
          <Detail node={node} teams={teams} />
        </div>
      )}
    </article>
  );
}

const allEqual = (odds: Odds[]) => odds.length > 1 && odds.every((o) => Math.abs(o.probability - odds[0].probability) < 1e-9);
const isCertain = (odds: Odds[]) => odds.length > 0 && odds.every((o) => o.probability >= 1);

/** Una sola línea: el campeón, quiénes la juegan o el que más chances tiene. */
function Summary({ node, teams }: { node: TitleNode; teams: Map<TeamId, Team> }) {
  const s = node.state;
  const crests = (ids: TeamId[]) => (
    <span className="title-crests">
      {ids.map((id) => (
        <TeamCell key={id} team={teams.get(id)} />
      ))}
    </span>
  );
  if (s.kind === 'decided') return <TeamCell team={teams.get(s.champion)} />;
  if (s.kind === 'match') return crests(s.teams);
  if (s.kind === 'future') return <span className="title-muted">Se define más adelante</span>;
  if (s.kind === 'entrants' && isCertain(s.odds)) return crests(s.odds.map((o) => o.teamId));
  if (s.kind === 'entrants' && s.odds[0]?.probability >= 1) {
    const sure = s.odds.filter((o) => o.probability >= 1).map((o) => o.teamId);
    return (
      <span className="title-leader">
        {crests(sure)}
        <span className="title-muted">y {s.slots - sure.length} más</span>
      </span>
    );
  }
  if (s.odds.length === 0) return <span className="title-muted">Por definirse</span>;
  if (node.kind === 'copaArgentina') return <span className="title-muted">{s.odds.length} equipos en carrera</span>;
  if (allEqual(s.odds)) return <span className="title-muted">{s.odds.length} equipos, todos iguales</span>;
  return (
    <span className="title-leader">
      <TeamCell team={teams.get(s.odds[0].teamId)} />
      <span className="title-muted">{pct(s.odds[0].probability)}</span>
    </span>
  );
}

const SHOWN_MATCHES = 3;

function Detail({ node, teams }: { node: TitleNode; teams: Map<TeamId, Team> }) {
  const s = node.state;
  const name = (id: TeamId) => teams.get(id)?.shortName ?? id;
  switch (s.kind) {
    case 'decided':
      return (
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
      );
    case 'match':
      return (
        <div className="title-result">
          <span className="title-label">Se juega el {dateFormat.format(new Date(s.date))}</span>
          {s.teams.map((t) => (
            <TeamCell key={t} team={teams.get(t)} />
          ))}
        </div>
      );
    case 'open': {
      const matches = [...(s.matches ?? [])].sort((a, b) => a.date.localeCompare(b.date));
      const even = allEqual(s.odds);
      return (
        <div className="title-result">
          <span className="title-label">Chance de salir campeón</span>
          {even ? <span>{pctFine(s.odds[0].probability)} cada uno de los {s.odds.length} equipos</span> : <OddsList odds={s.odds} teams={teams} fine={node.kind === 'copaArgentina'} />}
          {matches.length > 0 && (
            <>
              <span className="title-label">Próximos partidos</span>
              {matches.slice(0, SHOWN_MATCHES).map((m) => (
                <small key={`${m.homeId}-${m.awayId}`}>
                  {name(m.homeId)} vs {name(m.awayId)} · {shortDate.format(new Date(m.date))}
                </small>
              ))}
              {matches.length > SHOWN_MATCHES && <small>y {matches.length - SHOWN_MATCHES} más</small>}
            </>
          )}
        </div>
      );
    }
    case 'entrants': {
      if (s.lastFromCopaArgentina) {
        const sure = s.odds.filter((o) => o.probability >= 1);
        const rest = s.odds.filter((o) => o.probability < 1);
        const names = sure.map((o) => name(o.teamId)).join(' o ');
        return (
          <div className="title-result">
            <span className="title-label">Ya tienen lugar</span>
            <OddsList odds={sure} teams={teams} />
            <small>Juegan entre ellos las dos supercopas.</small>
            <span className="title-label">El tercero</span>
            <small>
              El campeón de la Copa Argentina {node.year - 1}. Si la gana {names}, entra el subcampeón.
            </small>
            {/* Con muchos equipos en carrera están casi todos iguales: la lista no diría nada. */}
            {rest.length <= 8 && <OddsList odds={rest} teams={teams} />}
          </div>
        );
      }
      return (
        <div className="title-result">
          <span className="title-label">{isCertain(s.odds) ? 'La juegan' : 'Chance de jugarla'}</span>
          {isCertain(s.odds) ? s.odds.map((o) => <TeamCell key={o.teamId} team={teams.get(o.teamId)} />) : <OddsList odds={s.odds} teams={teams} />}
        </div>
      );
    }
    case 'future':
      return <p className="title-future">Se define más adelante</p>;
  }
}

const SHOWN = 4;

function OddsList({ odds, teams, fine }: { odds: Odds[]; teams: Map<TeamId, Team>; fine?: boolean }) {
  if (odds.length === 0) return <p className="title-future">Todavía no hay probabilidades calculadas</p>;
  const rest = odds.length - SHOWN;
  return (
    <>
      {odds.slice(0, SHOWN).map((o) => (
        <div key={o.teamId} className="odds-row">
          <TeamCell team={teams.get(o.teamId)} />
          <strong>{o.probability >= 1 ? 'Seguro' : (fine ? pctFine : pct)(o.probability)}</strong>
        </div>
      ))}
      {rest > 0 && <small>y {rest} más</small>}
    </>
  );
}
