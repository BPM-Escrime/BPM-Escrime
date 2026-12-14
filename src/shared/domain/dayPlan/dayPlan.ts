/**
 * BPM - Escrime - Plan publié de la journée (#2702, docs/adr/0079) : règles pures.
 * Version suivante (blocs commencés gardés), convocations déplacées, retard (estimée − annoncée),
 * bandeau « Publier », contrôle d'un déplacement. Heure injectée, ni horloge ni base.
 * Licensed under GPL-3.0
 */
import type { DayPlanEvent, DayPlanMove, PublishedDayPlanBlock } from '../../types/eventDay';

const MIN = 60_000;

/** Seuil de l'orange et du bandeau « Publier » (réglage du poste `dayLateMinutes`, ADR-0079 §7) */
export const DEFAULT_LATE_MINUTES = 15;
export const MIN_LATE_MINUTES = 1;
export const MAX_LATE_MINUTES = 120;

/** Seuil valide du réglage du poste (minutes), défaut sinon */
export function lateThresholdMinutes(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= MIN_LATE_MINUTES && n <= MAX_LATE_MINUTES
    ? n
    : DEFAULT_LATE_MINUTES;
}

/** Bloc du brouillon (planificateur recalé), instants en ms */
export interface DraftBlock {
  id: string;
  eventId: string;
  kind: 'pool' | 'tableau';
  index: number;
  strips: ReadonlyArray<number>;
  start: number;
  end: number;
  /** Commencé (figé) */
  fixed: boolean;
}

const iso = (t: number): string => new Date(t).toISOString();
const ms = (v: string): number => Date.parse(v);
const sameStrips = (a: ReadonlyArray<number>, b: ReadonlyArray<number>): boolean =>
  a.length === b.length &&
  [...a].sort((x, y) => x - y).every((n, i) => n === [...b].sort((x, y) => x - y)[i]);

/**
 * Début réel d'un bloc commencé (ADR-0079 §5) : premier score saisi de ses matchs (instant de la
 * saisie, lu dans le journal). Bloc sans score saisi connu : absent.
 */
export function startedAtOf(
  blockMatchIds: ReadonlyMap<string, ReadonlyArray<string>>,
  scoreAt: ReadonlyMap<string, number>
): Map<string, number> {
  const out = new Map<string, number>();
  for (const [blockId, ids] of blockMatchIds) {
    const times = ids.map(id => scoreAt.get(id)).filter((t): t is number => t !== undefined);
    if (times.length > 0) out.set(blockId, Math.min(...times));
  }
  return out;
}

/**
 * Blocs de la version suivante (ADR-0079 §5) : le brouillon, sauf un bloc commencé qui garde
 * l'heure annoncée de la version précédente (jamais publié : son début réel, `startedAt`). Un
 * bloc de la version précédente absent du brouillon et déjà commencé (terminé depuis) est gardé
 * tel quel.
 */
export function nextPublishedBlocks(
  draft: ReadonlyArray<DraftBlock>,
  previous: ReadonlyArray<PublishedDayPlanBlock> | null,
  now: number,
  startedAt: ReadonlyMap<string, number> = new Map()
): PublishedDayPlanBlock[] {
  const prev = new Map((previous ?? []).map(b => [b.id, b]));
  const out: PublishedDayPlanBlock[] = draft.map(b => {
    const before = prev.get(b.id);
    // Bloc commencé : heure annoncée gardée ; pistes réelles (feuille = convocation, §5), sauf
    // tour commencé sans piste connue
    if (b.fixed && before)
      return { ...before, strips: b.strips.length > 0 ? [...b.strips] : [...before.strips] };
    const real = b.fixed ? startedAt.get(b.id) : undefined;
    return {
      id: b.id,
      competitionId: b.eventId,
      kind: b.kind,
      index: b.index,
      strips: [...b.strips],
      start: iso(real !== undefined && real < b.start ? real : b.start),
      end: iso(b.end),
    };
  });
  const kept = new Set(out.map(b => b.id));
  for (const b of previous ?? []) {
    if (!kept.has(b.id) && ms(b.start) <= now) out.push({ ...b });
  }
  return out.sort((a, b) => ms(a.start) - ms(b.start) || a.id.localeCompare(b.id));
}

/** Heures annoncées de chaque épreuve, déduites des blocs publiés (comme le planificateur) */
export function publishedEvents(blocks: ReadonlyArray<PublishedDayPlanBlock>): DayPlanEvent[] {
  const ids = [...new Set(blocks.map(b => b.competitionId))];
  return ids.map(competitionId => {
    const own = blocks.filter(b => b.competitionId === competitionId);
    const pools = own.filter(b => b.kind === 'pool');
    const tableau = own.filter(b => b.kind === 'tableau');
    const min = (l: PublishedDayPlanBlock[]) =>
      l.length ? iso(Math.min(...l.map(b => ms(b.start)))) : null;
    const max = (l: PublishedDayPlanBlock[]) =>
      l.length ? iso(Math.max(...l.map(b => ms(b.end)))) : null;
    return {
      competitionId,
      start: min(own),
      poolsEnd: max(pools),
      tableauStart: min(tableau),
      finalAt: tableau.find(b => b.index === 2)?.start ?? null,
      end: max(own),
    };
  });
}

