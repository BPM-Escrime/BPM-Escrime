/**
 * Garde-fou du nommage du contrat (docs/adr/0008-nommage-contrat.md).
 * Une nouvelle opération qui ne suit pas la règle fait échouer la CI : corriger le nom,
 * ou écrire une ADR qui change la règle.
 */
import { describe, expect, it } from 'vitest';
import { contract } from './contract';
import {
  GROUPE_COMPETITION,
  GROUPE_SAISIE,
  operationPermissions,
  STATION_PERMISSIONS,
} from './contractDef';
import { PERMISSION_IDS } from '../domain/stations/permissions';
import { LEGACY_RIGHTS } from './contractLegacy';

const CAMEL = /^[a-z][a-zA-Z0-9]*$/;
const SNAKE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

/** Noms d'outils MCP antérieurs au contrat, conservés pour les agents existants (docs/API_CONTRACT.md) */
const MCP_LEGACY_NAMES: Record<string, string> = {
  generateTableau: 'build_bracket',
};

const toSnake = (name: string) => name.replace(/[A-Z]/g, c => `_${c.toLowerCase()}`);

const ops = Object.entries(contract) as [
  string,
  {
    kind: 'command' | 'query' | 'subscription';
    permissions: readonly (string | readonly string[])[];
    input: { shape?: Record<string, unknown> };
    mcp?: { name: string };
  },
][];

const hasCompetitionId = (d: (typeof ops)[number][1]) => 'competitionId' in (d.input.shape ?? {});

describe('nommage du contrat (ADR-0008)', () => {
  it.each(ops)('%s est en camelCase', name => {
    expect(name).toMatch(CAMEL);
  });

  it('une commande est un verbe + objet, sans préfixe de lecture ou d’abonnement', () => {
    const bad = ops
      .filter(([n, d]) => d.kind === 'command' && /^(get|list|on)[A-Z]/.test(n))
      .map(([n]) => n);
    expect(bad).toEqual([]);
  });

  it('une requête commence par get (un objet) ou list (une collection)', () => {
    const bad = ops
      .filter(([n, d]) => d.kind === 'query' && !/^(get|list)[A-Z]/.test(n))
      .map(([n]) => n);
    expect(bad).toEqual([]);
  });

  it('un abonnement commence par on', () => {
    const bad = ops
      .filter(([n, d]) => d.kind === 'subscription' && !/^on[A-Z]/.test(n))
      .map(([n]) => n);
    expect(bad).toEqual([]);
  });

  it('un outil MCP porte le nom de l’opération en snake_case', () => {
    const bad = ops
      .filter(([, d]) => d.mcp)
      .filter(([n, d]) => d.mcp!.name !== (MCP_LEGACY_NAMES[n] ?? toSnake(n)))
      .map(([n, d]) => `${n} → ${d.mcp!.name} (attendu ${toSnake(n)})`);
    expect(bad).toEqual([]);
  });

  it('les noms MCP hérités restent en snake_case et désignent une opération existante', () => {
    for (const [op, mcp] of Object.entries(MCP_LEGACY_NAMES)) {
      expect(contract).toHaveProperty(op);
      expect(mcp).toMatch(SNAKE);
    }
  });
});

