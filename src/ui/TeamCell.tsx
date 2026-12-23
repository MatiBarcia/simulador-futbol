import type { Team } from '../domain/types.ts';
import { smallLogo } from './format.ts';
import { teamHref } from './route.ts';

/** Escudo y nombre. Con `link`, al tocarlo se abre la página del equipo (no usar adentro de un botón o de otro link). */
export function TeamCell({ team, tag, link }: { team: Team | undefined; tag?: string; link?: boolean }) {
  if (!team) return <span className="team">?</span>;
  const content = (
    <>
      {team.logoUrl ? <img src={smallLogo(team.logoUrl)} alt="" width={20} height={20} loading="lazy" /> : <span className="logo-placeholder" />}
      <span className="team-name" title={team.name}>
        {team.shortName}
      </span>
      {tag && <span className="tag">{tag}</span>}
    </>
  );
  return link ? (
    <a className="team team-link" href={teamHref(team.id)}>
      {content}
    </a>
  ) : (
    <span className="team">{content}</span>
  );
}
