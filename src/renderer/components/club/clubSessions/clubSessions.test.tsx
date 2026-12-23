// @vitest-environment jsdom
/**
 * Tests de rendu - Mode Club (#2200) : blocs extraits de ClubSessionsPanel
 */
import '@testing-library/jest-dom';
import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { ClubBout, ClubMember, ClubSession } from '../../../../shared/types/club';
import { ArchivedSessionsSection } from './ArchivedSessionsSection';
import { CurrentSessionModals } from './CurrentSessionModals';
import { FreeStrip } from './FreeStrip';
import { LiveBout } from './LiveBout';
import { OpenSessionSection } from './OpenSessionSection';
import { OpenedSessionsSection } from './OpenedSessionsSection';
import { PastSessionsSection } from './PastSessionsSection';
import { PlannedSessionsSection } from './PlannedSessionsSection';
import { RemoteSection } from './RemoteSection';
import { ResultsSection } from './ResultsSection';
import { SessionHeader } from './SessionHeader';
import { SessionModals } from './SessionModals';
import { StripsSection } from './StripsSection';
import type { ClubApi } from './sessionUtils';
import type { ClubSessionPlanning } from './useClubSessionPlanning';

vi.mock('../../../hooks/useTranslation', () => import('../../../testUtils/i18nMock'));
vi.mock('../../ConfirmDialog', () => ({
  useConfirm: () => ({ confirm: vi.fn().mockResolvedValue(true) }),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const session = {
  id: 's1',
  clubId: 'c1',
  date: '2026-11-16',
  weapons: [],
  stripCount: 2,
  status: 'open',
  attendeeIds: ['a', 'b'],
  coachIds: [],
  plan: [],
  memberFeedback: {},
} as unknown as ClubSession;
const member = (id: string, lastName: string) =>
  ({ id, firstName: 'X', lastName, weapons: [] }) as unknown as ClubMember;
const members = [member('a', 'ALPHA'), member('b', 'BRAVO')];
const bout = {
  id: 'b1',
  strip: 1,
  memberAId: 'a',
  memberBId: 'b',
  scoreA: 3,
  scoreB: 5,
  winnerId: 'b',
  status: 'in_progress',
} as unknown as ClubBout;
const api = {} as ClubApi;
const run = vi.fn().mockResolvedValue(undefined);
const load = vi.fn().mockResolvedValue(undefined);
const noop = vi.fn();
const asyncNoop = vi.fn().mockResolvedValue(undefined);
const label = () => 'Cours';
const name = (id: string | null) => (id === 'a' ? 'ALPHA X' : 'BRAVO X');
const today = () => '2026-11-16';
const planning = {
  planner: null,
  feedbackFor: null,
  scheduleOpen: false,
  exportFor: null,
} as unknown as ClubSessionPlanning;
const settings = { name: 'Club', stripCount: 2 };
const remote = { active: false, url: null, strips: 0 };

describe('clubSessions (#2200)', () => {
  it('LiveBout : valide le score saisi', () => {
    const onFinish = vi.fn();
    render(<LiveBout bout={bout} name={name} onFinish={onFinish} onCancel={noop} />);
    expect(screen.getByText('ALPHA X')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Terminer' }));
    expect(onFinish).toHaveBeenCalledWith(3, 5);
  });

  it('FreeStrip : menus des deux tireurs', () => {
    render(<FreeStrip candidates={members} strip={1} onLaunch={noop} />);
    expect(screen.getAllByRole('combobox')).toHaveLength(2);
  });

  it('OpenedSessionsSection : affiche une séance ouverte, rien sans séance', () => {
    const showSession = vi.fn();
    const { container, rerender } = render(
      <OpenedSessionsSection opened={[session]} sessionLabel={label} showSession={showSession} />
    );
    fireEvent.click(container.querySelector('.club-actions button') as HTMLButtonElement);
    expect(showSession).toHaveBeenCalledWith('s1');
    rerender(<OpenedSessionsSection opened={[]} sessionLabel={label} showSession={showSession} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('OpenSessionSection : formulaire d’ouverture', () => {
    const { container } = render(
      <OpenSessionSection
        api={api}
        run={run}
        clubId="c1"
        settings={settings}
        coaches={[]}
        dayMarks={{}}
        today={today}
        openDate="2026-11-16"
        setOpenDate={noop}
        label="Soir"
        setLabel={noop}
        openWeapons={[]}
        setWeaponChoice={noop}
        openRange={{}}
        setOpenRange={noop}
        openCoachIds={[]}
        setOpenCoachIds={noop}
        showSession={noop}
      />
    );
    expect(screen.getByDisplayValue('Soir')).toBeInTheDocument();
    fireEvent.click(container.querySelector('[data-tour="club-open-session"]') as Element);
    expect(run).toHaveBeenCalled();
  });

  it('PlannedSessionsSection : liste les séances prévues', () => {
    render(
      <PlannedSessionsSection
        api={api}
        run={run}
        future={[{ ...session, status: 'planned' }]}
        listCategory=""
        setListCategory={noop}
        planning={planning}
        sessionLabel={label}
        showSession={noop}
      />
    );
    expect(screen.getByText('2026-11-16')).toBeInTheDocument();
  });

  it('PastSessionsSection : liste les séances passées', () => {
    render(
      <PastSessionsSection
        api={api}
        run={run}
        past={[{ ...session, status: 'closed' }]}
        planning={planning}
        sessionLabel={label}
        showSession={noop}
      />
    );
    expect(screen.getByText('2026-11-16')).toBeInTheDocument();
  });

  it('ArchivedSessionsSection : supprime une séance archivée', () => {
    const removePast = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <ArchivedSessionsSection
        api={api}
        run={run}
        archived={[{ ...session, status: 'archived' }]}
        sessionLabel={label}
        removePast={removePast}
      />
    );
    const buttons = container.querySelectorAll('.club-actions button');
    fireEvent.click(buttons[buttons.length - 1]);
    expect(removePast).toHaveBeenCalled();
  });

  it('SessionModals : rien tant qu’aucune modale n’est demandée', () => {
    const { container } = render(
      <SessionModals
        clubId="c1"
        settings={settings}
        sessions={[session]}
        members={members}
        coaches={[]}
        dayMarks={{}}
        today={today}
        planning={planning}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('SessionHeader : actions de la séance affichée', () => {
    const setScanOpen = vi.fn();
    const { container } = render(
      <SessionHeader
        api={api}
        run={run}
        current={session}
        sessions={[session]}
        opened={[session]}
        live={[]}
        present={new Set(['a'])}
        switchTo=""
        setSwitchTo={noop}
        coachText={() => ''}
        sessionLabel={label}
        showSession={noop}
        setScanOpen={setScanOpen}
        setAttendanceOpen={noop}
        setListMode={noop}
        setFeedbackFor={noop}
      />
    );
    fireEvent.click(container.querySelector('[data-tour="club-scan"]') as Element);
    expect(setScanOpen).toHaveBeenCalledWith(true);
  });

  it('RemoteSection : démarre la saisie distante', () => {
    const startRemote = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <RemoteSection
        remote={remote}
        remoteBusy={false}
        remoteCfg={{} as React.ComponentProps<typeof RemoteSection>['remoteCfg']}
        arenaPassword=""
        remoteSettingsOpen={false}
        interfaces={[]}
        setRemoteSettingsOpen={noop}
        setQrOpen={noop}
        saveRemoteSettings={asyncNoop}
        startRemote={startRemote}
        stopRemote={asyncNoop}
      />
    );
    fireEvent.click(container.querySelector('[data-tour="club-remote"]') as Element);
    expect(startRemote).toHaveBeenCalled();
  });

  it('StripsSection : une ligne par piste', () => {
    const { container } = render(
      <StripsSection
        api={api}
        run={run}
        current={session}
        members={members}
        candidates={members}
        live={[bout]}
        strips={[1, 2]}
        remote={remote}
        boutWeaponChoice=""
        setBoutWeaponChoice={noop}
        poolQueue={[]}
        setPoolQueue={noop}
        setPoolOpen={noop}
        setLinksStrip={noop}
        name={name}
        pushToTablet={asyncNoop}
      />
    );
    expect(container.querySelectorAll('.club-strip')).toHaveLength(2);
    expect(container.querySelector('.club-bout-live')).toBeInTheDocument();
    expect(container.querySelector('.club-bout-free')).toBeInTheDocument();
  });

  it('ResultsSection : combats terminés', () => {
    render(<ResultsSection api={api} run={run} finished={[bout]} name={name} />);
    expect(screen.getByText('3 – 5')).toBeInTheDocument();
  });

  it('CurrentSessionModals : ouvre le pointage à la demande', () => {
    const props = {
      api,
      run,
      load,
      current: session,
      settings,
      members,
      candidates: members,
      strips: [1, 2],
      remote,
      setAttendanceOpen: noop,
      poolOpen: false,
      setPoolOpen: noop,
      setPoolQueue: noop,
      scanOpen: false,
      setScanOpen: noop,
      linksStrip: null,
      setLinksStrip: noop,
      qrOpen: false,
      setQrOpen: noop,
      pushToTablet: asyncNoop,
    };
    const { container, rerender } = render(
      <CurrentSessionModals {...props} attendanceOpen={false} />
    );
    expect(container).toBeEmptyDOMElement();
    rerender(<CurrentSessionModals {...props} attendanceOpen />);
    expect(document.body).toHaveTextContent('ALPHA');
  });
});
