/**
 * BPM - Escrime - Contrat : formule d'une épreuve (#2013 étape B2, docs/adr/0033)
 * getCompetitionFormula, applyFormulaTemplate, updateCompetitionFormula : grammaire de la
 * frise et validation du domaine ; écriture des réglages sans événement du journal (ADR-0018).
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import {
  command,
  CommandId,
  CompetitionId,
  DryRun,
  ExpectedRevision,
  query,
  Revision,
} from './contractDef';
import { Category, Weapon, type CustomFormulaConfig } from '../types';
import type { FormulaDraft } from '../domain/formula/formulaDraft';
import type { FormulaV2 } from '../domain/formula/formulaV2';
import type { CoherenceIssue } from '../domain/formula/formulaCoherence';

const WeaponEnum = z.enum(Weapon);
const CategoryEnum = z.enum(Category);
/** Modèle de formule (docs/adr/0033) */
export const TemplateId = z
  .string()
  .min(1)
  .max(200)
  .describe('Modèle de formule (list_formula_templates)');

export const formulaOperations = {
  // ── Formule d'une épreuve (docs/adr/0033) : grammaire de la frise, validée par le moteur ──
  getCompetitionFormula: query({
    description:
      'Formule d’une épreuve : phases de la frise (clés pool-0, pool-1…, quest, tableau ; tableau qui suit un tableau arrêté : tableau-1…, docs/adr/0048), réglages, briques autorisées à chaque position (insertOptions[i] : avant la phase i ; dernier : en fin), origine, état standard / adapted / free et écarts au modèle, relevé de cohérence avec la catégorie.',
    input: z.object({ competitionId: CompetitionId }),
    output: z.object({
      competitionId: z.string(),
      weapon: WeaponEnum,
      category: CategoryEnum,
      isTeamEvent: z.boolean(),
      model: z.enum(['draft', 'custom']),
      phases: z.array(
        z.object({ kind: z.string(), key: z.string(), round: z.number().optional() })
      ),
      insertOptions: z.array(z.array(z.enum(['pool', 'quest', 'tableau', 'split']))),
      formula: z
        .custom<FormulaV2>()
        .describe('Formule v2 (docs/adr/0036) : phases et réglages de chaque tour'),
      draft: z.custom<FormulaDraft>().optional(),
      customFormula: z.custom<CustomFormulaConfig>().optional(),
      coherence: z.array(z.custom<CoherenceIssue>()),
      origin: z.object({ templateId: z.string(), season: z.string().optional() }).nullable(),
      originName: z.string().nullable(),
      state: z.enum(['standard', 'adapted', 'free']),
      deviations: z.array(
        z.object({ field: z.string(), expected: z.unknown(), actual: z.unknown() })
      ),
    }),
    permissions: ['competition:read'],
    mcp: { name: 'get_competition_formula', title: 'Lire la formule d’une épreuve' },
  }),

  applyFormulaTemplate: command({
    description:
      'Applique un modèle de formule (list_formula_templates) compatible avec l’arme, la catégorie et le type de l’épreuve ; l’origine est enregistrée. Formule de l’arme « Autre » figée après le tirage (draw_done).',
    input: z.object({
      competitionId: CompetitionId,
      templateId: TemplateId,
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({
      dryRun: z.boolean(),
      competitionId: z.string(),
      changed: z.array(z.string()),
      revision: Revision,
    }),
    permissions: ['formula:edit'],
    mcp: { name: 'apply_formula_template', title: 'Appliquer un modèle de formule' },
  }),

  updateCompetitionFormula: command({
    description:
      'Modifie la formule d’une épreuve par une liste d’opérations appliquées dans l’ordre, tout ou rien : insertPhase (brique pool | quest | tableau | split, position « at » comme insertOptions ; split : scission, toujours en dernier, après un tour de poules ou un tableau arrêté, docs/adr/0039 ; tableau : en dernier, ou après un tableau arrêté, clé tableau-1…, tableau préliminaire, docs/adr/0048), removePhase (clé de phase), setPhase (clé, réglages de cette phase seule : tour de poules sizeMin, sizeMax, maxScore, timerSeconds, qualification { mode all | percentage | fixed_count | fixed_bracket | pool_winner | pool_heads, count, percentage } ou qualifiers ; pool_heads, têtes de poule puis suivants jusqu’à count (premiers de chaque poule, puis deuxièmes… ; ordre d’entrée au tableau : au moins deux rangs de poule pris en entier, rang par rang, chacun dans l’ordre des poules (A1, B1, A2, B2), sinon tous les qualifiés dans l’ordre du classement général ; réglage avancé, avant un tableau ; plus de poules que de qualifiés refusé ; ex aequo à la barre sur le dernier rang pris ; docs/adr/0043), seeding previous_round | cumulative, ranking round | cumulative (classement de clôture du tour, réglage avancé : tour seul ou cumul des tours joués ; il fait la coupe, le classement général des poules, l’entrée au tableau et le classement final des éliminés des poules ; null : round ; figé une fois le tour clos ou la phase suivante commencée, docs/adr/0036 amendée le 2026-12-12), boutOrder fie | free | waves | waves_classic (réglage avancé ; vagues : poules de 2 à 10, vagues classiques de 2 à 15, docs/adr/0043), stripsPerPool 1 à 4 (poule dédoublée : chaque poule sur N pistes à la fois, créneaux de N matchs sans tireur commun ; 2 × N ≤ sizeMin, refusé avec les vagues ; figé une fois le tour tiré ; absent : 1, docs/adr/0074), distribution serpentine | byLevel | byRank (expert ; byLevel : équipes de même niveau regroupées, du plus faible au plus fort, docs/adr/0043 ; byRank : poules de niveau, une poule par bloc de rangs consécutifs de l’ordre du tour, meilleurs en poule 1, sans séparation club, région ni nation, refusé au premier tour de la formule (admis au premier tour d’une branche de scission et de l’épreuve fille, réparti sur le rang hérité de la mère) et en relais (team_brick_unsupported), docs/adr/0081 ; null : serpentin), abandonLast true (expert : un tireur issu d’une phase antérieure, qui l’a jouée, retiré pour abandon pendant ce tour, hors motif DNS, est classé au classement final à la dernière place des tireurs de la phase, devant les éliminés des phases d’avant, plusieurs dans l’ordre d’entrée du tour ; règlement FFE, épreuve nationale précédée d’une qualificative ; refusé sur un tour sans phase de combat avant lui (invalid_settings) et en relais (team_brick_unsupported) ; false ou null : retiré, docs/adr/0083), scoring, teamMatch ; tour de poules et tableau : entries [{ from: initial | identifiant ou clé d’une phase antérieure (pool-0, tableau…), ranks: { from, to?, fill? }, serials: { from?, to? }, count, ties: initial_ranking | barrage }] (entrées directes : initial, ranks, plage de places dans l’ordre d’entrée de l’épreuve (rang d’entrée, puis tirage des ex aequo et non classés, figé au premier tirage ; places 1, 2…, pas les numéros de série), ou serials à la place de ranks, intervalle de numéros de série (ranking : top 64 FIE ≤ 1000, classement FFE 1001…, non classés exclus) avec count facultatif, au plus count tireurs, les premiers de l’ordre d’entrée, docs/adr/0082 ; phase, plage du classement de la phase désignée, ties départage à la borne de fin (docs/adr/0049), ou ranks { from, fill: true } sans to : complète l’effectif cible (target − entrées initial présentes − stopAt du tableau arrêté qui précède la phase ; une seule par phase, target et tableau arrêté juste avant exigés, docs/adr/0082) ; ces tireurs sautent les phases d’avant, ni répartis ni qualifiés par elles ; ordre d’entrée en blocs, entrées dans l’ordre de la liste puis qualifiés ; plages sans chevauchement ; null : aucune) et target (effectif cible ≥ 2 : qualifiés pris dans la phase précédente = target − entrées présentes, qualification de la phase précédente « all » exigée ; avec une entrée fill, la phase précédente donne son stopAt ; null : selon la règle), expert, refusés en équipes (team_brick_unsupported), figés une fois la phase commencée, docs/adr/0048 ; tableau maxScore, timerSeconds, thirdPlace, allPlaces, placesUpTo 4 | 8 | 16 | 32 | 64 | 128 | 256 (dernière place tirée en « toutes les places », avec allPlaces seulement ; null : toutes ; figé une fois le tableau tiré, docs/adr/0046), scoring, draw strict | pairs | groups | random (mode de tirage : strict au rang, par paires 1-2, 3-4…, par groupes 3-4, 5-8, 9-16…, intégral ; null : strict ; figé une fois le tableau tiré, docs/adr/0045), drawHeads et drawUpTo (tirage par paires seulement, entiers ≥ 0 : rangs placés avant les paires, 0 par défaut, et dernier rang tiré par paires, placement strict au-delà ; null : retiré, jusqu’au dernier qualifié ; figés une fois le tableau tiré, docs/adr/0045), plate { entrants pool | firstRound | both, thirdPlace } (consolante : tableau à part des éliminés du tour de poules qui précède, des perdants du premier tour du tableau, ou des deux, avec ou sans petite finale ; son classement ne change pas le classement officiel ; pool et both exigent un tour de poules juste avant, firstRound et both refusés avec allPlaces, refusée sur un tableau arrêté ou celui qui le suit et en équipes (team_brick_unsupported) ; null : aucune ; figée une fois le tableau tiré, docs/adr/0078), teamMatch ; Tour Quest qualifiersCount, fightsPerFencer, availableTimeMinutes, numberOfArenas, opponentConstraint none | club | region | nation (réglages du Tour Quest, écrits dans sa brique ; le Tour Quest se lance par elle, docs/adr/0036) ; scission criterion gender | category | rank | manual, branches [{ label, phases, gender, categories, take, stayInCompetition }] ; stayInCompetition : scission par sexe, toutes les branches réduites à un tableau ou aucune (compétition couplée, tableaux séparés dans l’épreuve) ; « tableau » règle alors le tableau des branches restées), setGeneral (restTimeSeconds, ruleSet, entry { kind individual } ou { kind team, size 2, levels [du plus faible, niveau 1, au plus fort] } (binômes, expert ; null : individuelle, docs/adr/0043) ; rankingFilters [category | gender | level | handicap] (expert, sauf gender seul : filtres proposés pour le classement final affiché, les PDF et le CSV, et admis par export_results (html, pdf, fff : sexe et catégorie retenus dans l’en-tête FFF ; sexe aussi admis sans ce réglage sur une épreuve mixte) ; renumérote depuis 1, un affichage sans compétition fille ni publication distincte ; null ou liste vide : aucun filtre, docs/adr/0043) ; tieBreakByVictory (arme « Autre » : une égalité en fin de temps se tranche par un vainqueur désigné, tirage au sort puis minute supplémentaire, comme l’épée, le fleuret, le sabre et le Sabre Laser ; true ou null : selon l’arme, docs/adr/0043) ; teamMatch { starters 2-4, reserves 0-2, relayStep, relayOrder fie | rotation, relayCount 1-16 } (épreuve par équipes en relais FIE : règle de rencontre de la formule, surchargée champ par champ par le teamMatch d’un tour de poules ou du tableau ; fie à 3 titulaires seulement, imposé à 3 titulaires en épée, fleuret et sabre (rotation refusée, o.99.3) ; relayCount, nombre de relais (« matchs à suivre » : 2 relais à 2 titulaires, A1–B1 puis A2–B2), absent : titulaires², ordre de la règle pris depuis le premier relais et recommencé au-delà, cible = relayStep × relayCount, 9 relais exactement avec l’ordre FIE (autre nombre refusé, invalid_settings), docs/adr/0044 amendée le 2026-12-11 ; null : réglages d’épreuve ; briques admises : un tour de poules puis un tableau, ou un tableau seul, « toutes les places » compris, tableau arrêté refusé, sinon team_brick_unsupported, docs/adr/0044 et 0046) ; teamEntryRanking bpm | ffe | entered (rang calculé d’une équipe sans rang saisi : bpm, somme des classements des titulaires ; ffe, RS FFE 9.2.1, total des trois meilleurs numéros de série pris tels quels (attribut Classement de l’extranet), non classé au plus grand numéro des engagés + 1, remplaçants compris, égalité au meilleur numéro puis tirage au sort ; entered, FIE, pas de rang calculé, équipe non classée tirée au sort ; null : bpm, docs/adr/0044); postPoolSplitCriteria : gender pose la compétition couplée, scission par sexe dont les deux branches restent, null la retire). Les anciens noms poolMaxScore, poolTimerSeconds, poolSizeMin, poolSizeMax, poolBoutOrder s’appliquent à tous les tours. Bornes jugées tour par tour, structure contrôlée (au moins une phase de combat, nombre de qualifiés suffisant et réparti en poules, branche terminée par une phase qui classe, phases déjà commencées de l’épreuve conservées, avec la règle de qualification qui y mène ou qui sort d’un tour de poules clos, docs/adr/0041) ; refus : invalid_settings, une remarque par ligne avec la clé de la phase en cause ([pool-0], [tableau], [split], [formule] pour la formule entière), draw_done.',
    input: z.object({
      competitionId: CompetitionId,
      operations: z
        .array(
          z.discriminatedUnion('op', [
            z.strictObject({
              op: z.literal('insertPhase'),
              brick: z.enum(['pool', 'quest', 'tableau', 'split']),
              at: z.number().int().min(0).max(20),
            }),
            z.strictObject({ op: z.literal('removePhase'), phase: z.string().max(40) }),
            z.strictObject({
              op: z.literal('setPhase'),
              phase: z.string().max(40),
              settings: z.record(z.string(), z.unknown()),
            }),
            z.strictObject({
              op: z.literal('setGeneral'),
              settings: z.record(z.string(), z.unknown()),
            }),
          ])
        )
        .min(1)
        .max(50),
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({
      dryRun: z.boolean(),
      competitionId: z.string(),
      changed: z.array(z.string()),
      revision: Revision,
    }),
    permissions: ['formula:edit'],
    mcp: { name: 'update_competition_formula', title: 'Modifier la formule d’une épreuve' },
  }),

  closeTableauStage: command({
    description:
      'Clôt un tableau arrêté à N tireurs (formule enregistrée, docs/adr/0037) : quand tous les matchs avant l’arrêt sont joués, les N restants passent à la phase suivante (classement = rang d’entrée ; tableau qui suit : tiré ensuite par build_bracket, docs/adr/0048), les éliminés sortent (classés par tour atteint puis rang d’entrée). Refus : invalid_settings (formule sans tableau arrêté suivi d’une phase), tableau_stage_not_complete.',
    input: z.object({
      competitionId: CompetitionId,
      dryRun: DryRun,
      expectedRevision: ExpectedRevision,
      commandId: CommandId,
    }),
    output: z.object({
      dryRun: z.boolean(),
      stopAt: z.number().int(),
      qualified: z.number().int(),
      eliminated: z.number().int(),
      revision: Revision,
    }),
    permissions: ['tableau:close_round'],
    mcp: { name: 'close_tableau_stage', title: 'Clore le tableau arrêté', destructive: true },
  }),
};
