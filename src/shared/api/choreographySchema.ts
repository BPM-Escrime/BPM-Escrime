/**
 * BPM - Escrime - Schéma du document chorégraphie (docs/adr/0027 § 2), pour les opérations du
 * contrat à venir. Ajouter un champ facultatif ne change pas `schemaVersion`.
 * Licensed under GPL-3.0
 */
import {
  GESTURE_KINDS,
  GESTURE_LIMITS,
  MARK_HEIGHTS,
  MARK_REACHES,
  MARK_SIDES,
  STEP_ADVANCES,
  STEP_LEVELS,
  STEP_SIDES,
  STEP_STANCES,
  STEP_TURNS,
  MAX_GESTURE_KEYS,
  TORSO_CROUCHES,
  TORSO_LEANS,
  TORSO_TWISTS,
  MAX_GESTURES,
} from '../domain/choreography/gestures';
import { z } from 'zod';
import {
  MAX_TERM_LENGTH,
  MAX_TERMS,
  normalizeTerms,
  TERM_KINDS,
  type ChoreographyTerm,
} from '../domain/choreography/terms';
import {
  ATTACK_KINDS,
  AUDIENCE_SIDES,
  LINE_HEIGHTS,
  MAX_LINE,
  CHOREOGRAPHY_DISCIPLINES,
  CHOREOGRAPHY_SCHEMA_VERSION,
  KATA_FORMS,
  MOVE_ROLES,
  SEQUENCE_PROGRAMS,
  SEQUENCE_TYPES,
  STAGE_LIMITS,
  TECHNIQUE_LEVELS,
  WEAPON_KINDS,
  HEX_COLOR,
  type Choreography,
} from '../domain/choreography';

const Name = z.string().max(200);
const LongText = z.string().max(5000);
const FighterId = z.number().int().min(1);
const Time = z.number().int().nonnegative();

const Coordinate = z.number().int().min(-STAGE_LIMITS.coordinateCm).max(STAGE_LIMITS.coordinateCm);
const Size = z.number().int().min(1).max(STAGE_LIMITS.sizeCm);
const PositionSchema = z.object({
  xCm: Coordinate,
  yCm: Coordinate,
  facingDeg: z.number().int().min(0).max(359),
});

const HandSchema = z.object({ technique: Name, zone: Name, target: z.number().int().min(0) });

const MoveSchema = z.object({
  fighterId: FighterId,
  rightHand: HandSchema,
  leftHand: HandSchema,
  footwork: Name,
  force: Name,
  comment: LongText,
  speech: z.string().max(STAGE_LIMITS.speechChars).optional(),
  role: z.enum(MOVE_ROLES).optional(),
  attack: z.enum(ATTACK_KINDS).optional(),
  line: z.number().int().min(1).max(MAX_LINE).optional(),
  lineHeight: z.enum(LINE_HEIGHTS).optional(),
  level: z.enum(TECHNIQUE_LEVELS).optional(),
  imposed: z.object({ form: Name, brick: Name, pass: Name }).optional(),
  position: PositionSchema.optional(),
});

const SequenceSchema = z.object({
  type: z.enum(SEQUENCE_TYPES),
  description: LongText,
  startMs: Time.optional(),
  endMs: Time.optional(),
  pauseMs: Time.optional(),
  difficulty: z.enum(TECHNIQUE_LEVELS).optional(),
  program: z.enum(SEQUENCE_PROGRAMS).optional(),
  form: z.enum(KATA_FORMS).optional(),
  actions: z
    .array(
      z.object({
        moves: z.array(MoveSchema).max(100),
        durationMs: Time.max(STAGE_LIMITS.durationMs).optional(),
      })
    )
    .max(500),
});

const NamedMarkSchema = z.object({
  height: z.enum(MARK_HEIGHTS),
  side: z.enum(MARK_SIDES),
  reach: z.enum(MARK_REACHES),
});

const GestureKeysSchema = z
  .array(
    z.object({
      at: z.number().int().min(1).max(99),
      hand: NamedMarkSchema,
      tip: z.union([z.literal('target'), NamedMarkSchema]),
      lean: z.enum(TORSO_LEANS).optional(),
      crouch: z.enum(TORSO_CROUCHES).optional(),
      twist: z.enum(TORSO_TWISTS).optional(),
    })
  )
  .min(1)
  .max(MAX_GESTURE_KEYS)
  .refine(keys => keys.every((k, i) => i === 0 || k.at > keys[i - 1].at))
  .refine(keys => keys.filter(k => k.tip === 'target').length <= 1);

