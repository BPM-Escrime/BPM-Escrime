/**
 * BPM - Escrime - Mode Club : club de démonstration simulé (#2512)
 * Période, jours d'ouverture, effectif, présence, combats, arme, inventaire : le moteur tire
 * un club complet (`simulateClubSeason`). Les autres clubs ne sont pas touchés.
 * Licensed under GPL-3.0
 */
import React, { useMemo, useState } from 'react';
import {
  CLUB_SIMULATION_LIMITS,
  simulationDates,
  type ClubSimulationWeapon,
} from '../../../shared/domain/clubSimulation/clubSimulation';
import { addDays } from '../../../shared/utils/clubAge';
import { localIsoDate } from '../../../shared/utils/clubInventory';
import type { ClubSimulationResult } from '../../../shared/types/club';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';
import { ToggleChip } from '../common/ToggleChip';
import { useToast } from '../Toast';
import { CLUB_WEAPONS, clubWeaponLabel } from './ClubWeaponSelect';

/** Semaine affichée lundi → dimanche (0 = dimanche) */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const dayLabel = (weekday: number): string =>
  new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(2026, 0, 5 + ((weekday + 6) % 7)))
  );

const num = (v: string, fallback: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const ClubSimulationModal: React.FC<{
  onClose: () => void;
  onCreated: (result: ClubSimulationResult) => void;
}> = ({ onClose, onCreated }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const api = useClubApi();
  const today = localIsoDate();
  const [name, setName] = useState(() => t('clubSimulation.default_name'));
  const [from, setFrom] = useState(() => addDays(today, -365));
  const [to, setTo] = useState(() => addDays(today, -1));
  const [weekdays, setWeekdays] = useState<number[]>([2, 4, 6]);
  const [memberCount, setMemberCount] = useState(30);
  const [attendance, setAttendance] = useState(60);
  const [boutsPerMember, setBoutsPerMember] = useState(4);
  const [weapon, setWeapon] = useState<ClubSimulationWeapon>('E');
  const [stripCount, setStripCount] = useState(4);
  const [holidays, setHolidays] = useState(true);
  const [inventory, setInventory] = useState(true);
  const [seed, setSeed] = useState('');
  const [busy, setBusy] = useState(false);

  const L = CLUB_SIMULATION_LIMITS;
  const sessions = useMemo(
    () => simulationDates({ from, to, weekdays, holidays }).length,
    [from, to, weekdays, holidays]
  );
  const span = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  const tooLong = span > L.maxDays;
  const canRun = !busy && !!name.trim() && sessions > 0 && !tooLong;

  const toggleDay = (d: number) =>
    setWeekdays(prev => (prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d]));

  const run = async () => {
    setBusy(true);
    try {
      const r = await api.simulateClubSeason({
        name: name.trim(),
        from,
        to,
        weekdays,
        memberCount,
        attendanceRate: attendance / 100,
        boutsPerMember,
        weapon,
        stripCount,
        holidays,
        inventory,
        ...(seed.trim() ? { seed: Math.abs(Math.trunc(num(seed, 0))) % 0x100000000 } : {}),
      });
      showToast(
        t('clubSimulation.done', {
          sessions: r.sessions,
          bouts: r.bouts,
          members: r.members,
          loans: r.loans,
        }),
        'success'
      );
      onCreated(r);
    } catch (e) {
      showToast(e instanceof Error ? e.message : String(e), 'error');
      setBusy(false);
    }
  };

  return (
    <Modal
      closeOnOverlay={false}
      title={t('clubSimulation.title')}
      onClose={onClose}
      size="lg"
      scroll
      footer={
        <>
          <Button onClick={onClose}>{t('actions.cancel')}</Button>
          <Button variant="primary" disabled={!canRun} onClick={() => void run()}>
            {busy ? t('clubSimulation.running') : t('clubSimulation.run')}
          </Button>
        </>
      }
    >
      <p className="club-muted">{t('clubSimulation.help')}</p>
      <label className="form-label">
        {t('clubSimulation.name')}
        <input
          className="form-input"
          value={name}
          maxLength={100}
          onChange={e => setName(e.target.value)}
        />
      </label>
      <div className="club-row">
        <label className="form-label">
          {t('clubSchedule.from')}
          <input
            className="form-input"
            type="date"
            value={from}
            onChange={e => setFrom(e.target.value)}
          />
        </label>
        <label className="form-label">
          {t('clubSchedule.until')}
          <input
            className="form-input"
            type="date"
            value={to}
            onChange={e => setTo(e.target.value)}
          />
        </label>
      </div>
      <fieldset className="club-repeat">
        <legend className="form-label">{t('clubSchedule.days')}</legend>
        <div className="club-row">
          {WEEK_ORDER.map(d => (
            <ToggleChip key={d} pressed={weekdays.includes(d)} onToggle={() => toggleDay(d)}>
              {dayLabel(d)}
            </ToggleChip>
          ))}
        </div>
      </fieldset>
      <div className="club-row">
        <label className="form-label">
          {t('clubSimulation.members')}
          <input
            className="form-input"
            type="number"
            min={L.minMembers}
            max={L.maxMembers}
            value={memberCount}
            onChange={e =>
              setMemberCount(
                Math.min(L.maxMembers, Math.max(L.minMembers, num(e.target.value, 30)))
              )
            }
          />
        </label>
        <label className="form-label">
          {t('clubSimulation.attendance')}
          <input
            className="form-input"
            type="number"
            min={5}
            max={100}
            value={attendance}
            onChange={e => setAttendance(Math.min(100, Math.max(5, num(e.target.value, 60))))}
          />
        </label>
        <label className="form-label">
          {t('clubSimulation.bouts')}
          <input
            className="form-input"
            type="number"
            min={1}
            max={L.maxBoutsPerMember}
            value={boutsPerMember}
            onChange={e =>
              setBoutsPerMember(Math.min(L.maxBoutsPerMember, Math.max(1, num(e.target.value, 4))))
            }
          />
        </label>
      </div>
      <div className="club-row">
        <label className="form-label">
          {t('clubWeapon.label')}
          <select
            className="form-input"
            value={weapon}
            onChange={e => setWeapon(e.target.value as ClubSimulationWeapon)}
          >
            {CLUB_WEAPONS.map(w => (
              <option key={w} value={w}>
                {clubWeaponLabel(w, t)}
              </option>
            ))}
          </select>
        </label>
        <label className="form-label">
          {t('clubSimulation.strips')}
          <input
            className="form-input"
            type="number"
            min={1}
            max={L.maxStrips}
            value={stripCount}
            onChange={e =>
              setStripCount(Math.min(L.maxStrips, Math.max(1, num(e.target.value, 4))))
            }
          />
        </label>
        <label className="form-label">
          {t('clubSimulation.seed')}
          <input
            className="form-input"
            inputMode="numeric"
            value={seed}
            placeholder={t('clubSimulation.seed_ph')}
            onChange={e => setSeed(e.target.value.replace(/\D/g, '').slice(0, 10))}
          />
        </label>
      </div>
      <div className="club-row">
        <ToggleChip pressed={holidays} onToggle={setHolidays}>
          {t('clubSimulation.holidays')}
        </ToggleChip>
        <ToggleChip pressed={inventory} onToggle={setInventory}>
          {t('clubSimulation.inventory')}
        </ToggleChip>
      </div>
      <p className="club-muted" role="status">
        {tooLong
          ? t('clubSimulation.too_long', { days: L.maxDays })
          : t('clubSimulation.preview', { count: sessions })}
      </p>
    </Modal>
  );
};
