/**
 * BPM - Escrime - Mode Club (docs/adr/0100) : import d'un `.bpm` de compétition dans les combats du
 * club. Le fichier est lu dans une copie temporaire ouverte à part ; aucune épreuve n'est créée
 * dans la base du poste. Fonctions de fichiers de données (docs/adr/0021, 0022) : contenu base64,
 * jamais de chemin. Pas de journal : les combats du club n'y passent pas (docs/adr/0094).
 * Licensed under GPL-3.0
 */
import { createHash } from 'crypto';
import * as fs from 'fs';
import type { z } from 'zod';
import type { fileOperations } from '../../../shared/api/contractFiles';
import { DatabaseManager } from '../../../database';
import {
  planCompetition,
  type CompetitionPlan,
  type SourceCompetition,
} from '../../../shared/domain/club/competitionPlan';
import type { SavedMappings } from '../../../shared/domain/club/competitionImport';
import type {
  ClubCompetitionPreview,
  ClubCompetitionPreviewItem,
} from '../../../shared/types/club';
import { oneClubWeapon } from '../../../shared/utils/clubWeapon';
import { logger, LogCategory, toError } from '../../../shared/services/logger';
import { CommandError, type CommandContext } from './context';
import { decodeBpmContent, withTempFile } from './bpmFile';
import { refusing } from './refusal';

type Ops = typeof fileOperations;
type FileHandler<N extends 'getClubCompetitionImportPreview' | 'importClubCompetition'> = (
  ctx: CommandContext,
  input: z.output<Ops[N]['input']>
) => z.output<Ops[N]['output']> | Promise<z.output<Ops[N]['output']>>;

/** Épreuves du `.bpm` (copie temporaire ouverte à part) et empreinte SHA-256 de son contenu */
async function readCompetitionFile(
  ctx: CommandContext,
  content: string,
  password: string | undefined
): Promise<{ hash: string; competitions: SourceCompetition[] }> {
  const data = await decodeBpmContent(content, password);
  const hash = createHash('sha256').update(data).digest('hex');
  const competitions = await withTempFile(ctx, 'club-import', async tmp => {
    await fs.promises.writeFile(tmp, data);
    const source = new DatabaseManager(tmp);
    try {
      await source.open();
      return source.competitionSource.readCompetitions();
    } catch (e) {
      logger.error(LogCategory.DATABASE, '[club] import .bpm illisible', toError(e));
      throw new CommandError('invalid_file', 'Sauvegarde .bpm illisible');
    } finally {
      source.close();
    }
  });
  return { hash, competitions };
}

/** Membres du club tels que le rapprochement les attend (archivés compris : un ancien membre compte) */
function clubMembers(ctx: CommandContext, clubId: string) {
  return refusing('club_refused', () =>
    ctx.db.club.listMembers(clubId, true).map(m => ({
      id: m.id,
      firstName: m.firstName,
      lastName: m.lastName,
      license: m.license,
      birthYear: m.birthYear,
    }))
  );
}

/** Choix gardés d'un import à l'autre, complétés (et surchargés) par ceux de l'utilisateur */
function mappingsOf(
  ctx: CommandContext,
  clubId: string,
  chosen: SavedMappings | undefined
): SavedMappings {
  return { ...ctx.db.clubCompetition.getMappings(clubId), ...(chosen ?? {}) };
}

/** Combats d'un plan déjà présents dans le club (ré-import d'une même épreuve) */
function existingBouts(ctx: CommandContext, clubId: string, plan: CompetitionPlan): number {
  if (plan.bouts.length === 0) return 0;
  const ids = new Set(
    ctx.db.club
      .listBouts({ clubId })
      .filter(b => b.source === 'competition' && b.competitionRef === plan.ref)
      .map(b => b.sourceMatchId)
  );
  return plan.bouts.filter(b => ids.has(b.sourceMatchId)).length;
}

