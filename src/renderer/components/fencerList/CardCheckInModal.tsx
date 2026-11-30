/**
 * BPM - Escrime - Appel : pointer un tireur en scannant sa carte de membre du Mode Club
 * (#2383, docs/adr/0051). Commande checkInByMemberCard ; repli par nom (listCheckInCandidates
 * puis checkIn), jamais de pointage sur le seul nom sans confirmation.
 * Licensed under GPL-3.0
 */

import React, { useCallback, useRef, useState } from 'react';
import { Search, UserCheck } from 'lucide-react';
import { ApiError } from '../../../shared/api/client';
import { toError } from '../../../shared/services/logger';
import { isRepeatScan } from '../../../shared/utils/clubScanFlow';
import { useTranslation } from '../../hooks/useTranslation';
import { useBpmClient } from '../../api/BpmClientContext';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';
import { QrScanner } from '../club/QrScanner';

interface CardCheckInModalProps {
  competitionId: string;
  onClose: () => void;
  /** Un tireur pointé : la vue recharge la liste */
  onCheckedIn: () => void;
}

interface Candidate {
  id: string;
  ref?: number;
  lastName: string;
  firstName: string;
  club?: string;
  status?: string;
}

/** Codes refusés par la carte qui ouvrent le repli par nom */
const NAME_FALLBACK = new Set([
  'member_card_unknown',
  'member_license_missing',
  'fencer_not_found',
  'license_ambiguous',
]);

/** Message traduit d'un refus connu ; sinon le message du moteur */
const ERROR_KEYS = {
  member_card_unknown: 'cardCheckIn.error_member_card_unknown',
  member_license_missing: 'cardCheckIn.error_member_license_missing',
  fencer_not_found: 'cardCheckIn.error_fencer_not_found',
  license_ambiguous: 'cardCheckIn.error_license_ambiguous',
  fencer_status_locked: 'cardCheckIn.error_fencer_status_locked',
} as const;

const who = (f: { lastName: string; firstName: string; ref?: number }) =>
  `${f.ref != null ? `#${f.ref} ` : ''}${f.lastName} ${f.firstName}`;

export const CardCheckInModal: React.FC<CardCheckInModalProps> = ({
  competitionId,
  onClose,
  onCheckedIn,
}) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  const [fallback, setFallback] = useState(false);
  const [lastName, setLastName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const last = useRef<{ text: string; at: number } | null>(null);
  const busy = useRef(false);

  const onDecode = useCallback(
    async (text: string) => {
      const now = Date.now();
      if (busy.current || isRepeatScan(last.current, text, now)) return;
      last.current = { text, at: now };
      busy.current = true;
      try {
        const r = await client.call('checkInByMemberCard', { competitionId, card: text });
        setMessage({
          text: t(r.alreadyPresent ? 'cardCheckIn.already' : 'cardCheckIn.done', {
            name: who(r),
          }),
          ok: true,
        });
        if (!r.alreadyPresent) onCheckedIn();
      } catch (e) {
        const code = e instanceof ApiError ? e.code : null;
        const key = code ? ERROR_KEYS[code as keyof typeof ERROR_KEYS] : undefined;
        setMessage({
          text: key ? `${t(key)} — ${(e as Error).message}` : toError(e).message,
          ok: false,
        });
        if (code && NAME_FALLBACK.has(code)) setFallback(true);
      } finally {
        busy.current = false;
      }
    },
    [client, competitionId, onCheckedIn, t]
  );

  const search = useCallback(async () => {
    if (!lastName.trim()) return;
    try {
      const list = await client.query('listCheckInCandidates', {
        competitionId,
        lastName,
        firstName: firstName.trim() || undefined,
      });
      setCandidates(list as Candidate[]);
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : String(e), ok: false });
    }
  }, [client, competitionId, lastName, firstName]);

  const confirm = useCallback(
    async (f: Candidate) => {
      try {
        const r = await client.call('checkIn', { competitionId, fencers: [f.id], present: true });
        if (r.skipped > 0) {
          setMessage({ text: t('cardCheckIn.error_fencer_status_locked'), ok: false });
          return;
        }
        setMessage({ text: t('cardCheckIn.done', { name: who(f) }), ok: true });
        setCandidates(null);
        setLastName('');
        setFirstName('');
        if (r.updated > 0) onCheckedIn();
      } catch (e) {
        setMessage({ text: e instanceof Error ? e.message : String(e), ok: false });
      }
    },
    [client, competitionId, onCheckedIn, t]
  );

  return (
    <Modal
      title={t('cardCheckIn.title')}
      onClose={onClose}
      size="md"
      footer={
        <>
          {!fallback && (
            <Button
              variant="ghost"
              icon={<Search size={15} aria-hidden="true" />}
              onClick={() => setFallback(true)}
            >
              {t('cardCheckIn.by_name')}
            </Button>
          )}
          <Button onClick={onClose}>{t('actions.close')}</Button>
        </>
      }
    >
      <p className="club-muted">{t('cardCheckIn.help')}</p>
      <QrScanner onDecode={text => void onDecode(text)} />
      {message && (
        <p className={message.ok ? 'club-scan-ok' : 'club-scan-error'} role="status">
          {message.text}
        </p>
      )}
      {fallback && (
        <form
          className="u-col"
          onSubmit={e => {
            e.preventDefault();
            void search();
          }}
        >
          <p className="club-muted">{t('cardCheckIn.by_name_help')}</p>
          <div className="u-row">
            <input
              className="form-input"
              aria-label={t('fencer.last_name')}
              placeholder={t('fencer.last_name')}
              value={lastName}
              onChange={e => setLastName(e.target.value)}
            />
            <input
              className="form-input"
              aria-label={t('fencer.first_name')}
              placeholder={t('fencer.first_name')}
              value={firstName}
              onChange={e => setFirstName(e.target.value)}
            />
            <Button type="submit" icon={<Search size={15} aria-hidden="true" />}>
              {t('cardCheckIn.search')}
            </Button>
          </div>
          {candidates && candidates.length === 0 && (
            <p className="club-scan-error" role="status">
              {t('cardCheckIn.no_match')}
            </p>
          )}
          {candidates && candidates.length > 0 && (
            <>
              <p className="club-muted">
                {t(candidates.length === 1 ? 'cardCheckIn.confirm_one' : 'cardCheckIn.choose')}
              </p>
              <ul className="u-col" data-testid="card-checkin-candidates">
                {candidates.map(f => (
                  <li key={f.id} className="u-row">
                    <span>
                      {who(f)}
                      {f.club ? ` · ${f.club}` : ''}
                    </span>
                    <Button
                      variant="primary"
                      icon={<UserCheck size={15} aria-hidden="true" />}
                      onClick={() => void confirm(f)}
                    >
                      {t('cardCheckIn.check_in')}
                    </Button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </form>
      )}
    </Modal>
  );
};

export default CardCheckInModal;
