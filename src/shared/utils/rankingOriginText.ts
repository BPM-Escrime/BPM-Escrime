/**
 * BPM - Escrime - Texte de l'origine du classement final (#2740)
 * Lignes du domaine (`rankingOrigin`) mises en phrases : clés `pdf.ranking_origin_*` des locales,
 * partagées par l'écran des résultats et le PDF du classement final ; repli sur le texte
 * français (identique à fr.json, vérifié par test) hors interface (moteur, tests).
 * Licensed under GPL-3.0
 */
import type { RankingOriginLine } from '../domain/ranking/rankingOrigin';

export type OriginParams = Record<string, string | number>;
/** Traduit `pdf.<key>` ; `fr` : texte français de repli */
export type OriginTranslator = (key: string, fr: string, params?: OriginParams) => string;

/** Traducteur de repli : texte français, paramètres interpolés */
export const frenchOrigin: OriginTranslator = (_key, fr, params) =>
  fr.replace(/\{\{(\w+)\}\}/g, (m, k) => (params?.[k] === undefined ? m : String(params[k])));

/** Titre de l'encadré et de la section du PDF */
export const rankingOriginTitle = (tr: OriginTranslator = frenchOrigin): string =>
  tr('ranking_origin_title', 'Origine du classement');

function poolsText(l: Extract<RankingOriginLine, { kind: 'pools' }>, tr: OriginTranslator) {
  const text = poolsSentence(l, tr);
  // Entrées directes dans un tour cumulé : l'entrant ne cumule que ses tours (ADR-0036, ADR-0048)
  return l.directEntries
    ? tr(
        'ranking_origin_direct_entries',
        '{{text}} ; un tireur entré directement ne cumule que les tours qu’il a joués',
        { text }
      )
    : text;
}

function poolsSentence(
  l: Extract<RankingOriginLine, { kind: 'pools' }>,
  tr: OriginTranslator
): string {
  const criteria =
    l.criteria === 'quest'
      ? tr('ranking_origin_criteria_quest', 'points Quest, indice, touches données')
      : tr('ranking_origin_criteria_standard', 'victoires / matchs, indice, touches données');
  const p = { round: l.round, criteria };
  if (l.rounds <= 1) {
    return l.places
      ? tr('ranking_origin_pools_places', 'Classement des poules ({{criteria}})', p)
      : tr(
          'ranking_origin_pools_eliminated',
          'Éliminés en poules : classement des poules ({{criteria}})',
          p
        );
  }
  if (l.places) {
    return l.cumulative
      ? tr(
          'ranking_origin_round_places_cumul',
          'Classement sur le cumul des tours 1 à {{round}} de poules ({{criteria}})',
          p
        )
      : tr(
          'ranking_origin_round_places',
          'Classement du tour {{round}} de poules seul ({{criteria}})',
          p
        );
  }
  return l.cumulative
    ? tr(
        'ranking_origin_round_eliminated_cumul',
        'Éliminés au tour {{round}} de poules : classement sur le cumul des tours 1 à {{round}} ({{criteria}})',
        p
      )
    : tr(
        'ranking_origin_round_eliminated',
        'Éliminés au tour {{round}} de poules : classement du tour {{round}} seul ({{criteria}})',
        p
      );
}

/** Une phrase par ligne, dans l'ordre des places */
export function rankingOriginTexts(
  lines: readonly RankingOriginLine[],
  tr: OriginTranslator = frenchOrigin
): string[] {
  return lines.map(l => {
    switch (l.kind) {
      case 'tableau':
        if (l.third === 'match')
          return tr(
            'ranking_origin_tableau_match',
            "Tableau d'élimination directe, avec un match pour la 3e place"
          );
        if (l.third === 'tied')
          return tr(
            'ranking_origin_tableau_tied',
            "Tableau d'élimination directe, sans match pour la 3e place : deux 3es ex aequo"
          );
        return l.placesUpTo
          ? tr(
              'ranking_origin_tableau_all_up_to',
              "Tableau d'élimination directe, places tirées jusqu'à la {{n}}e",
              { n: l.placesUpTo }
            )
          : tr(
              'ranking_origin_tableau_all',
              "Tableau d'élimination directe, toutes les places tirées"
            );
      case 'tableau_stopped':
        return tr(
          'ranking_origin_tableau_stopped',
          'Éliminés du tableau arrêté au tableau de {{n}} : classés à la suite, par tour',
          { n: l.remaining }
        );
      case 'tableau_ties':
        return tr(
          'ranking_origin_tableau_ties',
          "Éliminés à un même tour du tableau : départagés par le classement d'entrée au tableau"
        );
      case 'pools':
        return poolsText(l, tr);
      case 'split':
        return tr('ranking_origin_split', 'Épreuve scindée : chaque groupe est classé à part');
      case 'excluded':
        return tr(
          'ranking_origin_excluded',
          'Exclus (carton noir compris) : au bas du classement, sans rang'
        );
    }
  });
}
