/**
 * BPM - Escrime - Horaire annoncé d'une épreuve (#2702, docs/adr/0079 §3, §9) : extrait de la
 * dernière version publiée, sans auteur ni nom, et lectures servies au réseau et aux feuilles
 * imprimées (bloc d'une poule, d'un tour, bloc en cours ou suivant d'une piste). Règle pure
 * (docs/adr/0002) : l'heure est injectée.
 * Licensed under GPL-3.0
 */
import type { AnnouncedSchedule, PublishedDayPlan } from '../../types/eventDay';

type AnnouncedBlock = AnnouncedSchedule['blocks'][number];

/** Horaire annoncé de l'épreuve ; null sans version publiée */
export function announcedScheduleOf(
  plan: PublishedDayPlan | null,
  competitionId: string
): AnnouncedSchedule | null {
  if (!plan) return null;
  const blocks = plan.blocks
    .filter(b => b.competitionId === competitionId)
    .map(({ id, kind, index, strips, start, end }) => ({
      id,
      kind,
      index,
      strips: [...strips],
      start,
      end,
    }))
    .sort((a, b) => a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
  const ev = plan.events.find(e => e.competitionId === competitionId);
  return {
    competitionId,
    version: plan.version,
    publishedAt: plan.publishedAt,
    blocks,
    event: ev
      ? {
          start: ev.start,
          poolsEnd: ev.poolsEnd,
          tableauStart: ev.tableauStart,
          finalAt: ev.finalAt,
          end: ev.end,
        }
      : null,
  };
}

/**
 * Bloc annoncé d'une poule : le planificateur numérote les poules par rang de numéro
 * (`<épreuve>:pool:<rang>`, comme blockMatchIdsOf) ; `poolNumbers` : numéros des poules du tour.
 */
export function announcedPoolBlock(
  schedule: AnnouncedSchedule | null,
  poolNumber: number,
  poolNumbers: ReadonlyArray<number>
): AnnouncedBlock | null {
  if (!schedule) return null;
  const rank = [...poolNumbers].sort((a, b) => a - b).indexOf(poolNumber) + 1;
  if (rank < 1) return null;
  return schedule.blocks.find(b => b.kind === 'pool' && b.index === rank) ?? null;
}

/**
 * Début annoncé de chaque poule du tour (identifiant de la poule → ISO) : celui du bloc que le
 * plan publié lui donne (§9), pour la feuille imprimée et son empreinte (docs/adr/0064). Une
 * poule sans bloc annoncé n'a pas d'entrée ; sans version publiée, objet vide.
 */
export function announcedPoolStarts(
  schedule: AnnouncedSchedule | null,
  pools: ReadonlyArray<{ id: string; number: number }>
): Record<string, string> {
  const numbers = pools.map(p => p.number);
  const out: Record<string, string> = {};
  for (const p of pools) {
    const block = announcedPoolBlock(schedule, p.number, numbers);
    if (block) out[p.id] = block.start;
  }
  return out;
}

/** Bloc annoncé d'un tour du tableau (taille ; la petite finale, tour 3, va avec la finale) */
export function announcedRoundBlock(
  schedule: AnnouncedSchedule | null,
  round: number
): AnnouncedBlock | null {
  if (!schedule) return null;
  const size = round === 3 ? 2 : round;
  return schedule.blocks.find(b => b.kind === 'tableau' && b.index === size) ?? null;
}

/** Bloc en cours ou suivant d'une piste à l'instant `now` (ms) ; null s'il n'y en a plus */
export function announcedStripBlock(
  schedule: AnnouncedSchedule | null,
  strip: number,
  now: number
): AnnouncedBlock | null {
  if (!schedule) return null;
  return schedule.blocks.find(b => b.strips.includes(strip) && Date.parse(b.end) > now) ?? null;
}
