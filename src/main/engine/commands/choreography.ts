/**
 * BPM - Escrime - Commandes de la bibliothèque de chorégraphies (docs/adr/0027 § 4 et § 5)
 * Pas de journal : ce ne sont pas des faits de l'épreuve.
 * Licensed under GPL-3.0
 */
import type { z } from 'zod';
import { ChoreographySchema } from '../../../shared/api/choreographySchema';
import type { choreographyOperations } from '../../../shared/api/contractChoreography';
import {
  choreographyFromFfeSheets,
  choreographyWeapon,
  ffeSheetsOf,
  MAX_TERMS,
  mergeTerms,
  normalizeTerms,
  parseOptionsCsv,
  readChoreography,
  writeChoreFile,
  type Choreography,
} from '../../../shared/domain/choreography';
import { readChoreographyXlsx, writeChoreographyXlsx } from '../../choreographyXlsx';
import { CommandError, type CommandContext } from './context';
import { refusing } from './refusal';

type Ops = typeof choreographyOperations;
type Handlers = {
  [N in keyof Ops]: (
    ctx: CommandContext,
    input: z.output<Ops[N]['input']>
  ) => N extends 'importChoreography' | 'exportChoreography'
    ? // .xlsx : lecture et écriture du classeur asynchrones
      z.output<Ops[N]['output']> | Promise<z.output<Ops[N]['output']>>
    : z.output<Ops[N]['output']>;
};

const repo = (ctx: CommandContext) => ctx.db.choreographies;
const withWeapon = <T extends { discipline: Choreography['discipline'] }>(found: T) => ({
  ...found,
  weapon: choreographyWeapon(found.discipline),
});
const refuse = <T>(fn: () => T): T => refusing('club_refused', fn);

function existing(ctx: CommandContext, id: string) {
  const found = repo(ctx).get(id);
  if (!found) throw new CommandError('club_refused', 'Chorégraphie introuvable');
  return found;
}

/** Fichier → document validé ; tout refus de lecture est un `invalid_file` */
function readFile(format: 'chore' | 'bpchoreo', content: string): Choreography {
  return refusing('invalid_file', () => {
    const text = Buffer.from(content, 'base64').toString('utf-8');
    return ChoreographySchema.parse(
      format === 'chore' ? readChoreography(text) : JSON.parse(text.replace('\uFEFF', ''))
    );
  });
}

async function readWorkbook(content: string, title: string): Promise<Choreography> {
  try {
    const sheets = await readChoreographyXlsx(Buffer.from(content, 'base64'));
    return ChoreographySchema.parse(choreographyFromFfeSheets(sheets, title.trim()));
  } catch (e) {
    return refusing('invalid_file', () => {
      throw e;
    });
  }
}

/** Nom de fichier proposé : lettres, chiffres, espaces et tirets du titre */
function fileName(title: string, extension: string): string {
  const safe = title
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .slice(0, 80);
  return `${safe || 'choregraphie'}.${extension}`;
}

function checkRevision(current: number, expected: number): void {
  if (current !== expected) {
    throw new CommandError('revision_conflict', 'Vocabulaire modifié entre-temps', {
      revision: current,
      missing: [],
    });
  }
}

export const choreographyHandlers: Handlers = {
  getChoreographyVocabulary: (ctx, { clubId }) => refuse(() => repo(ctx).vocabulary(clubId)),
  updateChoreographyVocabulary: (ctx, { clubId, terms, expectedRevision }) =>
    refuse(() =>
      ctx.db.transaction(() => {
        checkRevision(repo(ctx).vocabulary(clubId).revision, expectedRevision);
        return repo(ctx).saveVocabulary(clubId, normalizeTerms(terms));
      })
    ),
  importChoreographyVocabulary: (ctx, { clubId, content }) => {
    const added = refusing('invalid_file', () =>
      parseOptionsCsv(Buffer.from(content, 'base64').toString('utf-8'))
    );
    return refuse(() =>
      ctx.db.transaction(() => {
        const merged = mergeTerms(repo(ctx).vocabulary(clubId).terms, added);
        // Jamais de coupe silencieuse
        if (merged.length > MAX_TERMS) {
          throw new CommandError('invalid_file', `Vocabulaire limité à ${MAX_TERMS} termes`);
        }
        return repo(ctx).saveVocabulary(clubId, merged);
      })
    );
  },
  listChoreographies: (ctx, { clubId }) => refuse(() => repo(ctx).list(clubId).map(withWeapon)),
  getChoreography: (ctx, { choreographyId }) =>
    refuse(() => {
      const found = repo(ctx).get(choreographyId);
      return found && withWeapon(found);
    }),
  createChoreography: (ctx, { clubId, document }) =>
    refuse(() => withWeapon(repo(ctx).create(document, clubId))),
  // Révision lue, comparée et écrite dans la même transaction (docs/adr/0006)
  updateChoreography: (ctx, { choreographyId, document, expectedRevision }) =>
    refuse(() =>
      ctx.db.transaction(() => {
        const { revision } = existing(ctx, choreographyId);
        if (revision !== expectedRevision) {
          throw new CommandError('revision_conflict', 'Chorégraphie modifiée entre-temps', {
            revision,
            missing: [],
          });
        }
        return withWeapon(repo(ctx).replace(choreographyId, document));
      })
    ),
  deleteChoreography: (ctx, { choreographyId }) =>
    refuse(() => {
      existing(ctx, choreographyId);
      repo(ctx).delete(choreographyId);
      return { deleted: true as const };
    }),
  importChoreography: (ctx, { clubId, format, content, title }) => {
    const create = (document: Choreography) =>
      refuse(() => withWeapon(repo(ctx).create(document, clubId)));
    if (format !== 'xlsx') return create(readFile(format, content));
    return readWorkbook(content, title ?? '').then(create);
  },
  exportChoreography: (ctx, { choreographyId, format }) => {
    const { title, document } = refuse(() => existing(ctx, choreographyId));
    const file = (data: Buffer) => ({
      fileName: fileName(title, format),
      content: data.toString('base64'),
    });
    if (format !== 'xlsx') {
      const text = format === 'chore' ? writeChoreFile(document) : JSON.stringify(document);
      return file(Buffer.from(text, 'utf-8'));
    }
    if (document.discipline !== 'artistic') {
      throw new CommandError(
        'club_refused',
        'Le modèle Excel FFE est celui de l’escrime artistique'
      );
    }
    return writeChoreographyXlsx(ffeSheetsOf(document)).then(file);
  },
};