function previewItem(
  ctx: CommandContext,
  clubId: string,
  plan: CompetitionPlan,
  imported: ReadonlySet<string>
): ClubCompetitionPreviewItem {
  return {
    ref: plan.ref,
    title: plan.title,
    date: plan.date,
    weapon: oneClubWeapon(plan.weapon),
    category: plan.category,
    isTeamEvent: plan.isTeamEvent,
    alreadyImported: imported.has(plan.ref),
    bouts: plan.bouts.length,
    duplicates: existingBouts(ctx, clubId, plan),
    skipped: plan.skipped,
    memberIds: plan.memberIds,
    fencers: plan.fencers.map(f => ({
      key: f.key,
      name: `${f.lastName} ${f.firstName}`.trim(),
      firstName: f.firstName,
      lastName: f.lastName,
      license: f.license,
      club: f.club,
      status: f.match.status,
      memberId: f.match.memberId,
      by: f.match.by,
      candidateIds: f.match.candidateIds,
      ignored: f.match.ignored,
    })),
  };
}

export const getClubCompetitionImportPreview: FileHandler<
  'getClubCompetitionImportPreview'
> = async (ctx, { clubId, content, password, mappings }) => {
  const { hash, competitions } = await readCompetitionFile(ctx, content, password);
  const members = clubMembers(ctx, clubId);
  const saved = mappingsOf(ctx, clubId, mappings);
  const imported = ctx.db.clubCompetition.importedRefs(clubId);
  const preview: ClubCompetitionPreview = {
    fileHash: hash,
    alreadyImported: ctx.db.clubCompetition.findImportByHash(clubId, hash) !== null,
    competitions: competitions.map(c =>
      previewItem(ctx, clubId, planCompetition(c, members, saved), imported)
    ),
  };
  return preview;
};

export const importClubCompetition: FileHandler<'importClubCompetition'> = async (
  ctx,
  { clubId, content, password, competitions: chosen, mappings: given, newMembers, fileName }
) => {
  const { hash, competitions } = await readCompetitionFile(ctx, content, password);
  const wanted = new Set(chosen);
  // Tout ou rien : membres créés, combats, palmarès et correspondances dans une seule transaction
  // (ADR-0005, 0006, 0100) ; un fichier déjà importé ne crée rien
  return ctx.db.transaction(() => {
    if (ctx.db.clubCompetition.findImportByHash(clubId, hash)) {
      return refusing('club_refused', () =>
        ctx.db.clubCompetition.writeImport({
          clubId,
          fileName: fileName ?? '',
          fileHash: hash,
          competitions: [],
          skipped: 0,
          mappings: {},
        })
      );
    }
    const mappings: Record<string, string | null> = { ...given };
    for (const n of newMembers ?? []) {
      const m = refusing('club_refused', () =>
        ctx.db.club.createMember(clubId, {
          firstName: n.firstName,
          lastName: n.lastName,
          ...(n.license ? { license: n.license } : {}),
        })
      );
      mappings[n.key] = m.id;
    }
    const members = clubMembers(ctx, clubId);
    const saved = mappingsOf(ctx, clubId, mappings);
    const plans = competitions
      .filter(c => wanted.has(c.id))
      .map(c => planCompetition(c, members, saved));
    if (plans.length === 0) {
      throw new CommandError('club_refused', 'Aucune épreuve à importer');
    }
    // Un cas ambigu n'est jamais résolu seul : choix explicite exigé (ADR-0100)
    if (plans.some(p => p.fencers.some(f => f.match.status === 'ambiguous'))) {
      throw new CommandError('club_refused', 'Tireur ambigu : choisir un membre ou ignorer');
    }
    const date = new Map(competitions.map(c => [c.id, c.date]));
    return refusing('club_refused', () =>
      ctx.db.clubCompetition.writeImport({
        clubId,
        fileName: fileName ?? '',
        fileHash: hash,
        competitions: plans.map(p => ({
          ref: p.ref,
          title: p.title,
          date: date.get(p.ref) || p.date,
          weapon: oneClubWeapon(p.weapon),
          category: p.category,
          bouts: p.bouts,
          results: p.results,
        })),
        skipped: plans.reduce((n, p) => n + Object.values(p.skipped).reduce((a, b) => a + b, 0), 0),
        // Seuls les choix de l'utilisateur sont gardés : ils valent pour l'import suivant
        mappings,
      })
    );
  });
};