const FootworkStepsSchema = z
  .array(
    z.object({
      at: z.number().int().min(1).max(100),
      advance: z.enum(STEP_ADVANCES),
      side: z.enum(STEP_SIDES),
      turn: z.enum(STEP_TURNS),
      level: z.enum(STEP_LEVELS),
      stance: z.enum(STEP_STANCES),
    })
  )
  .min(1)
  .max(MAX_GESTURE_KEYS)
  .refine(steps => steps.every((s, i) => i === 0 || s.at > steps[i - 1].at));

const GestureTuningSchema = z.object({
  steps: FootworkStepsSchema.optional(),
  keys: GestureKeysSchema.optional(),
  base: z.string().max(MAX_TERM_LENGTH),
  height: z.number().int().min(-GESTURE_LIMITS.heightCm).max(GESTURE_LIMITS.heightCm),
  side: z.union([z.literal(1), z.literal(-1)]),
  sense: z.union([z.literal(1), z.literal(-1)]),
  amplitude: z.number().min(GESTURE_LIMITS.minAmplitude).max(GESTURE_LIMITS.maxAmplitude),
});

const Color = z.string().regex(HEX_COLOR).optional();

export const ChoreographySchema: z.ZodType<Choreography> = z.object({
  schemaVersion: z.literal(CHOREOGRAPHY_SCHEMA_VERSION),
  discipline: z.enum(CHOREOGRAPHY_DISCIPLINES),
  title: Name,
  plot: LongText,
  club: Name,
  duration: Name,
  opposition: Name,
  ensemble: z.boolean(),
  fighters: z
    .array(
      z.object({
        id: FighterId,
        lastName: Name,
        firstName: Name,
        license: Name,
        captain: z.boolean(),
        start: PositionSchema.optional(),
        weapons: z.object({ right: z.enum(WEAPON_KINDS), left: z.enum(WEAPON_KINDS) }).optional(),
        look: z
          .object({
            suit: Color,
            mask: Color,
            bladeRight: Color,
            bladeLeft: Color,
            glow: z.boolean().optional(),
          })
          .optional(),
      })
    )
    .max(100)
    .refine(
      list => new Set(list.map(f => f.id)).size === list.length,
      'fighter ids must be unique'
    ),
  assistants: z
    .array(
      z.object({
        lastName: Name,
        firstName: Name,
        license: Name,
        role: Name,
        position: PositionSchema.optional(),
      })
    )
    .max(100),
  sequences: z.array(SequenceSchema).max(200),
  stage: z
    .object({
      widthCm: Size,
      depthCm: Size,
      audience: z.enum(AUDIENCE_SIDES),
      backdrop: Color,
      floor: Color,
    })
    .optional(),
  decor: z
    .array(
      z.object({
        label: z.string().max(STAGE_LIMITS.decorChars),
        xCm: Coordinate,
        yCm: Coordinate,
        widthCm: Size,
        depthCm: Size,
      })
    )
    .max(STAGE_LIMITS.decorItems)
    .optional(),
  gestures: z
    .array(
      z.object({
        kind: z.enum(GESTURE_KINDS),
        label: z.string().max(MAX_TERM_LENGTH),
        gesture: GestureTuningSchema,
      })
    )
    .max(MAX_GESTURES)
    .optional(),
});

/** Document JSON d'une sauvegarde → document validé (même règle qu'à chaque écriture) */
export function parseChoreographyJson(json: string): Choreography {
  try {
    return ChoreographySchema.parse(JSON.parse(json));
  } catch {
    throw new Error('Sauvegarde invalide : chorégraphie illisible');
  }
}

export const ChoreographyTermSchema = z.object({
  kind: z.enum(TERM_KINDS),
  label: z.string().max(MAX_TERM_LENGTH),
  level: z.enum(TECHNIQUE_LEVELS).optional(),
  gesture: GestureTuningSchema.optional(),
});

/** Lecture des documents d'une sauvegarde .bpclub (même règle qu'à chaque écriture) */
export const choreographyBackupReader = {
  choreography: parseChoreographyJson,
  vocabulary(json: string): ChoreographyTerm[] {
    try {
      return normalizeTerms(z.array(ChoreographyTermSchema).max(MAX_TERMS).parse(JSON.parse(json)));
    } catch {
      throw new Error('Sauvegarde invalide : vocabulaire illisible');
    }
  },
};
