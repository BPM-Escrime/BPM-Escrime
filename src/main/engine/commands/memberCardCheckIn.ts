/**
 * BPM - Escrime - Pointage par carte de membre du Mode Club (#2383, docs/adr/0051)
 * Carte → membre actif → licence normalisée → tireur de l'épreuve → checkIn, même transaction.
 * Repli par nom : listCheckInCandidates, sans écriture.
 * Licensed under GPL-3.0
 */
import { FencerStatus } from '../../../shared/types';
import { normalizeCardCode, parseClubQr } from '../../../shared/utils/clubQr';
import {
  fencersMatchingName,
  fencersWithLicense,
  normalizeLicense,
} from '../../../shared/domain/fencers/memberCheckIn';
import { canToggleCheckIn } from '../../../shared/domain/fencers/fencerStatus';
import { CommandError, type CommandContext } from './context';
import { getCompetitionOrThrow } from './competitions';
import { checkInFencers } from './checkIn';
import { fencerDTO } from './fencers';

export interface MemberCardCheckInInput {
  competitionId: string;
  card: string;
  dryRun?: boolean;
}

/** Code carte lu : QR `BPC1:M:<code>` ou code seul */
function cardCodeOf(card: string): string | null {
  const qr = parseClubQr(card);
  if (qr) return qr.kind === 'member' ? qr.code : null;
  return normalizeCardCode(card);
}

export function checkInByMemberCard(ctx: CommandContext, input: MemberCardCheckInInput) {
  const competition = getCompetitionOrThrow(ctx, input.competitionId);
  const code = cardCodeOf(input.card);
  const member = code ? ctx.db.club.findMemberByCardCode(code) : null;
  if (!member) throw new CommandError('member_card_unknown', 'Carte de membre inconnue');
  if (!normalizeLicense(member.license)) {
    throw new CommandError(
      'member_license_missing',
      `${member.firstName} ${member.lastName} : licence absente de la fiche du club`
    );
  }
  const matches = fencersWithLicense(
    ctx.db.getFencersByCompetition(competition.id),
    member.license
  );
  if (matches.length === 0) {
    throw new CommandError(
      'fencer_not_found',
      `${member.firstName} ${member.lastName} n’est pas inscrit à cette épreuve`
    );
  }
  if (matches.length > 1) {
    throw new CommandError(
      'license_ambiguous',
      `Licence ${normalizeLicense(member.license)} portée par ${matches.length} tireurs`
    );
  }
  const fencer = matches[0];
  if (!canToggleCheckIn(fencer)) {
    throw new CommandError(
      'fencer_status_locked',
      `${fencer.firstName} ${fencer.lastName} : retiré, exclu ou forfait`
    );
  }
  const alreadyPresent = fencer.status === FencerStatus.CHECKED_IN;
  const result = {
    fencerId: fencer.id,
    ref: fencer.ref,
    lastName: fencer.lastName,
    firstName: fencer.firstName,
    club: fencer.club || undefined,
    alreadyPresent,
  };
  if (input.dryRun) return { dryRun: true, ...result };
  checkInFencers(ctx, { competitionId: competition.id, fencers: [fencer.id], present: true });
  return { dryRun: false, ...result };
}

export function listCheckInCandidates(
  ctx: CommandContext,
  input: { competitionId: string; lastName: string; firstName?: string }
) {
  const competition = getCompetitionOrThrow(ctx, input.competitionId);
  return fencersMatchingName(
    ctx.db.getFencersByCompetition(competition.id),
    input.lastName,
    input.firstName
  )
    .sort((x, y) => x.ref - y.ref)
    .map(fencerDTO);
}
