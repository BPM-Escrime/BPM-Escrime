/**
 * BPM - Escrime - Onglet Salle, vue « Ressources » (#2474, docs/adr/0111) : arbitres et pistes
 * en direct. Un arbitre libre se confie à la rencontre sans principal d'une piste par la commande
 * assignReferee (conflit de neutralité montré et confirmé). Liaison de l'appareil de piste :
 * listVenueStripControl, colonne absente sans salle ou sans le droit.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import type {
  DayResourceStrip,
  DayResourceTarget,
  DayTimeline,
} from '../../../shared/types/eventDay';
import type { StripDeviceLink } from '../../../shared/types/stripDevice';
import { formatTime } from '../../../shared/utils/localeFormat';
import { useBpmClient } from '../../../renderer/api/BpmClientContext';
import { useDevicesApi } from '../../../renderer/api/devicesApi';
import { useConfirm } from '../../../renderer/components/ConfirmDialog';
import { useToast } from '../../../renderer/components/Toast';
import { refereeErrorMessage } from '../../../renderer/components/pool/refereeErrors';
import { useTranslation } from '../../../renderer/hooks/useTranslation';

const hhmm = (iso: string): string => formatTime(iso, { hour: '2-digit', minute: '2-digit' });

/** Liaison de l'appareil par piste ; vide sans salle, sans droit ou pilotes injoignables */
function useStripLinks(venueId: string | null | undefined, now: string) {
  const devices = useDevicesApi();
  const [links, setLinks] = useState<Map<number, StripDeviceLink | null>>(new Map());
  useEffect(() => {
    let cancelled = false;
    if (!venueId) return;
    devices.control
      .list(venueId)
      .then(grid => {
        if (!cancelled)
          setLinks(new Map(grid.strips.filter(s => s.protocol).map(s => [s.strip, s.link])));
      })
      .catch(() => {
        if (!cancelled) setLinks(new Map());
      });
    return () => {
      cancelled = true;
    };
  }, [devices, venueId, now]);
  return links;
}

interface DayResourcesViewProps {
  timeline: DayTimeline;
  onChanged: () => Promise<void>;
}

export const DayResourcesView: React.FC<DayResourcesViewProps> = ({ timeline, onChanged }) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { confirm } = useConfirm();
  const { showToast } = useToast();
  const links = useStripLinks(timeline.day.venueId, timeline.now);
  const { referees, strips } = timeline.resources;

  const bout = (kind: 'pool' | 'match' | null, number: number | null) =>
    kind === 'pool'
      ? t('dayRoom.plan_pool', { n: number ?? '?' })
      : kind === 'match'
        ? t('dayRoom.res_match', { n: number ?? '?' })
        : '';

  const assign = async (target: DayResourceTarget, refereeId: string) => {
    const input = {
      competitionId: target.competitionId,
      ...(target.matchId ? { matchId: target.matchId } : { poolNumber: target.poolNumber }),
      ...(target.splitStrip !== undefined ? { strip: target.splitStrip } : {}),
      refereeId,
    };
    try {
      const preview = await client.call('assignReferee', { ...input, dryRun: true });
      if (
        preview.warnings.length > 0 &&
        !(await confirm(t('dayRoom.res_confirm', { list: preview.warnings.join(' ; ') })))
      )
        return;
      await client.call('assignReferee', input);
      await onChanged();
    } catch (e) {
      showToast(refereeErrorMessage(e, t), 'error');
    }
  };

  const action = (s: DayResourceStrip) => {
    if (!s.target) return null;
    const target = s.target;
    if (target.candidates.length === 0)
      return <span className="day-room-end-announced">{t('dayRoom.res_no_candidate')}</span>;
    return (
      <select
        className="referee-role-select"
        aria-label={t('dayRoom.res_assign_strip', { strip: s.strip })}
        value=""
        onChange={e => e.target.value && void assign(target, e.target.value)}
      >
        <option value="">{t('dayRoom.res_assign')}</option>
        {target.candidates.map(c => (
          <option key={c.refereeId} value={c.refereeId}>
            {c.name}
          </option>
        ))}
      </select>
    );
  };

  return (
    <>
      {strips.length === 0 ? (
        <p className="day-room-empty">{t('dayRoom.res_no_strip')}</p>
      ) : (
        <table className="day-room-table">
          <caption className="sr-only">{t('dayRoom.res_strips')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('dayRoom.res_col_strip')}</th>
              <th scope="col">{t('dayRoom.col_status')}</th>
              <th scope="col">{t('dayRoom.res_col_bout')}</th>
              {links.size > 0 && <th scope="col">{t('dayRoom.res_col_device')}</th>}
              <th scope="col">{t('dayRoom.res_col_referee')}</th>
            </tr>
          </thead>
          <tbody>
            {strips.map(s => {
              const link = links.get(s.strip);
              return (
                <tr key={s.strip}>
                  <th scope="row">{t('dayRoom.plan_strip', { n: s.strip })}</th>
                  <td>{t(`dayRoom.res_strip_${s.state}`)}</td>
                  <td>
                    {s.competitionId ? `${s.competitionTitle} · ${bout(s.kind, s.number)}` : '—'}
                  </td>
                  {links.size > 0 && <td>{link ? t(`stripControl.link_${link}`) : '—'}</td>}
                  <td>{action(s)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {referees.length === 0 ? (
        <p className="day-room-empty">{t('dayRoom.res_no_referee')}</p>
      ) : (
        <table className="day-room-table">
          <caption className="sr-only">{t('dayRoom.res_referees')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('dayRoom.res_col_referee')}</th>
              <th scope="col">{t('dayRoom.col_status')}</th>
              <th scope="col">{t('dayRoom.res_col_bout')}</th>
              <th scope="col">{t('dayRoom.res_col_count')}</th>
              <th scope="col">{t('dayRoom.res_col_last')}</th>
            </tr>
          </thead>
          <tbody>
            {referees.map(r => (
              <tr key={r.id}>
                <th scope="row">
                  {r.name}
                  {r.club && <span className="day-room-end-announced">{r.club}</span>}
                </th>
                <td>{t(`dayRoom.res_state_${r.state}`)}</td>
                <td>
                  {r.assignments.length === 0
                    ? '—'
                    : r.assignments
                        .map(
                          a =>
                            `${a.competitionTitle} · ${bout(a.kind, a.number)}${
                              a.strip !== null
                                ? ` · ${t('dayRoom.plan_strip', { n: a.strip })}`
                                : ''
                            }`
                        )
                        .join(' ; ')}
                </td>
                <td>{r.matchesRefereed}</td>
                <td>{r.lastMatchEnd ? hhmm(r.lastMatchEnd) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
};
