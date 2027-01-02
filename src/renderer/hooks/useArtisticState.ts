/**
 * BPM - Escrime - État artistique d'une épreuve, par le contrat (docs/adr/0088) : relu après
 * chaque commande et sur les signaux de l'épreuve. Aucune règle ici : le calcul vient du moteur.
 * Licensed under GPL-3.0
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBpmClient } from '../api/BpmClientContext';
import { useToast } from '../components/Toast';
import { useTranslation } from './useTranslation';
import type { CommandName, Input, Output } from '../../shared/api/contract';

export type ArtisticStateDTO = Output<'getArtisticState'>;
export type ArtisticProfileDTO = Output<'listArtisticProfiles'>[number];
export type ArtisticJudgeAccountDTO = Output<'listArtisticJudgeAccounts'>[number];

const RELOAD_ON = new Set(['session:changed', 'journal:appended']);

export function useArtisticState(competitionId: string) {
  const client = useBpmClient();
  const { showToast } = useToast();
  const { t } = useTranslation();
  const [state, setState] = useState<ArtisticStateDTO | null>(null);
  const [profiles, setProfiles] = useState<ArtisticProfileDTO[]>([]);
  const [accounts, setAccounts] = useState<ArtisticJudgeAccountDTO[]>([]);
  const alive = useRef(true);
  const reloadRef = useRef<() => Promise<void>>(async () => {});

  const reload = useCallback(async () => {
    try {
      const [s, p, a] = await Promise.all([
        client.query('getArtisticState', { competitionId }),
        client.query('listArtisticProfiles', {}),
        // Comptes liables à un juge : refus ou poste sans comptes = pas de liaison, jamais une erreur
        client.query('listArtisticJudgeAccounts', { competitionId }).catch(() => []),
      ]);
      if (!alive.current) return;
      setState(s);
      setProfiles(p);
      setAccounts(a);
    } catch (e) {
      if (alive.current) showToast((e as Error).message, 'error');
    }
  }, [client, competitionId, showToast]);

  useEffect(() => {
    reloadRef.current = reload;
    alive.current = true;
    void reload();
    return () => {
      alive.current = false;
    };
  }, [reload]);

  useEffect(() => {
    try {
      return client.subscribe('onCompetitionEvents', { competitionId }, event => {
        if (event.competitionId && event.competitionId !== competitionId) return;
        if (RELOAD_ON.has(event.type)) void reloadRef.current();
      });
    } catch {
      return undefined;
    }
  }, [client, competitionId]);

  const errorText = useCallback(
    (e: unknown): string => {
      const code = (e as { code?: string }).code;
      if (code) {
        const key = `errors.${code}`;
        const text = t(key);
        if (text !== key) return text;
      }
      return (e as Error).message ?? String(e);
    },
    [t]
  );

  /** Commande du contrat puis relecture ; refus affiché, rend null */
  const run = useCallback(
    async <K extends CommandName>(name: K, input: Input<K>): Promise<Output<K> | null> => {
      try {
        const out = await client.call(name, input);
        await reload();
        return out;
      } catch (e) {
        showToast(errorText(e), 'error');
        await reload();
        return null;
      }
    },
    [client, reload, showToast, errorText]
  );

  /** Fichier de résultats rendu par le contrat (docs/adr/0091) ; refus affiché, rend null */
  const resultsFile = useCallback(
    async (
      format: Input<'getArtisticResultsFile'>['format'],
      scope: 'validated' | 'published'
    ): Promise<{ fileName: string; content: string } | null> => {
      try {
        return await client.query('getArtisticResultsFile', { competitionId, format, scope });
      } catch (e) {
        showToast(errorText(e), 'error');
        return null;
      }
    },
    [client, competitionId, showToast, errorText]
  );

  /** Rapport typé pour les feuilles imprimées (docs/adr/0092) ; refus affiché, rend null */
  const reportData = useCallback(
    async (scope: 'validated' | 'published' | 'order') => {
      try {
        return await client.query('getArtisticReport', { competitionId, scope });
      } catch (e) {
        showToast(errorText(e), 'error');
        return null;
      }
    },
    [client, competitionId, showToast, errorText]
  );

  return { state, profiles, accounts, reload, run, errorText, resultsFile, reportData };
}

/**
 * Une épreuve est artistique quand son journal porte un profil (ADR-0088) : `null` tant que
 * la lecture n'est pas revenue.
 */
export function useIsArtistic(competitionId: string): boolean | null {
  const client = useBpmClient();
  const [value, setValue] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    setValue(null);
    client
      .query('getArtisticState', { competitionId })
      .then(s => alive && setValue(s?.profile != null))
      .catch(() => alive && setValue(false));
    return () => {
      alive = false;
    };
  }, [client, competitionId]);
  return value;
}

export type ArtisticBallotDTO = Output<'getArtisticBallot'>;

/**
 * Bulletin courant d'un juge (feuille de saisie, docs/adr/0088) : relu quand la version annoncée
 * par l'état change. `null` tant que la lecture n'est pas revenue ou sans sélection complète.
 */
export function useArtisticBallot(
  competitionId: string,
  performanceId: string,
  program: string,
  judgeId: string,
  version: number
): ArtisticBallotDTO | null {
  const client = useBpmClient();
  const [ballot, setBallot] = useState<ArtisticBallotDTO | null>(null);
  useEffect(() => {
    let alive = true;
    setBallot(null);
    if (!performanceId || !judgeId || !program) return undefined;
    client
      .query('getArtisticBallot', {
        competitionId,
        performanceId,
        program: program as ArtisticProfileDTO['programs'][number],
        judgeId,
      })
      .then(b => alive && setBallot(b))
      .catch(() => alive && setBallot(null));
    return () => {
      alive = false;
    };
  }, [client, competitionId, performanceId, program, judgeId, version]);
  return ballot;
}

