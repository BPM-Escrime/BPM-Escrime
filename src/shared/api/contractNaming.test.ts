/**
 * Garde-fou du nommage du contrat (docs/adr/0008-nommage-contrat.md).
 * Une nouvelle opération qui ne suit pas la règle fait échouer la CI : corriger le nom,
 * ou écrire une ADR qui change la règle.
 */
import { describe, expect, it } from 'vitest';
import { contract } from './contract';
import { STATION_PERMISSIONS } from './contractDef';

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
    permission: string;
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

/** Droits du multi-poste (docs/adr/0029) : saisie, pointage et structure découpés */
describe('droits du contrat (ADR-0029)', () => {
  const byRight = (right: string) =>
    ops
      .filter(([, d]) => d.permission === right)
      .map(([n]) => n)
      .sort();

  it('pointage : checkin:write', () => {
    expect(byRight('checkin:write')).toEqual(['checkIn', 'checkInByMemberCard']);
  });

  it('structure de l’épreuve : structure:write, classée consciemment', () => {
    expect(byRight('structure:write')).toEqual(
      [
        'addPoolFencer',
        'adjustRanking',
        'clearTableau',
        'closePoolRound',
        'closeTableauStage',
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

  it('score:write ne garde que la saisie de la piste', () => {
    expect(byRight('score:write')).toEqual(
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
      ].sort()
    );
  });

  it('saisie, pointage et structure visent toujours une épreuve (competitionId)', () => {
    const bad = ops
      .filter(([, d]) => ['score:write', 'checkin:write', 'structure:write'].includes(d.permission))
      .filter(([, d]) => !hasCompetitionId(d))
      .map(([n]) => n);
    expect(bad).toEqual([]);
  });

  it('droit d’épreuve sans competitionId : lecture, ou commande de la journée', () => {
    const bad = ops
      .filter(([, d]) => !STATION_PERMISSIONS.has(d.permission as never))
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
