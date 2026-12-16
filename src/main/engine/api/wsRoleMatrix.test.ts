/**
 * Non-régression de la matrice des rôles système (ADR-0054 § 2) : pour chaque rôle, le socket
 * d'un compte décide comme avant la bascule vers les permissions (ROLE_RIGHTS, ADR-0029).
 * Trois exceptions à l'ancienne matrice, écrites dans l'ADR-0054 § 2 : `score:correct_finished` (§ 1),
 * l'inscription des tireurs, sans bail (ADR-0029 amendée le 2026-12-15) et le Mode Club (`club:*`,
 * porté par `admin`, `dayDirector` et `clubManager`, ce dernier sans « avant »). Résultats attendus : ok, lease_required (bail exigé, lease null), denied (refus).
 */
import { describe, expect, it } from 'vitest';
import { wsAccountRefusal } from './wsAdapter';
import type { StationAccount, StationRole } from '../../../shared/domain/stations/roles';
import { isLeasedPermission } from '../../../shared/domain/stations/permissions';

type Outcome = 'ok' | 'lease_required' | 'denied';

const SESSION = 'poste';
const ROLES: StationRole[] = [
  'admin',
  'dayDirector',
  'competitionDirector',
  'assistant',
  'checkIn',
  'clubManager',
  'referee',
  'public',
];

const account = (role: StationRole): StationAccount => ({
  id: `compte-${role}`,
  role,
  competitionIds: [],
  ...(role === 'referee' ? { arena: 1 } : {}),
});

const outcome = (name: string, input: unknown, role: StationRole): Outcome => {
  const err = wsAccountRefusal(name, input, account(role), SESSION);
  if (err === null) return 'ok';
  return err.code === 'lease_required' ? 'lease_required' : 'denied';
};

/** Attendu par rôle, dans l'ordre ROLES : admin, dayDirector, competitionDirector, assistant, checkIn, clubManager, referee, public */
const CASES: [string, unknown, Outcome[]][] = [
  ['listFencers', { competitionId: 'c1' }, ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok']],
  [
    'checkIn',
    { competitionId: 'c1' },
    ['ok', 'ok', 'ok', 'ok', 'ok', 'denied', 'denied', 'denied'],
  ],
  [
    'recordScore',
    { competitionId: 'c1' },
    ['ok', 'ok', 'ok', 'ok', 'denied', 'denied', 'denied', 'denied'],
  ],
  [
    'generatePools',
    { competitionId: 'c1' },
    [
      'lease_required',
      'lease_required',
      'lease_required',
      'denied',
      'denied',
      'denied',
      'denied',
      'denied',
    ],
  ],
  // Inscription des tireurs : une saisie, sans bail (ADR-0029 amendée le 2026-12-15)
  [
    'registerFencers',
    { competitionId: 'c1' },
    ['ok', 'ok', 'ok', 'denied', 'denied', 'denied', 'denied', 'denied'],
  ],
  // Mode Club : permissions de la journée (ADR-0054 § 1)
  [
    'getClub',
    { clubId: 'club1' },
    ['ok', 'ok', 'denied', 'denied', 'denied', 'ok', 'denied', 'denied'],
  ],
  [
    'createCompetition',
    {},
    ['ok', 'ok', 'denied', 'denied', 'denied', 'denied', 'denied', 'denied'],
  ],
];

describe('matrice des rôles système sur le socket d’un compte (ADR-0054 § 2)', () => {
  it.each(CASES)('%s', (name, input, expected) => {
    expect(ROLES.map(role => outcome(name, input, role))).toEqual(expected);
  });
});

describe('bail : permissions d’orchestration (ADR-0054 § 3)', () => {
  it.each([
    ['pools:draw', true],
    ['tableau:generate', true],
    ['ranking:adjust', true],
    ['competition:rename', true],
    ['formula:edit', true],
    ['fencers:create', false],
    ['fencers:update', false],
    ['fencers:withdraw', false],
    ['referees:assign', true],
    ['score:write_pool', false],
    ['checkin:write', false],
    ['competition:read', false],
  ] as const)('%s exige le bail : %s', (permission, leased) => {
    expect(isLeasedPermission(permission)).toBe(leased);
  });
});
