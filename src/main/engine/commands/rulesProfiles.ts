/**
 * BPM - Escrime - Commandes de la bibliothèque des règlements artistiques (docs/adr/0125 § 4, § 6
 * et § 7). Fonctions du poste : pas de journal, donc hors de runCommand (docs/adr/0022).
 * Licensed under GPL-3.0
 */
import { randomUUID } from 'crypto';
import type { z } from 'zod';
import type { rulesOperations } from '../../../shared/api/contractRules';
import { readChoreg, writeChoreg } from '../../../shared/api/rulesProfileSchema';
import {
  isOfficialRulesId,
  isScorableRules,
  liftedUnconfirmedRules,
  OFFICIAL_RULES_PROFILES,
  personalRulesCopy,
  type RulesProfile,
} from '../../../shared/domain/artistic/rules';
import type { RulesProfileRecord, RulesProfileSummary } from '../../../shared/types/rulesProfile';
import { CommandError, type CommandContext } from './context';
import { refusing } from './refusal';
import { refuse } from './stationSupport';

type Ops = typeof rulesOperations;
type Handlers = {
  [N in keyof Ops]: (
    ctx: CommandContext,
    input: z.output<Ops[N]['input']>
  ) => z.output<Ops[N]['output']>;
};

const repo = (ctx: CommandContext) => ctx.db.rulesProfiles;
const changed = (ctx: CommandContext) =>
  ctx.emitChange?.({ scope: 'settings', competitionIds: [] });

const officialRecord = (document: RulesProfile): RulesProfileRecord => ({
  id: document.id,
  name: document.name,
  season: document.season,
  mode: document.mode,
  builtin: true,
  revision: null,
  createdAt: null,
  updatedAt: null,
  document,
});

function find(ctx: CommandContext, id: string): RulesProfileRecord | null {
  const official = OFFICIAL_RULES_PROFILES.find(p => p.id === id);
  return official ? officialRecord(official) : repo(ctx).get(id);
}

const notFound = () => new CommandError('rules_profile_not_found', 'Règlement introuvable');

/** Règlement lu ou copié ; un profil publié (docs/adr/0087) n'a pas de document générique */
function existing(ctx: CommandContext, id: string): RulesProfileRecord {
  const found = find(ctx, id);
  if (found) return found;
  if (isOfficialRulesId(id)) {
    throw new CommandError('station_refused', 'Profil publié : ni copie ni export');
  }
  throw notFound();
}

/** Règlement personnalisé à écrire : un officiel est toujours refusé */
function writable(ctx: CommandContext, id: string) {
  if (isOfficialRulesId(id)) {
    throw new CommandError('station_refused', 'Règlement officiel : dupliquez-le pour le modifier');
  }
  const found = repo(ctx).get(id);
  if (!found) throw notFound();
  return found;
}

/** Nouvelle ligne sous un nouvel identifiant ; la taille reste exportable */
function createCopy(ctx: CommandContext, source: RulesProfile, name?: string): RulesProfileRecord {
  const copy = personalRulesCopy(source, randomUUID(), name);
  writeChoreg(copy);
  const created = repo(ctx).create(copy);
  changed(ctx);
  return created;
}

/** Nom de fichier proposé : lettres, chiffres, espaces et tirets du nom */
function fileName(name: string): string {
  const safe = name
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 80);
  return `${safe || 'reglement'}.choreg`;
}

function summary({ document, ...rest }: RulesProfileRecord): RulesProfileSummary {
  return { ...rest, scorable: isScorableRules(document) };
}

export const rulesProfileHandlers: Handlers = {
  listRulesProfiles: ctx =>
    refuse(() =>
      [...OFFICIAL_RULES_PROFILES.map(officialRecord), ...repo(ctx).list()].map(summary)
    ),
  getRulesProfile: (ctx, { profileId }) => refuse(() => find(ctx, profileId)),
  duplicateRulesProfile: (ctx, { profileId, name }) =>
    refuse(() => createCopy(ctx, existing(ctx, profileId).document, name)),
  // Révision lue, comparée et écrite dans la même transaction (docs/adr/0006)
  updateRulesProfile: (ctx, { document, expectedRevision }) =>
    refuse(() => {
      const saved = ctx.db.transaction(() => {
        const current = writable(ctx, document.id);
        if (current.revision !== expectedRevision) {
          throw new CommandError('revision_conflict', 'Règlement modifié entre-temps', {
            revision: current.revision,
            missing: [],
          });
        }
        if (document.builtin) {
          throw new CommandError('station_refused', 'Un règlement personnalisé n’est pas officiel');
        }
        const lifted = liftedUnconfirmedRules(current.document, document);
        if (lifted.length > 0) {
          throw new CommandError(
            'station_refused',
            `Règle non confirmée : seul un référent la lève (${lifted.join(', ')})`
          );
        }
        writeChoreg(document);
        return repo(ctx).replace(document);
      });
      changed(ctx);
      return saved;
    }),
  deleteRulesProfile: (ctx, { profileId }) =>
    refuse(() => {
      ctx.db.transaction(() => {
        writable(ctx, profileId);
        repo(ctx).delete(profileId);
      });
      changed(ctx);
      return { deleted: true as const };
    }),
  importRulesProfile: (ctx, { content }) =>
    refusing('invalid_file', () => createCopy(ctx, readChoreg(Buffer.from(content, 'base64')))),
  exportRulesProfile: (ctx, { profileId }) =>
    refuse(() => {
      const { name, document } = existing(ctx, profileId);
      return {
        fileName: fileName(name),
        content: Buffer.from(writeChoreg(document)).toString('base64'),
      };
    }),
};
