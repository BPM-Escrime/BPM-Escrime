/**
 * BPM - Escrime - Schéma strict d'un règlement artistique et du fichier `.choreg`
 * (docs/adr/0125 § 1 et § 7). Forme et bornes ici, invariants croisés dans le domaine
 * (`checkRulesProfile`) : un document qui passe ce schéma est valide.
 * Licensed under GPL-3.0
 */
import { z } from 'zod';
import { ARTISTIC_PROGRAMS } from '../domain/artistic/artisticState';
import {
  checkRulesProfile,
  UNCONFIRMED_RULES_TOPICS,
  type RulesProfile,
} from '../domain/artistic/rules';
import { CARD_COLORS } from '../domain/artistic/incidents';

export const CHOREG_FORMAT = 'bpm-choreg';
export const CHOREG_MAX_BYTES = 256 * 1024;

/** Clé d'objet dans les bulletins : jamais un nom hérité d'Object (`constructor`…) */
const Key = z
  .string()
  .max(64)
  .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]*$/)
  .refine(id => !(id in Object.prototype), 'identifiant réservé');
const Label = z.string().trim().min(1).max(200);
const Ref = z.string().trim().max(500);
const Points = z.number().min(0).max(10_000);
const Count = z.number().int().min(1).max(1000);
const Ms = z.number().int().min(0).max(86_400_000);
const Program = z.enum(ARTISTIC_PROGRAMS);
const AppliesTo = z.enum(['combined', 'final']);
const Color = z.enum(CARD_COLORS);
const list = <T extends z.ZodType>(item: T, max = 100) => z.array(item).max(max);

const Timing = z.strictObject({
  program: Program,
  minMs: Ms.nullable(),
  maxMs: Ms.nullable(),
  slotMs: Ms.nullable(),
});

const Category = z.strictObject({
  id: Key,
  label: Label,
  entity: z.enum(['individual', 'team']),
  minFighters: Count,
  maxFighters: Count,
  timings: list(Timing, 3),
  opposition: z
    .strictObject({ ratio: z.number().min(0).max(1), minFighters: Count, breathingMs: Ms })
    .nullable(),
});

const Units = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('fixedCells'),
    cells: list(z.strictObject({ id: Key, label: Label, passCount: Count, points: Points })),
  }),
  z.strictObject({
    kind: z.literal('declaredPhrases'),
    minPhrases: Count.nullable(),
    maxPhrases: Count.nullable(),
    classes: list(z.strictObject({ id: Key, label: Label, coefficient: Points })),
    missedPhrase: z.enum(['scoreZero', 'excludeFromMean']),
    aggregation: z.enum(['weightedPhrasesMean', 'levelAggregatedMean']),
  }),
]);

const MarkInput = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('free') }),
  z.strictObject({ kind: z.literal('integer') }),
  z.strictObject({ kind: z.literal('step'), step: Points }),
  z.strictObject({
    kind: z.literal('levels'),
    levels: list(z.strictObject({ label: Label, points: Points })).min(1),
  }),
]);

const criteria = list(z.strictObject({ id: Key, label: Label, max: Points, input: MarkInput }));
const component = { id: Key, label: Label, program: Program, weight: Points };

const Component = z.discriminatedUnion('kind', [
  z.strictObject({
    ...component,
    kind: z.literal('subtractive'),
    deductions: list(z.strictObject({ id: Key, label: Label, points: Points })),
    maxRepeatsPerPass: Count.nullable(),
  }),
  z.strictObject({
    ...component,
    kind: z.literal('additiveGrid'),
    per: z.enum(['performance', 'cell']),
    normalization: z.enum(['scaleToWeight', 'none']),
    criteria,
    connection: z
      .strictObject({
        label: Label,
        levels: list(
          z.strictObject({ label: Label, points: z.number().min(-10_000).max(10_000) })
        ).min(1),
        notAssessed: z.boolean(),
      })
      .optional(),
  }),
  z.strictObject({ ...component, kind: z.literal('perUnitGrid'), criteria }),
]);

const JurySize = z.strictObject({ min: Count, max: Count }).nullable();

