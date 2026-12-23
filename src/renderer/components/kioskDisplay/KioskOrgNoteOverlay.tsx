/**
 * BPM - Escrime - Note d'organisation en surimpression (kiosque)
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Pause } from 'lucide-react';
import { OrgNote } from '../../../shared/types/remote';
import { useTranslation } from '../../hooks/useTranslation';
import { Icon } from '../common/Icon';
import { KIOSK_STYLES } from './kioskStyles';

interface KioskOrgNoteOverlayProps {
  orgNote: OrgNote;
  countdown: string;
}

export const KioskOrgNoteOverlay: React.FC<KioskOrgNoteOverlayProps> = ({ orgNote, countdown }) => {
  const { t } = useTranslation();

  return (
    <div style={KIOSK_STYLES.orgNoteOverlay}>
      <div style={KIOSK_STYLES.orgNotePauseLabel}>
        <Icon icon={Pause} /> {t('remote_score.prefix_break')}
      </div>
      {orgNote.type === 'target_time' && orgNote.targetTime && (
        <>
          <div style={KIOSK_STYLES.orgNoteResumeTime}>
            {t('kiosk.resume_at', { time: orgNote.targetTime.replace(':', 'h') })}
          </div>
          <div style={KIOSK_STYLES.orgNoteCountdown}>
            {t('kiosk.countdown_in', { duration: countdown })}
          </div>
        </>
      )}
      {orgNote.message && (
        <div style={KIOSK_STYLES.orgNoteMessage}>«&nbsp;{orgNote.message}&nbsp;»</div>
      )}
    </div>
  );
};
