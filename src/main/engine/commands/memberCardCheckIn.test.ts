/**
 * Pointage par carte de membre (docs/adr/0051) : licence normalisée, refus nommés, repli par nom.
 */
import { describe, expect, it, vi } from 'vitest';
import { FencerStatus, type Fencer } from '../../../shared/types';
import type { ClubMember } from '../../../shared/types/club';
import { invokeEnvelope } from '../api/ipcAdapter';
import type { CommandContext } from './context';

type CardOut = { dryRun: boolean; alreadyPresent: boolean };
type Row = { id: string };

const CODE = 'A1B2C3D4E5';

function setup(member: Partial<ClubMember> | null, fencers: Partial<Fencer>[]) {
  const all = fencers as Fencer[];
  const db = {
    getCompetition: (id: string) => (id === 'c1' ? { id: 'c1', title: 'Open' } : null),
    getFencersByCompetition: () => all,
    updateFencer: vi.fn(),
    club: {
      findMemberByCardCode: vi.fn((code: string) =>
        member && code === CODE
          ? ({ firstName: 'Léa', lastName: 'Dupont', ...member } as ClubMember)
          : null
      ),
    },
  };
  const ctx = { db, emitChange: vi.fn() } as unknown as CommandContext;
  return { db, ctx };
}

const lea = {
  id: 'f1',
  ref: 3,
  lastName: 'DUPONT',
  firstName: 'Léa',
  club: 'CE Lyon',
  license: '12 34ab',
  status: FencerStatus.NOT_CHECKED_IN,
};

describe('checkInByMemberCard (docs/adr/0051)', () => {
  it('QR lu → licence normalisée → tireur pointé présent', async () => {
    const { ctx, db } = setup({ license: '1234AB' }, [lea, { id: 'f2', ref: 4, license: '999' }]);
    const r = await invokeEnvelope(ctx, 'checkInByMemberCard', {
      competitionId: 'c1',
      card: `BPC1:M:${CODE.toLowerCase()}`,
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data).toMatchObject({
      dryRun: false,
      fencerId: 'f1',
      ref: 3,
      lastName: 'DUPONT',
      alreadyPresent: false,
    });
    expect(db.updateFencer).toHaveBeenCalledWith('f1', { status: FencerStatus.CHECKED_IN });
  });

  it('code seul accepté ; dryRun n’écrit rien', async () => {
    const { ctx, db } = setup({ license: '1234ab' }, [lea]);
    const r = await invokeEnvelope(ctx, 'checkInByMemberCard', {
      competitionId: 'c1',
      card: CODE,
      dryRun: true,
    });
    expect(r.ok && (r.data as CardOut).dryRun).toBe(true);
    expect(db.updateFencer).not.toHaveBeenCalled();
  });

  it('déjà présent : signalé, rien réécrit', async () => {
    const { ctx, db } = setup({ license: '1234AB' }, [{ ...lea, status: FencerStatus.CHECKED_IN }]);
    const r = await invokeEnvelope(ctx, 'checkInByMemberCard', { competitionId: 'c1', card: CODE });
    expect(r.ok && (r.data as CardOut).alreadyPresent).toBe(true);
    expect(db.updateFencer).not.toHaveBeenCalled();
  });

  const refusal = async (
    member: Partial<ClubMember> | null,
    fencers: Partial<Fencer>[],
    card = CODE
  ) => {
    const { ctx, db } = setup(member, fencers);
    const r = await invokeEnvelope(ctx, 'checkInByMemberCard', { competitionId: 'c1', card });
    expect(db.updateFencer).not.toHaveBeenCalled();
    return r.ok ? null : r.error.code;
  };

  it('refus nommés', async () => {
    expect(await refusal(null, [lea])).toBe('member_card_unknown');
    expect(await refusal({ license: '1234AB' }, [lea], 'BPC1:A:3')).toBe('member_card_unknown');
    expect(await refusal({ license: '  ' }, [lea])).toBe('member_license_missing');
    expect(await refusal({ license: '0000' }, [lea])).toBe('fencer_not_found');
    expect(await refusal({ license: '1234AB' }, [lea, { ...lea, id: 'f9' }])).toBe(
      'license_ambiguous'
    );
    expect(await refusal({ license: '1234AB' }, [{ ...lea, status: FencerStatus.ABANDONED }])).toBe(
      'fencer_status_locked'
    );
  });
});

describe('listCheckInCandidates (docs/adr/0051)', () => {
  it('nom et prénom sans accents ni casse ; n’écrit rien', async () => {
    const { ctx, db } = setup(null, [
      lea,
      { id: 'f2', ref: 1, lastName: 'Dupont', firstName: 'Paul' },
      { id: 'f3', ref: 2, lastName: 'Martin', firstName: 'Lea' },
    ]);
    const one = await invokeEnvelope(ctx, 'listCheckInCandidates', {
      competitionId: 'c1',
      lastName: 'dupont',
      firstName: 'LEA',
    });
    expect(one.ok && (one.data as Row[]).map(f => f.id)).toEqual(['f1']);
    const many = await invokeEnvelope(ctx, 'listCheckInCandidates', {
      competitionId: 'c1',
      lastName: 'Dupont',
    });
    expect(many.ok && (many.data as Row[]).map(f => f.id)).toEqual(['f2', 'f1']);
    expect(db.updateFencer).not.toHaveBeenCalled();
  });
});
