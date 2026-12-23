/**
 * BPM - Escrime - Mode Club (#1872) : poule d’entraînement, lancée sur les pistes libres.
 * Licensed under GPL-3.0
 */

import { useEffect, useRef, useState } from 'react';
import type { ClubBout, ClubSession } from '../../../../shared/types/club';
import { Weapon } from '../../../../shared/types';
import { isRemoteScorable } from '../../../../shared/utils/clubWeapon';
import { nextClubPoolBout, type ClubPoolPair } from '../../../../shared/domain/clubPool/clubPool';
import { useTranslation } from '../../../hooks/useTranslation';
import { useToast } from '../../Toast';
import { errText, isLive, type ClubApi, type RemoteState } from './sessionUtils';

interface Params {
  api: ClubApi;
  current: ClubSession | null | undefined;
  currentId: string | null;
  listMode: boolean;
  bouts: ClubBout[];
  remote: RemoteState;
  load: () => Promise<void>;
}

export function useClubPoolQueue({
  api,
  current,
  currentId,
  listMode,
  bouts,
  remote,
  load,
}: Params) {
  const { t } = useTranslation();
  const { showToast } = useToast();

  // Arme des combats lancés : choix parmi celles de la séance quand elle en a plusieurs (ADR-0086)
  const [boutWeaponChoice, setBoutWeaponChoice] = useState<Weapon | ''>('');
  // Poule d'entraînement : combats restant à lancer (en mémoire), lancés sur les pistes libres
  const [poolOpen, setPoolOpen] = useState(false);
  const [poolQueue, setPoolQueue] = useState<ClubPoolPair[]>([]);
  const poolLaunching = useRef(false);

  // Autre séance affichée : la file de la poule ne la suit pas
  useEffect(() => setPoolQueue([]), [currentId]);

  // Piste libre et combat de la file sans tireur occupé : lancement automatique
  useEffect(() => {
    if (!current || listMode || poolQueue.length === 0 || poolLaunching.current) return;
    const liveBouts = bouts.filter(isLive);
    const usedStrips = new Set(liveBouts.map(b => b.strip));
    const strip = Array.from({ length: current.stripCount }, (_, i) => i + 1).find(
      n => !usedStrips.has(n)
    );
    if (strip === undefined) return;
    const busy = new Set(liveBouts.flatMap(b => [b.memberAId ?? '', b.memberBId ?? '']));
    const idx = nextClubPoolBout(poolQueue, busy);
    if (idx < 0) return;
    const [a, b] = poolQueue[idx];
    const weapons = current.weapons.filter(isRemoteScorable);
    const weapon =
      weapons.length > 1 ? (weapons.find(w => w === boutWeaponChoice) ?? weapons[0]) : undefined;
    poolLaunching.current = true;
    setPoolQueue(q => q.filter((_, i) => i !== idx));
    void (async () => {
      try {
        const created = await api.createBout({
          sessionId: current.id,
          memberAId: a,
          memberBId: b,
          strip,
          ...(weapon ? { weapon } : {}),
        });
        await api.startBout(created.id);
        if (remote.active && (await api.pushBout(created.id)) === 'busy') {
          showToast(t('clubSession.remote_busy'), 'warning');
        }
      } catch (e) {
        setPoolQueue([]);
        showToast(errText(e), 'error');
      } finally {
        poolLaunching.current = false;
        await load();
      }
    })();
  }, [
    poolQueue,
    bouts,
    current,
    listMode,
    boutWeaponChoice,
    remote.active,
    api,
    load,
    showToast,
    t,
  ]);

  return {
    boutWeaponChoice,
    setBoutWeaponChoice,
    poolOpen,
    setPoolOpen,
    poolQueue,
    setPoolQueue,
  };
}
