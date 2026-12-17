/**
 * BPM - Escrime - Affichage public d'une épreuve artistique (docs/adr/0093).
 * Lecture seule du journal : prestation en cours, prochaine prestation, résultats publiés. Les
 * noms passent par le filtre de données publiques du serveur (masquage RGPD des noms) ; aucun
 * bulletin, juge ni signalement ; aucune règle ici (domaine : `publicViewOf`).
 * Licensed under GPL-3.0
 */

import type { DatabaseManager } from '../../../database';
import {
  ARTISTIC_EVENT,
  projectArtistic,
  publicViewOf,
  type ArtisticReplayEvent,
  type PublicPerformance,
} from '../../../shared/domain/artistic';
import type { RouteContext } from './context';

const TYPES = new Set<string>(Object.values(ARTISTIC_EVENT));
const PAGE = 1000;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

interface PublicParticipant {
  lastName: string;
  firstName: string;
  club: string;
}

const readArtisticEvents = (db: DatabaseManager, competitionId: string): ArtisticReplayEvent[] => {
  const all: ArtisticReplayEvent[] = [];
  let after = 0;
  for (;;) {
    const page = db.eventLog.getSince(competitionId, after, PAGE);
    for (const e of page) if (TYPES.has(e.type)) all.push(e as unknown as ArtisticReplayEvent);
    if (page.length < PAGE) return all;
    after = page[page.length - 1].revision;
  }
};

/** Charge utile publique ; `artistic: false` pour une épreuve sans profil artistique. */
export function artisticPublicPayload(db: DatabaseManager, competitionId: string) {
  const competition = db.getCompetition(competitionId);
  if (!competition) return null;
  const state = projectArtistic(readArtisticEvents(db, competitionId));
  if (!state.profile) return { artistic: false as const };
  const view = publicViewOf(state);
  const people = new Map(
    db.getFencersByCompetition(competitionId).map(f => [
      f.id,
      {
        lastName: f.lastName,
        firstName: f.firstName,
        club: f.club ?? '',
      } satisfies PublicParticipant,
    ])
  );
  const named = <T extends PublicPerformance>(p: T) => {
    const { fencerIds, performanceId: _id, ...rest } = p;
    return {
      ...rest,
      participants: fencerIds.flatMap(id => {
        const x = people.get(id);
        return x ? [x] : [];
      }),
    };
  };
  return {
    artistic: true as const,
    title: competition.title,
    profileId: view.profileId,
    current: view.current ? named(view.current) : null,
    next: view.next ? named(view.next) : null,
    results: view.results.map(named),
  };
}

export function registerArtisticPublicRoute(ctx: RouteContext): void {
  ctx.app.get('/api/competitions/:competitionId/artistic-public', (req, res) => {
    const { competitionId } = req.params;
    if (!ID.test(competitionId)) return res.status(400).json({ error: 'invalid_id' });
    try {
      const payload = artisticPublicPayload(ctx.db, competitionId);
      if (!payload) return res.status(404).json({ error: 'competition_not_found' });
      return res.json(payload);
    } catch {
      return res.status(500).json({ error: 'internal' });
    }
  });
}