/**
 * Cartons signalés par ce juge et votes ouverts avec sa voix (ADR-0127 §§ 10 et 11) : relus à chaque
 * relecture de l'état (`performance`), car ni l'un ni l'autre ne change la version du bulletin.
 * Lecture à part : la feuille en cours de saisie ne se recharge pas.
 */
export function useArtisticReports(
  competitionId: string,
  performance: ArtisticStateDTO['performances'][number],
  program: ArtisticProfileDTO['programs'][number],
  judgeId: string
): Pick<ArtisticBallotDTO, 'reports' | 'votes'> {
  const client = useBpmClient();
  const [own, setOwn] = useState<Pick<ArtisticBallotDTO, 'reports' | 'votes'>>({
    reports: [],
    votes: [],
  });
  useEffect(() => {
    let alive = true;
    client
      .query('getArtisticBallot', {
        competitionId,
        performanceId: performance.performanceId,
        program,
        judgeId,
      })
      .then(b => alive && setOwn(b))
      // Coupure : les derniers signalements lus restent
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [client, competitionId, performance, program, judgeId]);
  return own;
}

export type ArtisticTimingDTO = Output<'getArtisticTiming'>;

const TIMING_RELOAD_ON = new Set(['session:changed', 'journal:appended']);

/**
 * Relevés des chronométreurs d'une prestation (docs/adr/0088) : relus sur les signaux de l'épreuve.
 * `clockOffset` = horloge du moteur − horloge locale, pour un chrono vivant qui survit à un
 * rafraîchissement (le temps vient des relevés du journal, jamais d'un compteur local).
 * `null` sans prestation, sans chronométrage pour le profil ou tant que la lecture n'est pas revenue.
 */
export function useArtisticTiming(
  competitionId: string,
  performanceId: string
): { timing: ArtisticTimingDTO | null; clockOffset: number } {
  const client = useBpmClient();
  const [timing, setTiming] = useState<ArtisticTimingDTO | null>(null);
  const [clockOffset, setClockOffset] = useState(0);
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!performanceId) {
      setTiming(null);
      return;
    }
    try {
      const out = await client.query('getArtisticTiming', { competitionId, performanceId });
      if (!alive.current) return;
      setTiming(out);
      setClockOffset(out.serverNow - Date.now());
    } catch {
      if (alive.current) setTiming(null);
    }
  }, [client, competitionId, performanceId]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);
  useEffect(() => {
    try {
      return client.subscribe('onCompetitionEvents', { competitionId }, event => {
        if (event.competitionId && event.competitionId !== competitionId) return;
        if (TIMING_RELOAD_ON.has(event.type)) void load();
      });
    } catch {
      return undefined;
    }
  }, [client, competitionId, load]);
  return { timing, clockOffset };
}

export type ArtisticDeliberationDTO = Output<'getArtisticDeliberation'>;

/**
 * Délibération d'une prestation (docs/adr/0090) : relue sur les signaux de l'épreuve.
 * `viewerJudgeId` = juge qui regarde : tant qu'il n'a pas clos ses bulletins, le moteur masque
 * les notes de ses pairs. `null` sans prestation ou tant que la lecture n'est pas revenue.
 */
export function useArtisticDeliberation(
  competitionId: string,
  performanceId: string,
  viewerJudgeId?: string
): ArtisticDeliberationDTO | null {
  const client = useBpmClient();
  const [value, setValue] = useState<ArtisticDeliberationDTO | null>(null);
  const alive = useRef(true);
  const load = useCallback(async () => {
    if (!performanceId) {
      setValue(null);
      return;
    }
    try {
      const out = await client.query('getArtisticDeliberation', {
        competitionId,
        performanceId,
        ...(viewerJudgeId ? { viewerJudgeId } : {}),
      });
      if (alive.current) setValue(out);
    } catch {
      if (alive.current) setValue(null);
    }
  }, [client, competitionId, performanceId, viewerJudgeId]);
  useEffect(() => {
    alive.current = true;
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);
  useEffect(() => {
    try {
      return client.subscribe('onCompetitionEvents', { competitionId }, event => {
        if (event.competitionId && event.competitionId !== competitionId) return;
        if (TIMING_RELOAD_ON.has(event.type)) void load();
      });
    } catch {
      return undefined;
    }
  }, [client, competitionId, load]);
  return value;
}

export type ArtisticSeatDTO = Output<'getArtisticSeat'>;

/**
 * Place de l'appelant dans le jury (ADR-0097 § 7) : `null` tant que la lecture n'est pas
 * revenue ; `undefined` si elle est refusée (l'écran complet reste alors proposé).
 */
export function useArtisticSeat(competitionId: string): ArtisticSeatDTO | null | undefined {
  const client = useBpmClient();
  const [seat, setSeat] = useState<ArtisticSeatDTO | null | undefined>(null);
  useEffect(() => {
    let alive = true;
    setSeat(null);
    client
      .query('getArtisticSeat', { competitionId })
      .then(s => alive && setSeat(s))
      .catch(() => alive && setSeat(undefined));
    return () => {
      alive = false;
    };
  }, [client, competitionId]);
  return seat;
}