const Card = z.strictObject({
  id: Key,
  label: Label,
  color: Color,
  enabled: z.boolean(),
  effect: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('points'), points: Points }),
    z.strictObject({ kind: z.literal('formula'), formulaPenaltyId: Key }),
    z.strictObject({ kind: z.literal('elimination') }),
  ]),
  appliesTo: AppliesTo,
});

const TieBreak = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('noPenalty') }),
  z.strictObject({ kind: z.literal('lowestPenaltyPoints') }),
  z.strictObject({ kind: z.literal('componentScore'), componentId: Key }),
  z.strictObject({ kind: z.literal('juryDecision') }),
]);

export const RulesProfileSchema: z.ZodType<RulesProfile> = z
  .strictObject({
    schemaVersion: z.literal(1),
    id: Key,
    name: Label,
    season: Ref,
    source: Ref,
    mode: z.enum(['kata', 'choreo', 'classical']),
    builtin: z.boolean(),
    unconfirmedRules: list(z.enum(UNCONFIRMED_RULES_TOPICS), 20),
    categories: list(Category),
    units: Units,
    components: list(Component, 20),
    jury: z.strictObject({
      regional: JurySize,
      national: JurySize,
      extremesRemovalAllowed: z.boolean(),
      minJudgesForExtremes: Count,
      extremesStage: z.enum(['onCombined', 'perComponent']),
    }),
    combination: z.strictObject({
      formula: z.enum(['weightedSum', 'classicalTwoPrograms']),
      combinedScaleMax: Points,
      finalDivisor: Points.nullable(),
      combinedFloorZero: z.boolean(),
      finalFloorZero: z.boolean(),
      displayDecimals: z.number().int().min(0).max(6),
    }),
    fixedPenalties: list(
      z.strictObject({
        id: Key,
        label: Label,
        points: Points,
        maxCount: Count.nullable(),
        appliesTo: AppliesTo,
      })
    ),
    formulaPenalties: list(
      z.strictObject({
        id: Key,
        label: Label,
        measure: z.enum(['overDuration', 'underDuration', 'missingOpposition']),
        pointsPerStep: Points,
        // Tranche minuscule : nombre de points sans borne
        step: z.number().min(0.001).max(86_400_000),
        color: Color,
        appliesTo: AppliesTo,
      })
    ),
    cards: list(Card),
    allowOtherReason: z.boolean(),
    bonuses: list(
      z.strictObject({ id: Key, label: Label, points: Points, maxCount: Count.nullable() })
    ),
    tieBreak: list(TieBreak, 20),
  })
  .superRefine((profile, ctx) => {
    for (const { code, at } of checkRulesProfile(profile))
      ctx.addIssue({ code: 'custom', message: `${code}:${at}` });
  });

const ChoregSchema = z.strictObject({
  format: z.literal(CHOREG_FORMAT),
  schemaVersion: z.literal(1),
  profile: RulesProfileSchema,
});

/** Contenu d'un `.choreg` ; lève au-delà de 256 Ko : ce qui est enregistré s'exporte toujours */
export function writeChoreg(profile: RulesProfile): Uint8Array {
  const bytes = new TextEncoder().encode(
    JSON.stringify({ format: CHOREG_FORMAT, schemaVersion: 1, profile })
  );
  if (bytes.length > CHOREG_MAX_BYTES) throw new Error('Règlement trop gros : 256 Ko au plus');
  return bytes;
}

/** Lit un `.choreg` ; lève au premier écart (taille, UTF-8, JSON, version, champ, invariant) */
export function readChoreg(bytes: Uint8Array): RulesProfile {
  if (bytes.length > CHOREG_MAX_BYTES)
    throw new Error('Fichier .choreg trop gros : 256 Ko au plus');
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new Error('Fichier .choreg illisible : JSON en UTF-8 attendu');
  }
  const parsed = ChoregSchema.safeParse(json);
  if (parsed.success) return parsed.data.profile;
  const [{ path, message }] = parsed.error.issues;
  throw new Error(`Règlement .choreg refusé : ${path.join('.') || 'document'} (${message})`);
}
