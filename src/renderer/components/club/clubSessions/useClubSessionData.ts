/**
 * BPM - Escrime - Mode Club (#1872) : séances, membres, maîtres d’armes et combats de l’onglet.
 * Licensed under GPL-3.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ClubBout, ClubCoach, ClubMember, ClubSession } from '../../../../shared/types/club';
import { useClubApi } from '../../../api/clubApi';
import { useToast } from '../../Toast';
import { activeSession, openSessions } from '../clubSessionSwitch';
import { errText, type RemoteState } from './sessionUtils';

export function useClubSessionData(
  clubId: string,
  revision: number,
  activeSessionId: string | null,
  onChanged: (() => void) | undefined
) {
  const { showToast } = useToast();
  const api = useClubApi();

  const [sessions, setSessions] = useState<ClubSession[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [coaches, setCoaches] = useState<ClubCoach[]>([]);
  const [bouts, setBouts] = useState<ClubBout[]>([]);
  const [remote, setRemote] = useState<RemoteState>({ active: false, url: null, strips: 0 });

  const current = activeSession(sessions, activeSessionId);
  const opened = openSessions(sessions);

  const load = useCallback(async () => {
    const [list, mem, coachList] = await Promise.all([
      api.listSessions(clubId),
      api.listMembers(clubId),
      api.listCoaches(clubId, true),
    ]);
    setSessions(list);
    setMembers(mem);
    setCoaches(coachList);
    const open = activeSession(list, activeSessionId);
    setBouts(open ? await api.listBouts({ sessionId: open.id, includeUnfinished: true }) : []);
    setRemote(await api.remoteStatus());
  }, [api, clubId, activeSessionId]);

  useEffect(() => {
    void load();
  }, [load, revision]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      showToast(errText(e), 'error');
    }
    await load();
    onChanged?.();
  };

  const byId = useMemo(() => new Map(members.map(m => [m.id, m])), [members]);
  const name = (id: string | null) => {
    const m = id ? byId.get(id) : undefined;
    return m ? `${m.lastName} ${m.firstName}` : '?';
  };

  return {
    api,
    sessions,
    members,
    coaches,
    bouts,
    remote,
    current,
    opened,
    load,
    run,
    name,
  };
}
