import { describe, expect, it } from 'vitest';
import {
  clearPhrase,
  markMissing,
  nextPhraseToMark,
  patchPhrase,
  performanceToJudge,
  phraseIdOf,
  sameSheet,
  type PhraseMark,
} from './index';

const sheet = (marks: Array<number | null>): PhraseMark[] =>
  marks.map((mark, i) => ({ phraseId: phraseIdOf(i), difficulty: 'simple', mark }));

describe('feuille de juge (#2312)', () => {
  it('20 phrases notées à la suite, sans numéro saisi', () => {
    let p: PhraseMark[] = [];
    for (let i = 0; i < 20; i++) {
      p = patchPhrase(p, nextPhraseToMark(p), { mark: 7 });
    }
    expect(p).toHaveLength(20);
    expect(p.map(x => x.phraseId)).toEqual(Array.from({ length: 20 }, (_, i) => `p${i + 1}`));
    expect(nextPhraseToMark(p)).toBe(20);
  });

  it('modifier la phrase 3 après la 12 : retour à la 13, 4–12 inchangées', () => {
    const before = sheet(Array.from({ length: 12 }, (_, i) => i % 10));
    const after = patchPhrase(before, 2, { mark: 9, difficulty: 'advanced' });
    expect(after[2]).toMatchObject({ mark: 9, difficulty: 'advanced' });
    expect(after.slice(3)).toEqual(before.slice(3));
    expect(nextPhraseToMark(after)).toBe(12);
  });

  it('la prochaine à noter est la première non notée, même au milieu', () => {
    expect(nextPhraseToMark(sheet([5, null, 6]))).toBe(1);
    expect(nextPhraseToMark([])).toBe(0);
  });

  it('zéro explicite ≠ non noté', () => {
    expect(nextPhraseToMark(sheet([0, 4]))).toBe(2);
    expect(nextPhraseToMark(sheet([0, null]))).toBe(1);
  });

  it('phrase manquante : zéro annoté, annulable, note ultérieure remplace l’annotation', () => {
    const m = markMissing(sheet([5]), 1);
    expect(m[1]).toMatchObject({ phraseId: 'p2', mark: 0, missing: true });
    expect(nextPhraseToMark(m)).toBe(2);
    expect(patchPhrase(m, 1, { difficulty: 'complex' })[1].missing).toBe(true);
    expect(patchPhrase(m, 1, { mark: 6 })[1].missing).toBeUndefined();
    const c = clearPhrase(m, 1);
    expect(c[1].mark).toBeNull();
    expect(c[1].missing).toBeUndefined();
    expect(nextPhraseToMark(c)).toBe(1);
  });

  it('pas de trou dans la feuille ; la source n’est pas modifiée', () => {
    const src = sheet([5]);
    expect(() => patchPhrase(src, 3, { mark: 1 })).toThrow(RangeError);
    patchPhrase(src, 0, { mark: 1 });
    expect(src[0].mark).toBe(5);
  });

  it('sameSheet : doublon détecté, critères vides = null', () => {
    expect(sameSheet(sheet([5]), sheet([5]), { a: null }, {})).toBe(true);
    expect(sameSheet(sheet([5]), sheet([6]))).toBe(false);
    expect(sameSheet(sheet([5]), markMissing(sheet([5]), 1))).toBe(false);
    expect(sameSheet(sheet([5]), sheet([5]), { a: 3 }, { a: null })).toBe(false);
  });
});

describe('prestation à noter par défaut (ADR-0097 § 7)', () => {
  const perf = (performanceId: string, order: number, status: string) => ({
    performanceId,
    order,
    status,
  });
  it('en cours d’abord, puis terminée, prête, appelée ; plus petit ordre à égalité', () => {
    const all = [
      perf('a', 1, 'validated'),
      perf('b', 2, 'called'),
      perf('c', 3, 'finished'),
      perf('d', 4, 'running'),
      perf('e', 5, 'running'),
    ];
    expect(performanceToJudge(all)?.performanceId).toBe('d');
    expect(performanceToJudge(all.filter(p => p.status !== 'running'))?.performanceId).toBe('c');
    expect(performanceToJudge([perf('x', 2, 'ready'), perf('y', 1, 'called')])?.performanceId).toBe(
      'x'
    );
  });
  it('rien à noter : planifiée, délibérée, validée, publiée, retirée', () => {
    expect(
      performanceToJudge(
        ['planned', 'deliberating', 'validated', 'published', 'withdrawn'].map((s, i) =>
          perf(`p${i}`, i, s)
        )
      )
    ).toBeNull();
    expect(performanceToJudge([])).toBeNull();
  });
});
