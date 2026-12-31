/**
 * Schéma strict du règlement et fichier `.choreg` (docs/adr/0125 § 1 et § 7).
 */
import { describe, expect, it } from 'vitest';
import type { RulesProfile } from '../domain/artistic/rules';
import { CHOREO, CLASSICAL, KATA } from '../domain/artistic/rules/rules.fixtures';
import {
  CHOREG_MAX_BYTES,
  readChoreg,
  RulesProfileSchema,
  writeChoreg,
} from './rulesProfileSchema';

const bytes = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const file = (profile: unknown, over: object = {}) =>
  bytes({ format: 'bpm-choreg', schemaVersion: 1, profile, ...over });
const ok = (value: unknown) => RulesProfileSchema.safeParse(value).success;

/** Chaque objet du document, avec son chemin */
function objects(value: unknown, path: (string | number)[] = []): (string | number)[][] {
  if (typeof value !== 'object' || value === null) return [];
  const inner = Object.entries(value).flatMap(([k, v]) => objects(v, [...path, k]));
  return Array.isArray(value) ? inner : [path, ...inner];
}

describe('RulesProfileSchema', () => {
  it('accepte les trois modes sans rien changer au document', () => {
    for (const p of [KATA, CHOREO, CLASSICAL]) expect(RulesProfileSchema.parse(p)).toEqual(p);
  });

  it('champ inconnu refusé à tout niveau du document', () => {
    for (const p of [KATA, CHOREO, CLASSICAL]) {
      for (const path of objects(p)) {
        const copy = structuredClone(p) as unknown as Record<string, unknown>;
        const target = path.reduce<Record<string, unknown>>(
          (o, k) => o[k] as Record<string, unknown>,
          copy
        );
        target.formula2 = '2*N1+N2';
        expect(ok(copy), path.join('.')).toBe(false);
      }
    }
  });

  it('formules, agrégations et effets : listes fermées, jamais une expression', () => {
    const combination = { ...CHOREO.combination, formula: '2*n1 + n2' };
    expect(ok({ ...CHOREO, combination })).toBe(false);
    expect(ok({ ...CHOREO, units: { ...CHOREO.units, aggregation: 'eval' } })).toBe(false);
    const effect = { kind: 'script', code: 'x' };
    expect(ok({ ...CHOREO, cards: [{ ...CHOREO.cards[0], effect }] })).toBe(false);
  });

  it('invariant violé : refusé, code et élément dans le message', () => {
    const result = RulesProfileSchema.safeParse({ ...CHOREO, tieBreak: [{ kind: 'noPenalty' }] });
    expect(result.error?.issues.map(i => i.message)).toEqual(['tie_break_jury_not_last:tieBreak']);
  });

  it('identifiants utilisables comme clés, nombres bornés', () => {
    for (const id of ['constructor', '__proto__', 'a b', ''])
      expect(ok({ ...CHOREO, id }), id).toBe(false);
    const step = { ...CHOREO.formulaPenalties[0], step: 1e-300 };
    expect(ok({ ...CHOREO, cards: [], formulaPenalties: [step] })).toBe(false);
    expect(ok({ ...CHOREO, name: ' ' })).toBe(false);
  });

  it('textes bornés : libellés à 200 caractères, source à 500 (ADR-0007)', () => {
    const [card, ...cards] = CHOREO.cards;
    const labelled = (n: number) => [
      { ...CHOREO, name: 'x'.repeat(n) },
      { ...CHOREO, cards: [{ ...card, label: 'x'.repeat(n) }, ...cards] },
    ];
    for (const p of labelled(200)) expect(ok(p)).toBe(true);
    for (const p of labelled(201)) expect(ok(p)).toBe(false);
    expect(ok({ ...CHOREO, source: 'x'.repeat(500) })).toBe(true);
    expect(ok({ ...CHOREO, source: 'x'.repeat(501) })).toBe(false);
  });
});

describe('.choreg', () => {
  it('JSON UTF-8 { format, schemaVersion, profile }, relu à l’identique', () => {
    const out = writeChoreg(CHOREO);
    expect(JSON.parse(new TextDecoder().decode(out))).toEqual({
      format: 'bpm-choreg',
      schemaVersion: 1,
      profile: CHOREO,
    });
    expect(readChoreg(out)).toEqual(CHOREO);
  });

  it('256 Ko au plus, à la lecture et à l’écriture', () => {
    const exact = new Uint8Array(CHOREG_MAX_BYTES).fill(32);
    exact.set(writeChoreg(CHOREO));
    expect(CHOREG_MAX_BYTES).toBe(262_144);
    expect(readChoreg(exact)).toEqual(CHOREO);
    const over = new Uint8Array(CHOREG_MAX_BYTES + 1).fill(32);
    over.set(writeChoreg(CHOREO));
    expect(() => readChoreg(over)).toThrow('256 Ko');
    const huge = { ...CHOREO, source: 'x'.repeat(CHOREG_MAX_BYTES) } as RulesProfile;
    expect(() => writeChoreg(huge)).toThrow('256 Ko');
  });

  it('version inconnue, champ inconnu, autre format, invariant, JSON ou UTF-8 illisible : refus', () => {
    const refused = [
      file(CHOREO, { schemaVersion: 2 }),
      file({ ...CHOREO, schemaVersion: 2 }),
      file(CHOREO, { extra: 1 }),
      file(CHOREO, { format: 'bpm-other' }),
      file({ ...CHOREO, unconfirmedRules: ['inconnue'] }),
      file({ ...CHOREO, tieBreak: [] }),
      bytes([]),
      new TextEncoder().encode('{'),
      new Uint8Array([0x22, 0xff, 0x22]),
    ];
    for (const content of refused) expect(() => readChoreg(content)).toThrow(/choreg/);
  });
});
