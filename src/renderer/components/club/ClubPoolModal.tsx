/**
 * BPM - Escrime - Mode Club : organiser une poule parmi les pointés.
 * Tous les pointés sont cochés ; décocher ceux qui ne participent pas.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import type { ClubMember } from '../../../shared/types/club';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';
import { ToggleChip } from '../common/ToggleChip';

interface ClubPoolModalProps {
  /** Membres pointés sur la séance */
  attendees: readonly ClubMember[];
  onConfirm: (memberIds: string[]) => void;
  onClose: () => void;
}

export const ClubPoolModal: React.FC<ClubPoolModalProps> = ({ attendees, onConfirm, onClose }) => {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Set<string>>(() => new Set(attendees.map(m => m.id)));
  const n = picked.size;
  const bouts = (n * (n - 1)) / 2;
  const toggle = (id: string, on: boolean) =>
    setPicked(prev => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <Modal
      title={t('clubSession.pool_title')}
      onClose={onClose}
      size="md"
      scroll
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('actions.cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={n < 2}
            onClick={() => onConfirm(attendees.filter(m => picked.has(m.id)).map(m => m.id))}
          >
            {t('clubSession.pool_create', { count: n, bouts })}
          </Button>
        </>
      }
    >
      <p className="club-muted">{t('clubSession.pool_help')}</p>
      <ul className="club-attendance-list">
        {attendees.map(m => (
          <li key={m.id}>
            <ToggleChip
              className="club-attendance-row"
              pressed={picked.has(m.id)}
              onToggle={on => toggle(m.id, on)}
            >
              <span className="club-grow">
                {m.lastName} {m.firstName}
              </span>
            </ToggleChip>
          </li>
        ))}
      </ul>
    </Modal>
  );
};
