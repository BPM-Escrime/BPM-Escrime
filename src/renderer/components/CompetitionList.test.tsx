// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import CompetitionList from './CompetitionList';
import { readTourFlag, writeTourFlag } from './guidedTourFlags';
import { Category, Competition, Gender, Weapon } from '../../shared/types';
import { stationElectron } from '../testUtils/stationBridge';

vi.mock('../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock('./ConfirmDialog', () => ({ useConfirm: () => ({ confirm: vi.fn(async () => true) }) }));

describe('CompetitionList (accueil vide)', () => {
  beforeEach(() => localStorage.clear());

  it('propose de créer une compétition avec le parcours guidé', () => {
    writeTourFlag('done');
    const onNew = vi.fn();
    render(
      <CompetitionList
        competitions={[]}
        isLoading={false}
        onSelect={() => {}}
        onDelete={() => {}}
        onNewCompetition={onNew}
      />
    );
    fireEvent.click(screen.getByText('competitionList.guided_start'));
    expect(readTourFlag()).toBe('active');
    expect(onNew).toHaveBeenCalledTimes(1);
  });
});

describe('CompetitionList (export accueil)', () => {
  const comp = (id: string, title: string) =>
    ({
      id,
      title,
      date: '2026-01-01',
      weapon: Weapon.EPEE,
      category: Category.SENIOR,
      gender: Gender.MALE,
      fencers: [],
      color: '#3B5BDB',
    }) as unknown as Competition;

  it('pas de bouton Exporter global : export par carte uniquement (#1651)', () => {
    render(
      <CompetitionList
        competitions={[comp('c1', 'Alpha')]}
        isLoading={false}
        onSelect={() => {}}
        onDelete={() => {}}
        onNewCompetition={() => {}}
        onExport={() => {}}
      />
    );
    expect(screen.queryByText('competitionList.export')).toBeNull();
  });

  it('pas de bouton Exporter sans compétition', () => {
    render(
      <CompetitionList
        competitions={[]}
        isLoading={false}
        onSelect={() => {}}
        onDelete={() => {}}
        onNewCompetition={() => {}}
        onExport={() => {}}
      />
    );
    expect(screen.queryByText('competitionList.export')).toBeNull();
  });
});

describe('CompetitionList (filtres et tri #1534)', () => {
  beforeEach(() => localStorage.clear());
  const mk = (id: string, title: string, weapon: Weapon, date: string) =>
    ({
      id,
      title,
      date,
      weapon,
      category: Category.SENIOR,
      gender: Gender.MALE,
      status: 'draft',
      fencers: [],
      color: '#3B5BDB',
    }) as unknown as Competition;
  const renderList = () =>
    render(
      <CompetitionList
        competitions={[
          mk('a', 'Alpha', Weapon.EPEE, '2026-01-01'),
          mk('b', 'Bravo', Weapon.FOIL, '2026-03-01'),
        ]}
        isLoading={false}
        onSelect={() => {}}
        onDelete={() => {}}
        onNewCompetition={() => {}}
      />
    );

  it('filtre par arme avec une puce, puis réinitialise', () => {
    renderList();
    fireEvent.click(screen.getByRole('button', { name: 'weapons.foil' }));
    expect(screen.queryByText('Alpha')).toBeNull();
    expect(screen.getByText('Bravo')).toBeTruthy();
    fireEvent.click(screen.getByText('competitionList.filters_reset'));
    expect(screen.getByText('Alpha')).toBeTruthy();
  });

  it('trie par nom et mémorise la préférence', () => {
    renderList();
    fireEvent.change(screen.getByLabelText('competitionList.sort_aria'), {
      target: { value: 'name_asc' },
    });
    const titles = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent);
    expect(titles).toEqual(['Alpha', 'Bravo']);
    expect(localStorage.getItem('bellepoule-competition-sort')).toBe('name_asc');
  });
});

describe('CompetitionList (récentes #1534)', () => {
  beforeEach(() => localStorage.clear());
  const many = ['a', 'b', 'c', 'd', 'e', 'f'].map(
    id =>
      ({
        id,
        title: `Comp ${id}`,
        date: '2026-01-01',
        weapon: Weapon.EPEE,
        category: Category.SENIOR,
        gender: Gender.MALE,
        status: 'draft',
        fencers: [],
        color: '#3B5BDB',
      }) as unknown as Competition
  );
  const list = (onSelect: () => void) => (
    <CompetitionList
      competitions={many}
      isLoading={false}
      onSelect={onSelect}
      onDelete={() => {}}
      onNewCompetition={() => {}}
    />
  );

  it('affiche la section après une ouverture, et mémorise l’identifiant', () => {
    const onSelect = vi.fn();
    const { rerender } = render(list(onSelect));
    expect(screen.queryByLabelText('competitionList.recent_title')).toBeNull();
    fireEvent.click(screen.getByText('Comp c'));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(JSON.parse(localStorage.getItem('bellepoule-competition-recent') ?? '[]')).toEqual([
      'c',
    ]);
    rerender(list(onSelect));
    expect(screen.getByLabelText('competitionList.recent_title')).toBeTruthy();
  });

  it('épingler une carte la place dans la section', () => {
    render(list(() => {}));
    fireEvent.click(screen.getAllByRole('button', { name: 'competitionList.pin' })[1]);
    const section = screen.getByLabelText('competitionList.recent_title');
    expect(section.textContent).toContain('Comp b');
  });
});

