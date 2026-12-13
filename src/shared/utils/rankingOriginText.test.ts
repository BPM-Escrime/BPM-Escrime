/**
 * Tests : texte de l'origine du classement (#2740) — repli français identique à fr.json, toutes
 * les clés traduites dans chaque langue, aucun libellé français dans un PDF anglais
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import type { RankingOriginLine } from '../domain/ranking/rankingOrigin';
import { rankingOriginTexts, rankingOriginTitle, type OriginTranslator } from './rankingOriginText';

const LOCALES = path.join(__dirname, '../../renderer/locales');
const LANGS = fs.readdirSync(LOCALES).filter(f => f.endsWith('.json'));

/** Traducteur `pdf.<key>` d'une langue ; clé absente : la clé elle-même */
const translatorFor = (file: string): OriginTranslator => {
  const dict = JSON.parse(fs.readFileSync(path.join(LOCALES, file), 'utf8')).pdf as Record<
    string,
    string
  >;
  return (key, _fr, params) =>
    (dict[key] ?? `pdf.${key}`).replace(/\{\{(\w+)\}\}/g, (m, k) =>
      params?.[k] === undefined ? m : String(params[k])
    );
};

/** Toutes les formes de ligne : chaque clé est lue au moins une fois */
const ALL: RankingOriginLine[] = [
  { kind: 'tableau', third: 'match' },
  { kind: 'tableau', third: 'tied' },
  { kind: 'tableau', third: 'all_places' },
  { kind: 'tableau', third: 'all_places', placesUpTo: 16 },
  { kind: 'tableau_stopped', remaining: 16 },
  { kind: 'tableau_ties' },
  { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: true, criteria: 'standard' },
  { kind: 'pools', round: 1, rounds: 1, cumulative: false, places: false, criteria: 'quest' },
  { kind: 'pools', round: 2, rounds: 2, cumulative: false, places: true, criteria: 'standard' },
  { kind: 'pools', round: 2, rounds: 2, cumulative: true, places: true, criteria: 'standard' },
  { kind: 'pools', round: 2, rounds: 3, cumulative: false, places: false, criteria: 'standard' },
  { kind: 'pools', round: 2, rounds: 3, cumulative: true, places: false, criteria: 'standard' },
  {
    kind: 'pools',
    round: 3,
    rounds: 3,
    cumulative: true,
    places: true,
    criteria: 'standard',
    directEntries: true,
  },
  { kind: 'split' },
  { kind: 'excluded' },
];

describe('rankingOriginTexts', () => {
  it('repli français identique à fr.json', () => {
    const fr = translatorFor('fr.json');
    expect(rankingOriginTexts(ALL)).toEqual(rankingOriginTexts(ALL, fr));
    expect(rankingOriginTitle()).toBe(rankingOriginTitle(fr));
  });

  it('phrases du cumul (#2735) : tours 1 à N, critères', () => {
    const [cumul] = rankingOriginTexts([ALL[11]]);
    expect(cumul).toBe(
      'Éliminés au tour 2 de poules : classement sur le cumul des tours 1 à 2 (victoires / matchs, indice, touches données)'
    );
    expect(rankingOriginTexts([ALL[12]])[0]).toBe(
      'Classement sur le cumul des tours 1 à 3 de poules (victoires / matchs, indice, touches données) ; un tireur entré directement ne cumule que les tours qu’il a joués'
    );
    expect(rankingOriginTexts([ALL[3]])).toEqual([
      "Tableau d'élimination directe, places tirées jusqu'à la 16e",
    ]);
  });

  it.each(LANGS)('%s : toutes les clés présentes, paramètres interpolés', file => {
    const tr = translatorFor(file);
    const texts = [rankingOriginTitle(tr), ...rankingOriginTexts(ALL, tr)];
    for (const text of texts) {
      expect(text).not.toMatch(/pdf\.ranking_origin|\{\{/);
    }
  });

  it('anglais : aucune phrase française', () => {
    const en = translatorFor('en.json');
    const fr = rankingOriginTexts(ALL);
    rankingOriginTexts(ALL, en).forEach((text, i) => expect(text).not.toBe(fr[i]));
  });
});