/** Droits du multi-poste (docs/adr/0054 § 1 et § 5) : saisie, pointage et structure */
describe('droits du contrat (ADR-0054)', () => {
  const SCORE = [
    'score:write_pool',
    'score:write_tableau',
    'score:write_team',
    'score:write_sabre_laser',
  ];
  const STRUCTURE = [
    'pools:draw',
    'pools:edit_order',
    'pools:close',
    'tableau:generate',
    'tableau:edit_seeding',
    'tableau:close_round',
    'tableau:clear',
    'ranking:adjust',
  ];
  /** Opérations dont toutes les permissions (groupes OU compris) sont dans l'ensemble */
  const onlyIn = (set: readonly string[]) =>
    ops
      .filter(([, d]) => operationPermissions(d as never).every(p => set.includes(p)))
      .map(([n]) => n)
      .sort();

  it('toute permission déclarée existe dans le catalogue, et aucune liste ni aucun groupe OU n’est vide', () => {
    for (const [, d] of ops) {
      expect(d.permissions.length).toBeGreaterThan(0);
      for (const r of d.permissions) if (Array.isArray(r)) expect(r.length).toBeGreaterThan(0);
      for (const p of operationPermissions(d as never)) expect(PERMISSION_IDS).toContain(p);
    }
  });

  it('relais et cartons d’équipe : score:write_team, liste exacte (ADR-0054 § 5)', () => {
    const equipe = ops
      .filter(
        ([, d]) => JSON.stringify(operationPermissions(d as never)) === '["score:write_team"]'
      )
      .map(([n]) => n)
      .sort();
    expect(equipe).toEqual(
      [
        'cancelRelayCard',
        'cancelTeamCard',
        'giveRelayCard',
        'givePassivityCard',
        'giveTeamCard',
        'recordRelayScore',
        'reopenRelay',
        'substituteTeamFencer',
        'withdrawTeam',
      ].sort()
    );
  });

  it('opérations portant une permission pools:*, tableau:* ou ranking:adjust (directe ou dans un groupe), liste exacte', () => {
    const structure = ops
      .filter(([, d]) =>
        operationPermissions(d as never).some(p => /^(pools:|tableau:|ranking:adjust$)/.test(p))
      )
      .map(([n]) => n)
      .sort();
    expect(structure).toEqual(
      [
        'addPoolFencer',
        'adjustRanking',
        'clearTableau',
        'closePoolRound',
        'closeTableauStage',
        'createTableauSkeleton',
        'deleteTableauSkeleton',
        'endPoolWaves',
        'generateBarrage',
        'generatePools',
        'generateTableau',
        'generateTeamPools',
        'generateTeamTableau',
        'launchPoolWave',
        'listArtisticJudgeAccounts',
        'rebuildCompetitionState',
        'recordPrint',
        // Escrime artistique (docs/adr/0088) : groupe OU competition:write
        'setArtisticProfile',
        'registerArtisticPerformance',
        'importArtisticChoreography',
        'composeArtisticJury',
        'declareArtisticElements',
        // Accès des juges par code (docs/adr/0098) : la requête de statut est en lecture
        'configureArtisticJuryAccess',
        'decideArtisticPenalty',
        'decideArtisticIncident',
        'openArtisticVote',
        'reopenArtisticPerformance',
        'decideArtisticTie',
        'setArtisticRunningOrder',
        'drawArtisticRunningOrder',
        'declareArtisticChoreography',
        'changeArtisticPerformanceStatus',
        'changeArtisticPassageStatus',
        'resetPoolSignatures',
        'skipPools',
      ].sort()
    );
  });

  it('groupe OU de competition:write : composition exacte (ADR-0064, amendement du 2026-12-15)', () => {
    expect([...GROUPE_COMPETITION].sort()).toEqual(
      [
        'competition:create',
        'competition:rename',
        'competition:delete',
        'formula:edit',
        'pools:draw',
        'pools:edit_order',
        'pools:close',
        'tableau:generate',
        'tableau:edit_seeding',
        'tableau:close_round',
      ].sort()
    );
  });

  it('pointage : checkin:write', () => {
    expect(onlyIn(['checkin:write'])).toEqual(['checkIn', 'checkInByMemberCard']);
  });

  it('structure de l’épreuve (pools:*, tableau:*, ranking:adjust), classée consciemment', () => {
    expect(
      ops
        .filter(([n]) => LEGACY_RIGHTS[n] === 'structure:write')
        .map(([n]) => n)
        .sort()
    ).toEqual(
      [
        'addPoolFencer',
        'adjustRanking',
        'clearTableau',
        'closePoolRound',
        'closeTableauStage',
        'createTableauSkeleton',
        'deleteTableauSkeleton',
        'endPoolWaves',
        'generateBarrage',
        'generatePools',
        'generateTableau',
        'generateTeamPools',
        'generateTeamTableau',
        'launchPoolWave',
        'rebuildCompetitionState',
        'skipPools',
      ].sort()
    );
  });

  it('une nouvelle commande de structure (pools:*, tableau:*, ranking:adjust) se classe consciemment', () => {
    const STRUCTURE = /^(pools:|tableau:|ranking:adjust$)/;
    const attendues = new Set(
      ops.filter(([n]) => LEGACY_RIGHTS[n] === 'structure:write').map(([n]) => n)
    );
    // Permission de structure déclarée directement (hors groupe OU, ex. recordPrint)
    const decouvertes = ops
      .filter(([, d]) =>
        ((d as { permissions: readonly unknown[] }).permissions ?? []).some(
          p => typeof p === 'string' && STRUCTURE.test(p)
        )
      )
      .map(([n]) => n)
      .filter(n => !attendues.has(n));
    expect(decouvertes).toEqual([]);
  });

  it('saisie des scores : groupe OU des score:write_*, team pour les relais', () => {
    expect(onlyIn(SCORE)).toEqual(
      [
        'recordScore',
        'clearScore',
        'giveTeamCard',
        'giveRelayCard',
        'givePassivityCard',
        'cancelTeamCard',
        'cancelRelayCard',
        'withdrawTeam',
        'recordRelayScore',
        'reopenRelay',
        'substituteTeamFencer',
        'signPoolSheet',
        'signMatchSheet',
        'recordMatchEvents',
        'replaceSimulatedMatchEvents',
        // Appels du DT : saisie de la piste (docs/adr/0059 §2)
        'listDtCalls',
        'onDtCalls',
        'acknowledgeDtCall',
        // Cartons des matchs individuels (docs/adr/0104)
        'giveMatchCard',
        'cancelMatchCard',
        // Escrime artistique : bulletin du juge (docs/adr/0088)
        'submitArtisticBallot',
        'closeArtisticBallot',
        'markArtisticTime',
        'voidArtisticTimeMarks',
        'setArtisticTime',
        'reportArtisticPenalty',
        'castArtisticVote',
        'correctArtisticPenaltyReport',
      ].sort()
    );
  });

  it('saisie, pointage et structure visent toujours une épreuve (competitionId)', () => {
    const bad = ops
      .filter(([, d]) =>
        operationPermissions(d as never).every(p =>
          [...SCORE, 'checkin:write', ...STRUCTURE].includes(p)
        )
      )
      .filter(([, d]) => !hasCompetitionId(d))
      .map(([n]) => n);
    expect(bad).toEqual([]);
  });

  it('droit d’épreuve sans competitionId : lecture, ou commande de la journée', () => {
    const bad = ops
      .filter(([, d]) => !operationPermissions(d as never).every(p => STATION_PERMISSIONS.has(p)))
      // Comptes et rôles : droit station:manage_accounts, hors épreuve (ADR-0054 § 7)
      .filter(
        ([, d]) => !operationPermissions(d as never).every(p => p === 'station:manage_accounts')
      )
      .filter(([, d]) => d.kind === 'command' && !hasCompetitionId(d))
      .map(([n]) => n)
      .sort();
    expect(bad).toEqual(['createCompetition', 'resetSeason']);
  });

  it('une seule liste de droits du poste, celle des rôles', async () => {
    const { STATION_RIGHTS } = await import('../domain/stations/roles');
    expect(STATION_PERMISSIONS).toBe(STATION_RIGHTS);
  });
});

