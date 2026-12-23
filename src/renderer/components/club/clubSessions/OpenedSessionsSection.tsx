/**
 * BPM - Escrime - Mode Club (#1872) : liste des séances ouvertes.
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Eye } from 'lucide-react';
import type { ClubSession } from '../../../../shared/types/club';
import { useTranslation } from '../../../hooks/useTranslation';
import { Button } from '../../common/Button';
import { ClubFoldSection } from '../ClubFoldSection';

interface OpenedSessionsSectionProps {
  opened: ClubSession[];
  sessionLabel: (s: ClubSession) => string;
  showSession: (id: string) => void;
}

export const OpenedSessionsSection: React.FC<OpenedSessionsSectionProps> = ({
  opened,
  sessionLabel,
  showSession,
}) => {
  const { t } = useTranslation();
  if (opened.length === 0) return null;
  return (
    <ClubFoldSection
      id="club-opened"
      tone="green"
      title={t('clubSessionMenu.opened_list', { count: opened.length })}
    >
      <table className="table">
        <tbody>
          {opened.map(s => (
            <tr key={s.id}>
              <td className="font-medium">{s.date}</td>
              <td>{sessionLabel(s)}</td>
              <td className="club-actions">
                <Button
                  size="sm"
                  variant="primary"
                  icon={<Eye size={14} aria-hidden="true" />}
                  onClick={() => showSession(s.id)}
                >
                  {t('clubSessionMenu.show')}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </ClubFoldSection>
  );
};