describe('CompetitionList (journées, horaires, arme #2699)', () => {
  const mk = (id: string, title: string, weapon: Weapon, schedule?: Record<string, string>) =>
    ({
      id,
      title,
      date: '2026-03-14',
      weapon,
      category: Category.SENIOR,
      gender: Gender.MALE,
      status: 'draft',
      fencers: [],
      color: '#EF4444',
      ...(schedule ? { settings: { schedule } } : {}),
    }) as unknown as Competition;
  const competitions = [
    mk('a', 'Alpha', Weapon.EPEE, { checkIn: '08:30', start: '09:00' }),
    mk('b', 'Bravo', Weapon.FOIL),
    mk('x', 'Xray', Weapon.SABRE),
  ];
  const renderList = (onOpenDay?: (day: { id: string; name: string }) => void) =>
    render(
      <CompetitionList
        competitions={competitions}
        isLoading={false}
        onSelect={() => {}}
        onDelete={() => {}}
        onNewCompetition={() => {}}
        onOpenDay={onOpenDay}
      />
    );

  beforeEach(() => {
    localStorage.clear();
    (window as unknown as { electronAPI: unknown }).electronAPI = stationElectron({
      eventDay: {
        list: vi.fn().mockResolvedValue([
          {
            id: 'd1',
            name: 'Open de Nantes',
            date: '2026-03-14',
            stripCount: 8,
            competitionIds: ['a', 'b'],
          },
        ]),
      },
    });
  });
  afterEach(() => {
    delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  });

  it('regroupe par journée, puis « Hors journée », et mémorise le choix', async () => {
    renderList();
    const toggle = await screen.findByRole('button', { name: /competitionList.group_by_day/ });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    const day = screen.getByRole('region', { name: 'Open de Nantes' });
    expect(within(day).getByText('Alpha')).toBeTruthy();
    expect(within(day).getByText('Bravo')).toBeTruthy();
    const outside = screen.getByRole('region', { name: 'competitionList.group_outside' });
    expect(within(outside).getByText('Xray')).toBeTruthy();
    expect(localStorage.getItem('bellepoule-competition-group-by-day')).toBe('1');
  });

  it('en-tête d’une journée : ouvre son onglet Salle (ADR-0067)', async () => {
    const onOpenDay = vi.fn();
    renderList(onOpenDay);
    fireEvent.click(await screen.findByRole('button', { name: /competitionList.group_by_day/ }));
    const day = screen.getByRole('region', { name: 'Open de Nantes' });
    fireEvent.click(within(day).getByRole('button', { name: /dayRoom.open/ }));
    expect(onOpenDay).toHaveBeenCalledWith({ id: 'd1', name: 'Open de Nantes' });
    const outside = screen.getByRole('region', { name: 'competitionList.group_outside' });
    expect(within(outside).queryByRole('button', { name: /dayRoom.open/ })).toBeNull();
  });

  it('sans journée contenant une épreuve affichée : pas de bascule', async () => {
    renderList();
    await screen.findByRole('button', { name: /competitionList.group_by_day/ });
    fireEvent.click(screen.getByRole('button', { name: 'weapons.sabre' }));
    expect(screen.queryByRole('button', { name: /competitionList.group_by_day/ })).toBeNull();
  });

  it('carte : couleur et nom de l’arme, horaires de l’épreuve', () => {
    renderList();
    const card = screen.getByText('Alpha').closest('.competition-card') as HTMLElement;
    expect(card.className).toContain('comp-weapon-E');
    expect(card.querySelector('.comp-pill-weapon')?.textContent).toBe('weapons.epee');
    expect(card.querySelector('.comp-card-schedule')?.textContent).toBe(
      'federalImport.check_in 08:30 · federalImport.start 09:00'
    );
    const bravo = screen.getByText('Bravo').closest('.competition-card') as HTMLElement;
    expect(bravo.className).toContain('comp-weapon-F');
    expect(bravo.querySelector('.comp-card-schedule')).toBeNull();
  });
});