describe('répartition des commandes de structure (ADR-0029)', () => {
  it('barrage en tableau:generate, remise à l’échelle du classement en ranking:adjust', () => {
    expect(operationPermissions(contract.generateBarrage as never)).toEqual(['tableau:generate']);
    expect(operationPermissions(contract.rebuildCompetitionState as never)).toEqual([
      'ranking:adjust',
    ]);
  });

  it('poules et tableaux : chaque commande porte la permission de son domaine', () => {
    expect(operationPermissions(contract.generatePools as never)).toEqual(['pools:draw']);
    expect(operationPermissions(contract.generateTableau as never)).toEqual(['tableau:generate']);
    expect(operationPermissions(contract.skipPools as never)).toEqual(['pools:close']);
    expect(operationPermissions(contract.clearTableau as never)).toEqual(['tableau:clear']);
    // Tableau provisoire : même droit que generateTableau (ADR-0126)
    for (const op of [contract.createTableauSkeleton, contract.deleteTableauSkeleton]) {
      expect(operationPermissions(op as never)).toEqual(['tableau:generate']);
    }
  });

  it('toute commande de structure déclare seulement des permissions de structure', () => {
    const STRUCTURE_SET = [
      'pools:draw',
      'pools:edit_order',
      'pools:close',
      'tableau:generate',
      'tableau:edit_seeding',
      'tableau:close_round',
      'tableau:clear',
      'ranking:adjust',
    ];
    const bad = ops
      .filter(([n]) => LEGACY_RIGHTS[n] === 'structure:write')
      .filter(([, d]) => !operationPermissions(d as never).every(p => STRUCTURE_SET.includes(p)))
      .map(([n]) => n);
    expect(bad).toEqual([]);
  });
});

describe('composition des groupes et des opérations de configuration (ADR-0054 § 5 amendé)', () => {
  it('groupe de saisie : exactement pool, tableau et sabre laser ; relais et cartons d’équipe : team', () => {
    expect(GROUPE_SAISIE).toEqual([
      'score:write_pool',
      'score:write_tableau',
      'score:write_sabre_laser',
    ]);
    for (const n of ['giveTeamCard', 'giveRelayCard', 'recordRelayScore', 'withdrawTeam']) {
      expect(operationPermissions(contract[n as 'giveTeamCard'] as never)).toEqual([
        'score:write_team',
      ]);
    }
  });

  it('configuration de l’épreuve : competition:rename seul, division comprise', () => {
    for (const n of [
      'saveArenaPlan',
      'updateCompetitionSettings',
      'includeInSeason',
      'excludeFromSeason',
      'resetSeason',
      'setStripStart',
      'setStripAvailability',
      'configureDtView',
      'splitCompetition',
      'splitOffGroup',
    ]) {
      expect(operationPermissions(contract[n as 'saveArenaPlan'] as never)).toEqual([
        'competition:rename',
      ]);
    }
  });

  it('signatures de poule et impression : groupe OU de competition:*', () => {
    expect(contract.resetPoolSignatures.permissions).toEqual([GROUPE_COMPETITION]);
    expect(contract.recordPrint.permissions).toEqual([GROUPE_COMPETITION]);
  });
});