/**
 * Convocations déplacées (ADR-0079 §5) : blocs des deux versions dont le début ou les pistes
 * changent, avancés en tête, puis par début. Aucune limite en minutes.
 */
export function dayPlanMoves(
  previous: ReadonlyArray<PublishedDayPlanBlock> | null,
  next: ReadonlyArray<PublishedDayPlanBlock>
): DayPlanMove[] {
  const prev = new Map((previous ?? []).map(b => [b.id, b]));
  const moves: DayPlanMove[] = [];
  for (const b of next) {
    const before = prev.get(b.id);
    if (!before) continue;
    if (ms(before.start) === ms(b.start) && sameStrips(before.strips, b.strips)) continue;
    moves.push({
      blockId: b.id,
      competitionId: b.competitionId,
      kind: b.kind,
      index: b.index,
      before: { start: before.start, strips: [...before.strips] },
      after: { start: b.start, strips: [...b.strips] },
      advanced: ms(b.start) < ms(before.start),
    });
  }
  return moves.sort(
    (a, b) =>
      Number(b.advanced) - Number(a.advanced) ||
      ms(a.after.start) - ms(b.after.start) ||
      a.blockId.localeCompare(b.blockId)
  );
}

/** Minutes entières, tronquées vers zéro : 14 min 30 s reste sous un seuil de 15 (§7) */
const minutes = (diff: number): number => Math.trunc(diff / MIN) || 0;

/**
 * Retard d'un bloc (ADR-0079 §1), en minutes : sur le début pour un bloc à venir, sur la fin
 * pour un bloc commencé ; null s'il n'est pas publié
 */
export function blockLateMinutes(
  block: { start: number; end: number; fixed: boolean },
  announced: Pick<PublishedDayPlanBlock, 'start' | 'end'> | undefined
): number | null {
  if (!announced) return null;
  return block.fixed
    ? minutes(block.end - ms(announced.end))
    : minutes(block.start - ms(announced.start));
}

/** Retard d'une épreuve : fin estimée − fin annoncée, en minutes ; null si l'une manque */
export function eventLateMinutes(
  estimatedEnd: number | null,
  announcedEnd: string | null
): number | null {
  if (estimatedEnd === null || announcedEnd === null) return null;
  const end = ms(announcedEnd);
  return Number.isFinite(end) ? minutes(estimatedEnd - end) : null;
}

/**
 * Bandeau « Publier » (ADR-0079 §6) : un plan est publié et un bloc à venir s'en écarte d'au
 * moins le seuil (en avance ou en retard), ou n'y figure pas
 */
export function publishSuggested(
  blocks: ReadonlyArray<{
    fixed: boolean;
    announcedStart: string | null;
    lateMinutes: number | null;
  }>,
  publishedVersion: number | null,
  thresholdMinutes: number
): boolean {
  if (publishedVersion === null) return false;
  return blocks.some(
    b => !b.fixed && (b.announcedStart === null || Math.abs(b.lateMinutes ?? 0) >= thresholdMinutes)
  );
}

/**
 * Retard d'un tour (ADR-0079 §1) : le plus grand de ses blocs. Tour : les poules d'une épreuve
 * (`<épreuve>:pool`), chaque tour de tableau (son bloc). Null : aucun bloc publié.
 */
export function roundLateMinutes(
  blocks: ReadonlyArray<{
    id: string;
    competitionId: string;
    kind: 'pool' | 'tableau';
    lateMinutes: number | null;
  }>
): Map<string, number | null> {
  const out = new Map<string, number | null>();
  for (const b of blocks) {
    const key = b.kind === 'pool' ? `${b.competitionId}:pool` : b.id;
    const prev = out.get(key) ?? null;
    out.set(
      key,
      b.lateMinutes === null ? prev : prev === null ? b.lateMinutes : Math.max(prev, b.lateMinutes)
    );
  }
  return out;
}

export type PinError = 'started' | 'strips';

/**
 * Déplacement refusé (ADR-0079 §3) : bloc commencé ; pistes hors de la salle, en double, ou en
 * nombre différent de celles du bloc (poule : ses N pistes, ADR-0074 ; tour de tableau : les
 * siennes)
 */
export function pinError(
  block: Pick<DraftBlock, 'kind' | 'strips' | 'fixed'>,
  strips: ReadonlyArray<number>,
  stripCount: number
): PinError | null {
  if (block.fixed) return 'started';
  const valid =
    strips.length > 0 &&
    new Set(strips).size === strips.length &&
    strips.every(n => Number.isInteger(n) && n >= 1 && n <= stripCount);
  if (!valid) return 'strips';
  if (strips.length !== Math.max(1, block.strips.length)) return 'strips';
  return null;
}
