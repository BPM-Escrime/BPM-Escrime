/**
 * BPM - Escrime - Empreintes et état d'impression (#2603, docs/adr/0064)
 * Licensed under GPL-3.0
 */
import { describe, expect, it } from 'vitest';
import {
  poolSheetDocument,
  poolSheetFingerprint,
  tableauMatchSheetDocument,
  tableauTreeDocument,
  tableauMatchSheetFingerprint,
  tableauTreeFingerprint,
  type PoolSheetSource,
  type TableauMatchSheetSource,
  type TableauTreeMatchSource,
} from './printFingerprint';
import { documentPrintStatus, indexPrints, summarizePrints, type PrintRecord } from './printStatus';

const f = (id: string) => ({ id });
const pool = (over: Partial<PoolSheetSource> = {}): PoolSheetSource => ({
  id: 'p1',
  number: 1,
  fencers: [f('a'), f('b'), f('c')],
  matches: [
    { number: 1, fencerA: f('a'), fencerB: f('b') },
    { number: 2, fencerA: f('b'), fencerB: f('c') },
    { number: 3, fencerA: f('a'), fencerB: f('c') },
  ],
  referees: [f('r1')],
  strip: 3,
  ...over,
});

const match = (over: Partial<TableauTreeMatchSource> = {}): TableauTreeMatchSource => ({
  id: 'm1',
  round: 16,
  position: 1,
  fencerA: f('a'),
  fencerB: f('b'),
  arena: 2,
  referee: f('r1'),
  code: 'T16-1',
  scoreA: null,
  scoreB: null,
  winner: null,
  ...over,
});

describe('empreinte de la feuille de poule', () => {
  it('stable pour une même poule, ordre de la liste des matchs indifférent', () => {
    const p = pool();
    expect(poolSheetFingerprint(p)).toBe(poolSheetFingerprint(pool()));
    expect(poolSheetFingerprint({ ...p, matches: [...p.matches].reverse() })).toBe(
      poolSheetFingerprint(p)
    );
  });

  it('change quand la poule est rejouée (nouvel identifiant) ou modifiée', () => {
    const base = poolSheetFingerprint(pool());
    expect(poolSheetFingerprint(pool({ id: 'p1-bis' }))).not.toBe(base);
    expect(poolSheetFingerprint(pool({ fencers: [f('a'), f('c'), f('b')] }))).not.toBe(base);
    expect(poolSheetFingerprint(pool({ referees: [f('r2')] }))).not.toBe(base);
    expect(poolSheetFingerprint(pool({ strip: 4 }))).not.toBe(base);
  });

  it('poule dédoublée : ses pistes comptent, une poule sur une piste garde son empreinte (ADR-0074)', () => {
    const base = poolSheetFingerprint(pool());
    expect(poolSheetFingerprint(pool({ strips: [3] }))).toBe(base);
    const split = poolSheetFingerprint(pool({ strips: [3, 4] }));
    expect(split).not.toBe(base);
    // Mêmes nombre de pistes et piste de tête, autre seconde piste (assignMatches, §4)
    expect(poolSheetFingerprint(pool({ strips: [3, 5] }))).not.toBe(split);
  });

  it('ignore les scores saisis après coup : la feuille imprimée reste à jour', () => {
    const p = pool();
    const scored = {
      ...p,
      matches: p.matches.map(m => ({ ...m, scoreA: 5, scoreB: 3, status: 'finished' })),
    } as PoolSheetSource;
    expect(poolSheetFingerprint(scored)).toBe(poolSheetFingerprint(p));
  });

  it('ignore les aides au remplissage : le score maximum (cases de touches) est hors empreinte', () => {
    const p = pool();
    const withMax = (maxScore: number) =>
      ({ ...p, matches: p.matches.map(m => ({ ...m, maxScore })) }) as PoolSheetSource;
    expect(poolSheetFingerprint(withMax(3))).toBe(poolSheetFingerprint(p));
    expect(poolSheetFingerprint(withMax(5))).toBe(poolSheetFingerprint(withMax(3)));
  });

  it('piste imprimée : celle de la feuille quand elle diffère de la piste de la poule', () => {
    const p = pool({ strip: 3 });
    expect(poolSheetDocument(p, 3)).toEqual(poolSheetDocument(p));
    expect(poolSheetDocument(p, null)).toEqual(poolSheetDocument(p));
    expect(poolSheetDocument(p, 5).fingerprint).not.toBe(poolSheetDocument(p).fingerprint);
    expect(poolSheetDocument(p, 5)).toEqual(poolSheetDocument(pool({ strip: 5 })));
  });

  it('ordre des matchs de la feuille : un autre ordre change l’empreinte', () => {
    const p = pool();
    const swapped = p.matches.map(m =>
      m.number === 1 ? { ...m, number: 2 } : m.number === 2 ? { ...m, number: 1 } : m
    );
    expect(poolSheetFingerprint({ ...p, matches: swapped })).not.toBe(poolSheetFingerprint(p));
  });

  it('chaîne opaque en base 36 : aucun nom, aucune donnée personnelle', () => {
    const named = pool({
      fencers: [
        { id: 'a', lastName: 'DUPONT', firstName: 'Jean' } as { id: string },
        f('b'),
        f('c'),
      ],
    });
    const fp = poolSheetFingerprint(named);
    expect(fp).toMatch(/^[0-9a-z]+$/);
    expect(fp).toBe(poolSheetFingerprint(pool()));
    expect(fp).not.toMatch(/dupont|jean/i);
    expect(tableauMatchSheetFingerprint(match())).toMatch(/^[0-9a-z]+$/);
    expect(tableauTreeFingerprint([match()])).toMatch(/^[0-9a-z]+$/);
  });

  it('référence du document : clé = poule', () => {
    expect(poolSheetDocument(pool())).toEqual({
      kind: 'poolSheet',
      key: 'p1',
      fingerprint: poolSheetFingerprint(pool()),
    });
  });
});

