/**
 * BPM - Escrime - État et logique du mode kiosque
 * Licensed under GPL-3.0
 */

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { Competition, Pool, PoolRanking, Weapon, MatchStatus, Fencer } from '../../../shared/types';
import { OrgNote } from '../../../shared/types/remote';
import { TableauMatch } from '../../../shared/domain/tableau/tableauTypes';
import {
  calculateOverallRanking,
  calculateOverallRankingQuest,
} from '../../../shared/domain/pools/poolRanking';
import { useRemoteApi } from '../../api/remoteApi';
import { getRoundLabel } from './roundLabel';

export type KioskView = 'pools' | 'ranking' | 'tableau';

export interface ElimRankingRow {
  place: number;
  fencer: Fencer;
  eliminatedAt: string;
}

export interface KioskPodiumData {
  first: Fencer;
  second: Fencer | null | undefined;
  third: Fencer | null;
}

interface UseKioskDisplayParams {
  competition: Competition;
  pools: Pool[];
  weapon?: Weapon;
  tableauMatches: TableauMatch[];
  onClose: () => void;
  ranking?: PoolRanking[];
}

export const useKioskDisplay = ({
  competition,
  pools,
  weapon,
  tableauMatches,
  onClose,
  ranking,
}: UseKioskDisplayParams) => {
  const isLaserSabre = weapon === 'L';
  const { t } = useTranslation();
  const remote = useRemoteApi();

  // Déterminer la vue initiale selon les données disponibles
  const initialView = useMemo((): KioskView => {
    if (tableauMatches.length > 0) return 'tableau';
    const allDone =
      pools.length > 0 && pools.every(p => p.matches.every(m => m.status === MatchStatus.FINISHED));
    if (allDone) return 'ranking';
    return 'pools';
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- vue initiale calculée au montage seulement

  const [currentView, setCurrentView] = useState<KioskView>(initialView);

  // Auto-switch vers tableau quand les matchs d'élimination arrivent (changement de phase en direct)
  useEffect(() => {
    // Même valeur → React ignore la mise à jour : pas besoin de lire currentView
    if (tableauMatches.length > 0) setCurrentView('tableau');
  }, [tableauMatches.length]);

  const [menuVisible, setMenuVisible] = useState(true);
  const menuTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Rotation poules
  const [currentPoolIndex, setCurrentPoolIndex] = useState(0);

  // Scroll refs pour ranking et tableau
  const rankingScrollRef = useRef<HTMLDivElement>(null);
  const tableauScrollRef = useRef<HTMLDivElement>(null);

  // Classement global
  const overallRanking = useMemo(() => {
    if (ranking?.length) return ranking;
    return isLaserSabre ? calculateOverallRankingQuest(pools) : calculateOverallRanking(pools);
  }, [pools, isLaserSabre, ranking]);

  // Round actif du tableau
  const activeRound = useMemo(() => {
    const incomplete = tableauMatches.filter(m => m.fencerA && m.fencerB && !m.winner && !m.isBye);
    if (incomplete.length === 0) return null;
    return Math.max(...incomplete.map(m => m.round));
  }, [tableauMatches]);

  const activeRoundMatches = useMemo(() => {
    if (activeRound === null) return [];
    return tableauMatches.filter(m => m.round === activeRound);
  }, [tableauMatches, activeRound]);

  // Podium (quand tableau terminé)
  const podium = useMemo(() => {
    if (activeRound !== null) return null;
    const finalMatch = tableauMatches.find(m => m.round === 2);
    if (!finalMatch?.winner) return null;
    const first = finalMatch.winner;
    const second = finalMatch.fencerA?.id === first.id ? finalMatch.fencerB : finalMatch.fencerA;
    const thirdMatch = tableauMatches.find(m => m.round === 3);
    const third = thirdMatch?.winner ?? null;
    return { first, second, third };
  }, [tableauMatches, activeRound]);

  // Classement d'élimination complet (quand tableau terminé)
  const elimRanking = useMemo(() => {
    if (activeRound !== null) return [];
    const results: ElimRankingRow[] = [];

    const finalMatch = tableauMatches.find(m => m.round === 2);
    if (!finalMatch?.winner) return [];

    const first = finalMatch.winner;
    const second = finalMatch.fencerA?.id === first.id ? finalMatch.fencerB : finalMatch.fencerA;
    results.push({ place: 1, fencer: first, eliminatedAt: '' });
    if (second) results.push({ place: 2, fencer: second, eliminatedAt: t('tableau.round_final') });

    const thirdMatch = tableauMatches.find(m => m.round === 3);
    if (thirdMatch?.winner) {
      const third = thirdMatch.winner;
      const fourth = thirdMatch.fencerA?.id === third.id ? thirdMatch.fencerB : thirdMatch.fencerA;
      results.push({ place: 3, fencer: third, eliminatedAt: '' });
      if (fourth)
        results.push({ place: 4, fencer: fourth, eliminatedAt: t('tableau.round_third_place') });
    } else {
      // Sans petite finale : perdants des demi-finales ex-aequo 3e
      const semis = tableauMatches.filter(m => m.round === 4 && m.winner);
      let place = 3;
      for (const semi of semis) {
        const loser = semi.fencerA?.id === semi.winner!.id ? semi.fencerB : semi.fencerA;
        if (loser)
          results.push({ place, fencer: loser, eliminatedAt: t('tableau.round_semifinals') });
        place++;
      }
    }

    // Tours suivants : perdants de chaque round
    let currentPlace = results.length + 1;
    for (const round of [8, 16, 32, 64, 128]) {
      const roundMatches = tableauMatches.filter(m => m.round === round && m.winner);
      if (roundMatches.length === 0) break;
      for (const m of roundMatches) {
        const loser = m.fencerA?.id === m.winner!.id ? m.fencerB : m.fencerA;
        if (loser)
          results.push({
            place: currentPlace,
            fencer: loser,
            eliminatedAt: getRoundLabel(round, t),
          });
      }
      currentPlace += roundMatches.length;
    }

    return results;
  }, [tableauMatches, activeRound, t]);

  // Menu auto-masquant
  const showMenu = useCallback(() => {
    setMenuVisible(true);
    if (menuTimerRef.current) clearTimeout(menuTimerRef.current);
    menuTimerRef.current = setTimeout(() => setMenuVisible(false), 4000);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (currentView === 'pools') {
        if (e.key === 'ArrowRight') setCurrentPoolIndex(p => Math.min(p + 1, pools.length - 1));
        if (e.key === 'ArrowLeft') setCurrentPoolIndex(p => Math.max(p - 1, 0));
      }
      showMenu();
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousemove', showMenu);
    showMenu();
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousemove', showMenu);
      if (menuTimerRef.current) clearTimeout(menuTimerRef.current);
    };
  }, [onClose, showMenu, currentView, pools.length]);

  // Plein écran
  useEffect(() => {
    document.documentElement.requestFullscreen().catch(() => {});
    return () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  // Rotation automatique poules (10s)
  useEffect(() => {
    if (currentView !== 'pools' || pools.length <= 1) return;
    const id = setInterval(() => {
      setCurrentPoolIndex(p => (p + 1) % pools.length);
    }, 10000);
    return () => clearInterval(id);
  }, [currentView, pools.length]);

  // Auto-scroll ranking
  useEffect(() => {
    if (currentView !== 'ranking') return;
    const el = rankingScrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
    let animId: number;
    let last: number | null = null;
    let delayId: ReturnType<typeof setTimeout>;

    const step = (t: number) => {
      if (last !== null) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll > 0) {
          el.scrollTop += ((t - last) / 1000) * 20;
          if (el.scrollTop >= maxScroll) el.scrollTop = 0;
        }
      }
      last = t;
      animId = requestAnimationFrame(step);
    };
    delayId = setTimeout(() => {
      animId = requestAnimationFrame(step);
    }, 2000);
    return () => {
      clearTimeout(delayId);
      cancelAnimationFrame(animId);
    };
  }, [currentView, overallRanking]);

  // Auto-scroll tableau
  useEffect(() => {
    if (currentView !== 'tableau') return;
    const el = tableauScrollRef.current;
    if (!el) return;
    el.scrollTop = 0;
    let animId: number;
    let last: number | null = null;
    let delayId: ReturnType<typeof setTimeout>;

    const step = (t: number) => {
      if (last !== null) {
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll > 0) {
          el.scrollTop += ((t - last) / 1000) * 20;
          if (el.scrollTop >= maxScroll) el.scrollTop = 0;
        }
      }
      last = t;
      animId = requestAnimationFrame(step);
    };
    delayId = setTimeout(() => {
      animId = requestAnimationFrame(step);
    }, 2000);
    return () => {
      clearTimeout(delayId);
      cancelAnimationFrame(animId);
    };
  }, [currentView, activeRound]);

  // Note d'organisation
  const [orgNote, setOrgNote] = useState<OrgNote | null>(null);
  const [orgNoteCountdown, setOrgNoteCountdown] = useState<string>('');

  useEffect(() => {
    const unsub = remote.onActivity('org_note_changed', competition.id, e => setOrgNote(e.note));
    return unsub;
  }, [remote, competition.id]);

  useEffect(() => {
    if (!orgNote || orgNote.type !== 'target_time' || !orgNote.targetTime) {
      setOrgNoteCountdown('');
      return;
    }
    const compute = () => {
      const now = new Date();
      const [hh, mm] = orgNote.targetTime!.split(':').map(Number);
      const target = new Date(now);
      target.setHours(hh, mm, 0, 0);
      if (target <= now) target.setDate(target.getDate() + 1); // lendemain si dépassé
      const diffSec = Math.max(0, Math.floor((target.getTime() - now.getTime()) / 1000));
      if (diffSec === 0) {
        void remote.clearOrgNote(competition.id);
        return;
      }
      const m = Math.floor(diffSec / 60);
      const s = diffSec % 60;
      setOrgNoteCountdown(`${m} min ${s.toString().padStart(2, '0')} s`);
    };
    compute();
    const id = setInterval(compute, 1000);
    return () => clearInterval(id);
  }, [orgNote]);

  // Données de la poule courante
  const currentPool = pools[currentPoolIndex];
  const poolCompleted = currentPool
    ? currentPool.matches.filter(m => m.status === MatchStatus.FINISHED).length
    : 0;
  const poolTotal = currentPool ? currentPool.matches.length : 0;
  const poolProgress = poolTotal > 0 ? (poolCompleted / poolTotal) * 100 : 0;

  const hasPoolData = pools.length > 0;
  const hasRankingData = overallRanking.length > 0;
  const hasTableauData = tableauMatches.length > 0;

  return {
    t,
    isLaserSabre,
    currentView,
    setCurrentView,
    menuVisible,
    showMenu,
    currentPoolIndex,
    setCurrentPoolIndex,
    rankingScrollRef,
    tableauScrollRef,
    overallRanking,
    activeRound,
    activeRoundMatches,
    podium,
    elimRanking,
    orgNote,
    orgNoteCountdown,
    currentPool,
    poolCompleted,
    poolTotal,
    poolProgress,
    hasPoolData,
    hasRankingData,
    hasTableauData,
  };
};
