/**
 * BPM - Escrime - Mode Club (#1872) : modales de la séance affichée (pointage, poule, scan, pistes, QR).
 * Licensed under GPL-3.0
 */

import React from 'react';
import type { ClubMember, ClubSession, ClubSettings } from '../../../../shared/types/club';
import { planClubPool, type ClubPoolPair } from '../../../../shared/domain/clubPool/clubPool';
import ArenaQrCodesModal from '../../ArenaQrCodesModal';
import { ClubAttendanceModal } from '../ClubAttendanceModal';
import { ClubPoolModal } from '../ClubPoolModal';
import { ClubScanModal } from '../ClubScanModal';
import { ClubStripLinksModal } from '../ClubStripLinksModal';
import type { ClubApi, RemoteState, RunAction } from './sessionUtils';

interface CurrentSessionModalsProps {
  api: ClubApi;
  run: RunAction;
  load: () => Promise<void>;
  current: ClubSession;
  settings: ClubSettings;
  members: ClubMember[];
  candidates: ClubMember[];
  strips: number[];
  remote: RemoteState;
  attendanceOpen: boolean;
  setAttendanceOpen: (open: boolean) => void;
  poolOpen: boolean;
  setPoolOpen: (open: boolean) => void;
  setPoolQueue: (queue: ClubPoolPair[]) => void;
  scanOpen: boolean;
  setScanOpen: (open: boolean) => void;
  linksStrip: number | null;
  setLinksStrip: (strip: number | null) => void;
  qrOpen: boolean;
  setQrOpen: (open: boolean) => void;
  pushToTablet: (boutId: string) => Promise<void>;
}

export const CurrentSessionModals: React.FC<CurrentSessionModalsProps> = ({
  api,
  run,
  load,
  current,
  settings,
  members,
  candidates,
  strips,
  remote,
  attendanceOpen,
  setAttendanceOpen,
  poolOpen,
  setPoolOpen,
  setPoolQueue,
  scanOpen,
  setScanOpen,
  linksStrip,
  setLinksStrip,
  qrOpen,
  setQrOpen,
  pushToTablet,
}) => {
  return (
    <>
      {attendanceOpen && (
        <ClubAttendanceModal
          session={current}
          members={members}
          onToggle={(memberId, on) => void run(() => api.setAttendance(current.id, memberId, on))}
          onRangeChange={r =>
            void run(() =>
              api.updateSession(current.id, { ageFrom: r.ageFrom ?? null, ageTo: r.ageTo ?? null })
            )
          }
          onClose={() => setAttendanceOpen(false)}
        />
      )}
      {poolOpen && (
        <ClubPoolModal
          attendees={candidates}
          onClose={() => setPoolOpen(false)}
          onConfirm={ids => {
            setPoolOpen(false);
            setPoolQueue(planClubPool(ids));
          }}
        />
      )}
      {scanOpen && (
        <ClubScanModal
          session={current}
          onClose={() => setScanOpen(false)}
          onLaunched={boutId => void pushToTablet(boutId).finally(() => void load())}
        />
      )}
      {linksStrip !== null && remote.url && (
        <ClubStripLinksModal
          baseUrl={remote.url}
          strip={linksStrip}
          onClose={() => setLinksStrip(null)}
        />
      )}
      {qrOpen && remote.url && (
        <ArenaQrCodesModal
          arenas={strips.map(n => ({
            number: n,
            refereeUrl: `${remote.url}/arene${n}/arbitre`,
            matchOrderUrl: `${remote.url}/arene${n}/matchs`,
          }))}
          competitionTitle={settings.name}
          onClose={() => setQrOpen(false)}
        />
      )}
    </>
  );
};