describe('empreinte de la feuille de match', () => {
  it('ignore scores et arbitre (laissé en blanc), suit tireurs, piste et code', () => {
    const base = tableauMatchSheetFingerprint(match());
    expect(tableauMatchSheetFingerprint(match({ scoreA: 15, scoreB: 3, winner: f('a') }))).toBe(
      base
    );
    expect(tableauMatchSheetFingerprint(match({ referee: f('r2') }))).toBe(base);
    expect(tableauMatchSheetFingerprint(match({ fencerB: null }))).not.toBe(base);
    expect(tableauMatchSheetFingerprint(match({ arena: 5 }))).not.toBe(base);
    expect(tableauMatchSheetFingerprint(match({ code: 'T16-2' }))).not.toBe(base);
  });

  it('ignore les aides au remplissage : le score maximum (cases de touches) est hors empreinte', () => {
    const withMax = (maxScore: number) => ({ ...match(), maxScore }) as TableauMatchSheetSource;
    expect(tableauMatchSheetFingerprint(withMax(15))).toBe(tableauMatchSheetFingerprint(match()));
    expect(tableauMatchSheetFingerprint(withMax(10))).toBe(
      tableauMatchSheetFingerprint(withMax(15))
    );
  });

  it('suit le tour et la place imprimés', () => {
    const base = tableauMatchSheetFingerprint(match());
    expect(tableauMatchSheetFingerprint(match({ round: 8 }))).not.toBe(base);
    expect(tableauMatchSheetFingerprint(match({ position: 2 }))).not.toBe(base);
  });

  it('référence du document : clé = match', () => {
    expect(tableauMatchSheetDocument(match())).toEqual({
      kind: 'tableauMatchSheet',
      key: 'm1',
      fingerprint: tableauMatchSheetFingerprint(match()),
    });
  });

  it('match du tour suivant : tireur arrivé = feuille nouvelle', () => {
    expect(tableauMatchSheetDocument(match({ fencerB: null })).fingerprint).not.toBe(
      tableauMatchSheetDocument(match()).fingerprint
    );
  });
});

describe('empreinte de l’arbre', () => {
  it('suit les résultats et les tableaux de classement', () => {
    const base = tableauTreeFingerprint([match()]);
    expect(tableauTreeFingerprint([match({ scoreA: 15, scoreB: 3, winner: f('a') })])).not.toBe(
      base
    );
    expect(
      tableauTreeFingerprint([match()], [{ id: 'cons-5', matches: [match({ id: 'c1' })] }])
    ).not.toBe(base);
  });

  it('suit l’arbitre affiché dans l’arbre', () => {
    expect(tableauTreeDocument('main', [match({ referee: f('r2') })]).fingerprint).not.toBe(
      tableauTreeDocument('main', [match()]).fingerprint
    );
  });

  it('référence du document : clé = tableau (main ou groupe)', () => {
    const main = tableauTreeDocument('main', [match()]);
    expect(main).toMatchObject({ kind: 'tableauTree', key: 'main' });
    expect(main.fingerprint).toBe(tableauTreeFingerprint([match()]));
    expect(tableauTreeDocument('F', [match()]).key).toBe('F');
  });

  it('ordre des matchs indifférent', () => {
    const a = match();
    const b = match({ id: 'm2', position: 2 });
    expect(tableauTreeFingerprint([a, b])).toBe(tableauTreeFingerprint([b, a]));
  });
});

