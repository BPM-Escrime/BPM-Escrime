/**
 * BPM - Escrime - Liste des arbitres
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Pencil, Trash2, TriangleAlert } from 'lucide-react';
import { SMALL_BTN } from '../fencerList.styles';
import { Icon } from '../common/Icon';
import { Button } from '../common/Button';
import { presenceText } from '../DayUnavailabilityPanel';
import { formatAssignment } from '../eventDayFormat';
import type { Match, Referee } from '../../../shared/types';
import { getRefereePresence, REFEREE_PRESENCE_LABELS } from '../../../shared/utils/refereeStats';
import { PRESENCE_COLORS } from './presenceColors';
import {
  TD,
  TD_BOLD,
  TABLE,
  TH,
  MUTED_ITALIC,
  ROW_BORDER,
  ROW_ALT,
} from '../refereeManager.styles';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  absences: RefereeManagerState['absences'];
  busyElsewhere: RefereeManagerState['busyElsewhere'];
  toggleRefereeCheckin: RefereeManagerState['toggleRefereeCheckin'];
  startEdit: RefereeManagerState['startEdit'];
  deleteReferee: RefereeManagerState['deleteReferee'];
  referees: Referee[];
  matches: Match[];
  /** Arbitres en formation (docs/adr/0115) ; absent : colonne masquée */
  trainees?: string[];
  setTrainees?: (ids: string[]) => void;
}

export const RefereeTable: React.FC<Props> = ({
  absences,
  busyElsewhere,
  toggleRefereeCheckin,
  startEdit,
  deleteReferee,
  referees,
  matches,
  trainees = [],
  setTrainees,
}) => {
  const { t } = useTranslation();
  return referees.length === 0 ? (
    <p style={MUTED_ITALIC}>{t('refereeManager.none')}</p>
  ) : (
    <table style={TABLE}>
      <thead>
        <tr style={ROW_ALT}>
          {[
            '#',
            t('refereeManager.h_name'),
            t('refereeManager.ph_club'),
            t('refereeManager.ph_license'),
            t('refereeManager.h_category'),
            t('refereeManager.h_nationality'),
            t('refereeManager.h_status'),
            ...(setTrainees ? [t('refereeManager.h_trainee')] : []),
            '',
          ].map(h => (
            <th scope="col" key={h} style={TH}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {referees.map(ref => (
          <tr key={ref.id} style={ROW_BORDER}>
            <td className="is-fde728">{ref.ref}</td>
            <td style={TD_BOLD}>
              {ref.firstName} {ref.lastName}
            </td>
            <td style={TD}>{ref.club ?? '—'}</td>
            <td style={TD}>{ref.license ?? '—'}</td>
            <td style={TD}>{ref.category ?? '—'}</td>
            <td style={TD}>{ref.nationality}</td>
            <td style={TD}>
              {(() => {
                const presence = getRefereePresence(ref, matches);
                return (
                  <span className="is-15cd68">
                    <span style={{ color: PRESENCE_COLORS[presence], fontWeight: 600 }}>
                      {REFEREE_PRESENCE_LABELS[presence]}
                    </span>
                    {absences[ref.id] && (
                      <span className="event-day-busy" title={t('eventDay.presence_hint')}>
                        {presenceText(absences[ref.id], t)}
                      </span>
                    )}
                    {busyElsewhere[ref.id] && (
                      <span className="event-day-busy" title={t('eventDay.busy_elsewhere_title')}>
                        <Icon icon={TriangleAlert} />{' '}
                        {t('eventDay.busy_elsewhere', {
                          where: busyElsewhere[ref.id].map(a => formatAssignment(a, t)).join(' ; '),
                        })}
                      </span>
                    )}
                  </span>
                );
              })()}
            </td>
            {setTrainees && (
              <td style={TD}>
                <input
                  type="checkbox"
                  checked={trainees.includes(ref.id)}
                  aria-label={t('refereeManager.trainee_label', {
                    name: `${ref.firstName} ${ref.lastName}`,
                  })}
                  title={t('refereeManager.trainee_hint')}
                  onChange={e =>
                    setTrainees(
                      e.target.checked
                        ? [...trainees, ref.id]
                        : trainees.filter(id => id !== ref.id)
                    )
                  }
                />
              </td>
            )}
            <td style={TD}>
              {/* Mêmes boutons que l'onglet Appel (#1826) */}
              <div className="is-15cd68">
                <Button
                  size="sm"
                  title={t('actions.edit')}
                  aria-label={t('actions.edit')}
                  style={SMALL_BTN}
                  onClick={() => startEdit(ref)}
                >
                  <Icon icon={Pencil} />
                </Button>
                {getRefereePresence(ref, matches) !== 'busy' && (
                  <Button
                    size="sm"
                    variant={ref.status === 'unavailable' ? 'primary' : 'secondary'}
                    style={SMALL_BTN}
                    onClick={() => toggleRefereeCheckin(ref)}
                  >
                    {ref.status === 'unavailable' ? t('fencerList.check') : t('fencerList.uncheck')}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="danger"
                  title={t('actions.delete')}
                  aria-label={t('actions.delete')}
                  style={SMALL_BTN}
                  onClick={() => deleteReferee(ref)}
                >
                  <Icon icon={Trash2} />
                </Button>
              </div>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};