// Heure annoncée par le plan publié (docs/adr/0064 amendée, docs/adr/0079 §9) : dans l'empreinte
// seulement quand une version est publiée ; sans elle, les empreintes déjà stockées ne bougent pas
describe('empreinte et heure annoncée (docs/adr/0079 §9)', () => {
  const at = (hhmm: string) => `2026-12-15T${hhmm}:00.000Z`;

  it('feuille de poule : sans heure annoncée, empreinte inchangée (stockées intactes)', () => {
    const base = poolSheetFingerprint(pool());
    expect(poolSheetFingerprint(pool({ announcedStart: null }))).toBe(base);
    expect(poolSheetFingerprint(pool({ announcedStart: undefined }))).toBe(base);
    expect(poolSheetDocument(pool(), undefined, null).fingerprint).toBe(base);
  });

  it('feuille de poule : l’heure annoncée change l’empreinte, et sa republication aussi', () => {
    const base = poolSheetFingerprint(pool());
    const first = poolSheetFingerprint(pool({ announcedStart: at('09:00') }));
    expect(first).not.toBe(base);
    expect(poolSheetFingerprint(pool({ announcedStart: at('09:00') }))).toBe(first);
    expect(poolSheetFingerprint(pool({ announcedStart: at('09:30') }))).not.toBe(first);
    // Troisième paramètre du document = champ de la source
    expect(poolSheetDocument(pool(), null, at('09:00')).fingerprint).toBe(first);
  });

  it('feuille de poule : republication qui déplace la poule = « à réimprimer »', () => {
    const printed: PrintRecord[] = [
      {
        ...poolSheetDocument(pool(), null, at('09:00')),
        output: 'print',
        at: '2026-12-15T07:00:00Z',
        author: null,
        source: 'local',
      },
    ];
    const index = indexPrints(printed);
    expect(documentPrintStatus(poolSheetDocument(pool(), null, at('09:00')), index).state).toBe(
      'printed'
    );
    expect(documentPrintStatus(poolSheetDocument(pool(), null, at('09:30')), index).state).toBe(
      'modified'
    );
  });

  it('feuille de match : sans heure annoncée inchangée ; avec, suit l’heure du tour', () => {
    const base = tableauMatchSheetFingerprint(match());
    expect(tableauMatchSheetFingerprint(match({ announcedStart: null }))).toBe(base);
    const first = tableauMatchSheetFingerprint(match({ announcedStart: at('14:00') }));
    expect(first).not.toBe(base);
    expect(tableauMatchSheetFingerprint(match({ announcedStart: at('14:15') }))).not.toBe(first);
    expect(tableauMatchSheetDocument(match({ announcedStart: at('14:00') })).fingerprint).toBe(
      first
    );
  });

  it('arbre : sans heure annoncée inchangé ; l’heure d’un tour change l’empreinte', () => {
    const base = tableauTreeFingerprint([match()]);
    expect(tableauTreeFingerprint([match({ announcedStart: null })])).toBe(base);
    const first = tableauTreeFingerprint([match({ announcedStart: at('14:00') })]);
    expect(first).not.toBe(base);
    expect(tableauTreeFingerprint([match({ announcedStart: at('14:30') })])).not.toBe(first);
    expect(tableauTreeDocument('main', [match({ announcedStart: at('14:00') })]).fingerprint).toBe(
      first
    );
  });

  it('empreinte toujours opaque : aucun instant lisible', () => {
    expect(poolSheetFingerprint(pool({ announcedStart: at('09:00') }))).toMatch(/^[0-9a-z]+$/);
    expect(tableauMatchSheetFingerprint(match({ announcedStart: at('09:00') }))).toMatch(
      /^[0-9a-z]+$/
    );
  });
});

describe('état d’impression', () => {
  const doc = { kind: 'poolSheet' as const, key: 'p1', fingerprint: 'v2' };
  const rec = (
    fingerprint: string,
    at: string,
    output: 'print' | 'pdf' = 'print'
  ): PrintRecord => ({
    kind: 'poolSheet',
    key: 'p1',
    fingerprint,
    output,
    at,
  });

  it('nouveau, imprimé, modifié', () => {
    expect(documentPrintStatus(doc, indexPrints([])).state).toBe('new');
    expect(documentPrintStatus(doc, indexPrints([rec('v2', '2026-12-09T08:00:00Z')])).state).toBe(
      'printed'
    );
    const modified = documentPrintStatus(doc, indexPrints([rec('v1', '2026-12-09T08:00:00Z')]));
    expect(modified.state).toBe('modified');
    expect(modified.last?.fingerprint).toBe('v1');
  });

  it('revenu au contenu imprimé : de nouveau imprimé, dernière impression rendue', () => {
    const s = documentPrintStatus(
      doc,
      indexPrints([
        rec('v2', '2026-12-09T08:00:00Z'),
        rec('v1', '2026-12-09T09:00:00Z'),
        rec('v2', '2026-12-09T10:00:00Z', 'pdf'),
      ])
    );
    expect(s.state).toBe('printed');
    expect(s.last?.at).toBe('2026-12-09T10:00:00Z');
  });

  it('synthèse : modifié l’emporte sur nouveau, nouveau sur imprimé', () => {
    const docs = [doc, { ...doc, key: 'p2' }];
    const printed = rec('v2', '2026-12-09T08:00:00Z');
    expect(summarizePrints([], indexPrints([])).state).toBeNull();
    expect(summarizePrints(docs, indexPrints([printed])).state).toBe('new');
    expect(summarizePrints(docs, indexPrints([printed, { ...printed, key: 'p2' }])).state).toBe(
      'printed'
    );
    const s = summarizePrints(
      docs,
      indexPrints([printed, { ...printed, key: 'p2', fingerprint: 'v1' }])
    );
    expect(s).toMatchObject({ state: 'modified', printed: 1, modified: 1, fresh: 0, total: 2 });
  });
});
