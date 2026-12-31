/**
 * BPM - Escrime - Journée multi-épreuves (#1714) : épreuves d'une même salle,
 * pistes de la salle, groupe d'arbitres partagé (armes, statut commun, conflits).
 * Licensed under GPL-3.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Trash2, TriangleAlert, Users } from 'lucide-react';
import { Competition, Weapon } from '../../shared/types';
import type {
  DayReferee,
  DayRefereeConflict,
  DayRefereeStatus,
  DayStripStatus,
  DaySyncResult,
  DayUnavailability,
  EventDay,
} from '../../shared/types/eventDay';
import { weaponLabel } from '../../shared/utils/categoryLabel';
import { canOfficiate, dayRefereeFullName } from '../../shared/utils/eventDay';
import { competitionSelected } from '../../shared/domain/referees/dayAttendance';
import { useTranslation } from '../hooks/useTranslation';
import { useRelinkDayReferees } from '../hooks/useRelinkDayReferees';
import { Modal } from './common/Modal';
import { Button } from './common/Button';
import { Icon } from './common/Icon';
import { formatAssignment } from './eventDayFormat';
import { DayStripBoardPanel } from './DayStripBoardPanel';
import { EventDayRefereeAssign } from './EventDayRefereeAssign';
import { EventDaySplitsPanel } from './EventDaySplitsPanel';
import { eventDayErrorText } from './eventDayErrorText';
import { EventArchiveExport } from './EventArchiveExport';
import {
  DayRefereeBreaksPanel,
  DayStripWindowsPanel,
  RefereePresenceInputs,
} from './DayUnavailabilityPanel';
import { useConfirm } from './ConfirmDialog';
import { ToggleChip } from './common/ToggleChip';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { localToday } from '../../shared/utils/birthDate';

const REFEREE_WEAPONS: Weapon[] = [Weapon.FOIL, Weapon.EPEE, Weapon.SABRE, Weapon.LASER];
const POLL_MS = 10_000;

const today = () => localToday();

interface EventDayModalProps {
  competitions: Competition[];
  onClose: () => void;
  /**
   * Nouvelle épreuve créée dans la journée (#2369) : fenêtre de création ordinaire (formule
   * proposée, import fédéral), épreuve rattachée à la journée
   */
  onNewCompetition?: (dayId: string) => void;
  /** Ouvre l'onglet Salle de la journée (docs/adr/0067) ; absent : pas de bouton */
  onOpenDay?: (day: { id: string; name: string }) => void;
}

/** Armes de l'arbitre : cartes activables (#1872) */
const WeaponChecks: React.FC<{
  value: Weapon[];
  onChange: (w: Weapon[]) => void;
}> = ({ value, onChange }) => {
  const { t } = useTranslation();
  return (
    <span className="event-day-weapons">
      {REFEREE_WEAPONS.map(w => (
        <ToggleChip
          key={w}
          pressed={value.includes(w)}
          onToggle={on => onChange(on ? [...value, w] : value.filter(x => x !== w))}
        >
          {weaponLabel(w, t)}
        </ToggleChip>
      ))}
    </span>
  );
};

export const EventDayModal: React.FC<EventDayModalProps> = ({
  competitions,
  onClose,
  onNewCompetition,
  onOpenDay,
}) => {
  const { t } = useTranslation();
  const { confirm } = useConfirm();
  const api = useStationApi().eventDay;
  const [days, setDays] = useState<EventDay[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState({ name: '', date: today(), stripCount: 16 });
  // Saisie en cours sur la journée sélectionnée (id = journée éditée)
  const [editDraft, setEditDraft] = useState<{
    id: string;
    name: string;
    date: string;
    stripCount: number;
  } | null>(null);
  const [referees, setReferees] = useState<DayReferee[]>([]);
  const [statuses, setStatuses] = useState<DayRefereeStatus[]>([]);
  const [conflicts, setConflicts] = useState<DayRefereeConflict[]>([]);
  const [strips, setStrips] = useState<DayStripStatus[]>([]);
  // Indisponibilités datées : arrivée, départ, fenêtres des pistes (docs/adr/0068)
  const [windows, setWindows] = useState<DayUnavailability[]>([]);
  const [newRef, setNewRef] = useState({
    firstName: '',
    lastName: '',
    club: '',
    weapons: [] as Weapon[],
  });
  const [message, setMessage] = useState('');

  const selected = days.find(d => d.id === selectedId) ?? null;
  useRelinkDayReferees(selectedId);
  const edit =
    editDraft && editDraft.id === selected?.id
      ? editDraft
      : {
          id: selected?.id ?? '',
          name: selected?.name ?? '',
          date: selected?.date ?? today(),
          stripCount: selected?.stripCount ?? 0,
        };
  const setEdit = (v: typeof edit) => setEditDraft(v);
  const selectDay = (id: string | null) => {
    setSelectedId(id);
    setMessage('');
  };

  const loadDays = useCallback(
    () =>
      api
        .list()
        .then(list => {
          setDays(list);
          setSelectedId(prev => prev ?? list[0]?.id ?? null);
        })
        .catch(() => undefined),
    [api]
  );

  const loadDay = useCallback(
    () =>
      selectedId
        ? Promise.all([
            api.listReferees(selectedId),
            api.getOverview(selectedId),
            api.getStripOccupation(selectedId),
            api.listUnavailabilities(selectedId).catch(() => [] as DayUnavailability[]),
          ])
            .then(([refs, overview, stripData, dayWindows]) => {
              setReferees(refs);
              setStatuses(overview.statuses);
              setConflicts(overview.conflicts);
              setStrips(stripData);
              setWindows(dayWindows);
            })
            .catch(() => undefined)
        : Promise.resolve(),
    [api, selectedId]
  );

  // Liste des épreuves changée (épreuve créée depuis la journée, #2369) : rattachements relus
  const competitionKey = competitions.map(c => c.id).join();
  useEffect(() => {
    void loadDays();
  }, [loadDays, competitionKey]);

  // Statut commun rafraîchi périodiquement (tablettes, autres épreuves)
  useEffect(() => {
    void loadDay();
    const timer = setInterval(() => void loadDay(), POLL_MS);
    return () => clearInterval(timer);
  }, [loadDay]);

  const refName = useMemo(
    () => new Map(referees.map(r => [r.id, dayRefereeFullName(r)])),
    [referees]
  );
  const statusOf = useMemo(() => new Map(statuses.map(s => [s.dayRefereeId, s])), [statuses]);
  const dayName = useMemo(() => new Map(days.map(d => [d.id, d.name])), [days]);
  const dayOfCompetition = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of days)
      for (const c of d.competitionIds) if (!d.continuedIds?.includes(c)) m.set(c, d.id);
    return m;
  }, [days]);

  if (!stationAvailable()) return null;

  const syncMessage = (r: DaySyncResult) =>
    [
      r.imported ? t('eventDay.imported', { count: r.imported }) : '',
      t('eventDay.sync_done', { added: r.added, updated: r.updated }),
    ]
      .filter(Boolean)
      .join(' · ');

  const createDay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) return;
    const day = await api.create(draft);
    setDraft({ name: '', date: today(), stripCount: 16 });
    selectDay(day.id);
    await loadDays();
  };

  const saveDay = async () => {
    if (!selected || !edit.name.trim()) return;
    const { name, date, stripCount } = edit;
    try {
      await api.update(selected.id, { name, date, stripCount });
      setEditDraft(null);
    } catch (error) {
      setMessage(eventDayErrorText(error, t));
    }
    await loadDays();
  };

  const deleteDay = async () => {
    if (!selected) return;
    const ok = await confirm({
      message: t('eventDay.delete_confirm', { name: selected.name }),
      confirmLabel: t('actions.delete'),
    });
    if (!ok) return;
    try {
      await api.delete(selected.id);
      selectDay(null);
    } catch (error) {
      setMessage(eventDayErrorText(error, t));
    }
    await loadDays();
  };

  const toggleCompetition = async (c: Competition, attach: boolean) => {
    if (!selected) return;
    try {
      const r = await api.setCompetitionDay(c.id, attach ? selected.id : null);
      if (attach) setMessage(syncMessage(r));
    } catch (error) {
      setMessage(eventDayErrorText(error, t));
    }
    await loadDays();
    await loadDay();
  };

  const addReferee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !(newRef.firstName.trim() || newRef.lastName.trim())) return;
    await api.createReferee(selected.id, newRef);
    setNewRef({ firstName: '', lastName: '', club: '', weapons: newRef.weapons });
    await loadDay();
  };

  const updateWeapons = async (ref: DayReferee, weapons: Weapon[]) => {
    setReferees(prev => prev.map(r => (r.id === ref.id ? { ...r, weapons } : r)));
    await api.updateReferee(ref.id, { weapons });
    await loadDay();
  };

  const deleteReferee = async (ref: DayReferee) => {
    const ok = await confirm({
      message: t('eventDay.referee_delete_confirm', { name: dayRefereeFullName(ref) }),
      confirmLabel: t('actions.delete'),
    });
    if (!ok) return;
    await api.deleteReferee(ref.id);
    await loadDay();
  };

  const checkIn = async (ref: DayReferee, value: string) => {
    setMessage('');
    try {
      await api.setRefereeCheckIn(ref.id, value === '' ? null : value === 'present');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
    await loadDay();
  };

  /** Épreuves de la journée que l'arbitre peut tenir (arme) */
  const officiable = (ref: DayReferee) =>
    competitions.filter(
      c => selected?.competitionIds.includes(c.id) && canOfficiate(ref, c.weapon)
    );

  const toggleRefereeCompetition = async (ref: DayReferee, id: string, on: boolean) => {
    // Liste envoyée : épreuves affichées seulement (arme non tenue ou épreuve détachée écartées)
    const next = officiable(ref)
      .map(c => c.id)
      .filter(x => (x === id ? on : competitionSelected(ref, x)));
    setMessage('');
    try {
      await api.setRefereeCompetitions(ref.id, next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
    await loadDay();
  };

  const sync = async () => {
    if (!selected) return;
    const r = await api.syncReferees(selected.id);
    setMessage(syncMessage(r));
    await loadDay();
  };

  return (
    <Modal closeOnOverlay={false} title={t('eventDay.title')} onClose={onClose} size="xl" scroll>
      <div className="event-day">
        <aside className="event-day-aside">
          <ul className="event-day-list event-day-list--days">
            {days.length === 0 && <li className="text-muted">{t('eventDay.empty')}</li>}
            {days.map(d => (
              <li key={d.id}>
                <Button
                  type="button"
                  variant={d.id === selectedId ? 'primary' : undefined}
                  onClick={() => selectDay(d.id)}
                  className="event-day-day-btn"
                >
                  {d.name} · {d.date}
                </Button>
              </li>
            ))}
          </ul>
          <form onSubmit={createDay}>
            <h3 className="form-label">{t('eventDay.new_day')}</h3>
            {/* Libellés visibles, pas de placeholder pour libellé (RGAA 11.1, 11.2, #2471) */}
            <label className="form-label">
              {t('eventDay.name')}
              <input
                className="form-input"
                value={draft.name}
                onChange={e => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label className="form-label">
              {t('eventDay.date')}
              <input
                className="form-input"
                type="date"
                value={draft.date}
                onChange={e => setDraft({ ...draft, date: e.target.value })}
              />
            </label>
            <label className="form-label">
              {t('eventDay.strips')}
              <input
                className="form-input"
                type="number"
                min={0}
                value={draft.stripCount}
                onChange={e => setDraft({ ...draft, stripCount: Number(e.target.value) })}
              />
            </label>
            <Button type="submit" variant="primary" disabled={!draft.name.trim()}>
              {t('eventDay.create')}
            </Button>
          </form>
          <div className="event-day-aside-actions">
            <Button
              type="button"
              variant="primary"
              disabled={!selected || !edit.name.trim()}
              onClick={() => void saveDay()}
            >
              {t('eventDay.save')}
            </Button>
            <Button
              type="button"
              variant="danger"
              disabled={!selected}
              onClick={() => void deleteDay()}
            >
              {t('actions.delete')}
            </Button>
          </div>
        </aside>

        <section className="event-day-main">
          {!selected ? (
            <p className="text-muted">{t('eventDay.select_hint')}</p>
          ) : (
            <>
              <div className="event-day-row event-day-row--end">
                <label className="form-label">
                  {t('eventDay.name')}
                  <input
                    className="form-input"
                    value={edit.name}
                    onChange={e => setEdit({ ...edit, name: e.target.value })}
                  />
                </label>
                <label className="form-label">
                  {t('eventDay.date')}
                  <input
                    className="form-input"
                    type="date"
                    value={edit.date}
                    onChange={e => setEdit({ ...edit, date: e.target.value })}
                  />
                </label>
                <label className="form-label">
                  {t('eventDay.strips')}
                  <input
                    className="form-input event-day-input--sm"
                    type="number"
                    min={0}
                    value={edit.stripCount}
                    onChange={e => setEdit({ ...edit, stripCount: Number(e.target.value) })}
                  />
                </label>
              </div>

              <div className="event-day-row">
                <h3 className="event-day-h3-inline">{t('eventDay.competitions')}</h3>
                {onNewCompetition && (
                  <Button
                    type="button"
                    data-testid="event-day-new-competition"
                    onClick={() => onNewCompetition(selected.id)}
                  >
                    {t('eventDay.new_competition')}
                  </Button>
                )}
                {onOpenDay && (
                  <Button
                    type="button"
                    variant="secondary"
                    data-testid="event-day-open-room"
                    onClick={() => onOpenDay({ id: selected.id, name: selected.name })}
                  >
                    {t('dayRoom.open')}
                  </Button>
                )}
              </div>
              <p className="text-muted">{t('eventDay.competitions_hint')}</p>
              <ul className="event-day-list">
                {competitions.map(c => {
                  const owner = dayOfCompetition.get(c.id);
                  const checked = owner === selected.id;
                  // Suite d'une épreuve répartie : elle se règle depuis sa première journée
                  if (selected.continuedIds?.includes(c.id))
                    return (
                      <li key={c.id}>
                        <strong>{c.title}</strong> · {weaponLabel(c.weapon, t)} (
                        {t('eventDay.split_continued', { name: dayName.get(owner ?? '') ?? '' })})
                      </li>
                    );
                  return (
                    <li key={c.id}>
                      <ToggleChip
                        className="event-day-competition"
                        pressed={checked}
                        onToggle={on => void toggleCompetition(c, on)}
                      >
                        <strong>{c.title}</strong> · {weaponLabel(c.weapon, t)}
                        {owner && !checked && (
                          <span className="event-day-competition-other">
                            {' '}
                            ({t('eventDay.other_day', { name: dayName.get(owner) ?? '' })})
                          </span>
                        )}
                      </ToggleChip>
                    </li>
                  );
                })}
              </ul>

              <EventDaySplitsPanel
                key={`split-${selected.id}`}
                day={selected}
                days={days}
                competitions={competitions.filter(
                  c =>
                    selected.competitionIds.includes(c.id) && !selected.continuedIds?.includes(c.id)
                )}
                onChanged={() => void loadDays()}
                onError={setMessage}
              />

              <div className="event-day-row">
                <h3 className="event-day-h3-inline">
                  {t('eventDay.referees')} ({referees.length})
                </h3>
                <Button
                  type="button"
                  size="sm"
                  className="btn-icon-label"
                  onClick={() => void sync()}
                  title={t('eventDay.sync_title')}
                >
                  <Icon icon={Users} />
                  {t('eventDay.sync')}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void loadDay()}
                  aria-label={t('eventDay.refresh')}
                  title={t('eventDay.refresh')}
                >
                  <Icon icon={RefreshCw} />
                </Button>
              </div>
              <p className="text-muted">{t('eventDay.referees_hint')}</p>
              {message && (
                <p role="status" className="event-day-ok">
                  {message}
                </p>
              )}

              <form onSubmit={addReferee} className="event-day-row event-day-row--end">
                <label className="form-label event-day-field">
                  {t('eventDay.first_name')}
                  <input
                    className="form-input event-day-input--md"
                    value={newRef.firstName}
                    onChange={e => setNewRef({ ...newRef, firstName: e.target.value })}
                  />
                </label>
                <label className="form-label event-day-field">
                  {t('eventDay.last_name')}
                  <input
                    className="form-input event-day-input--md"
                    value={newRef.lastName}
                    onChange={e => setNewRef({ ...newRef, lastName: e.target.value })}
                  />
                </label>
                <label className="form-label event-day-field">
                  {t('eventDay.club')}
                  <input
                    className="form-input event-day-input--md"
                    value={newRef.club}
                    onChange={e => setNewRef({ ...newRef, club: e.target.value })}
                  />
                </label>
                <WeaponChecks
                  value={newRef.weapons}
                  onChange={weapons => setNewRef({ ...newRef, weapons })}
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={!(newRef.firstName.trim() || newRef.lastName.trim())}
                >
                  {t('eventDay.add_referee')}
                </Button>
              </form>

              <table className="table event-day-table">
                <thead>
                  <tr>
                    <th scope="col">{t('eventDay.referee')}</th>
                    <th scope="col">{t('eventDay.club')}</th>
                    <th scope="col">{t('eventDay.weapons')}</th>
                    <th scope="col" title={t('eventDay.presence_hint')}>
                      {t('eventDay.presence')}
                    </th>
                    <th scope="col" title={t('eventDay.checkin_hint')}>
                      {t('eventDay.checkin')}
                    </th>
                    <th scope="col">{t('eventDay.competitions')}</th>
                    <th scope="col">{t('eventDay.status')}</th>
                    <th scope="col" />
                  </tr>
                </thead>
                <tbody>
                  {referees.map(r => {
                    const st = statusOf.get(r.id);
                    return (
                      <tr key={r.id}>
                        <td>{dayRefereeFullName(r)}</td>
                        <td>{r.club ?? '—'}</td>
                        <td>
                          <WeaponChecks
                            value={r.weapons}
                            onChange={w => void updateWeapons(r, w)}
                          />
                          {r.weapons.length === 0 && (
                            <span className="text-muted"> ({t('eventDay.weapons_all')})</span>
                          )}
                        </td>
                        <td>
                          <RefereePresenceInputs
                            key={`${r.id}-${windows
                              .filter(w => w.dayRefereeId === r.id)
                              .map(w => w.updatedAt)
                              .join()}`}
                            dayId={selected.id}
                            date={selected.date}
                            dayRefereeId={r.id}
                            name={dayRefereeFullName(r)}
                            windows={windows.filter(w => w.dayRefereeId === r.id)}
                            onSaved={() => void loadDay()}
                            onError={setMessage}
                          />
                        </td>
                        <td>
                          <select
                            className="form-input"
                            aria-label={t('eventDay.checkin_of', { name: dayRefereeFullName(r) })}
                            value={r.present == null ? '' : r.present ? 'present' : 'absent'}
                            onChange={e => void checkIn(r, e.target.value)}
                          >
                            <option value="">{t('eventDay.checkin_per_competition')}</option>
                            <option value="present">{t('eventDay.checkin_present')}</option>
                            <option value="absent">{t('eventDay.checkin_absent')}</option>
                          </select>
                        </td>
                        <td>
                          <span className="event-day-weapons">
                            {officiable(r).map(c => (
                              <ToggleChip
                                key={c.id}
                                pressed={competitionSelected(r, c.id)}
                                onToggle={on => void toggleRefereeCompetition(r, c.id, on)}
                              >
                                {c.title}
                              </ToggleChip>
                            ))}
                          </span>
                        </td>
                        <td>
                          {st && st.state === 'busy' ? (
                            <span className="event-day-busy">
                              {st.assignments.map(a => formatAssignment(a, t)).join(' ; ')}
                            </span>
                          ) : (
                            <span className="event-day-free">{t('eventDay.free')}</span>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="is-54fefa"
                            aria-label={t('actions.delete')}
                            title={t('actions.delete')}
                            onClick={() => void deleteReferee(r)}
                          >
                            <Icon icon={Trash2} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {selected.competitionIds.length > 1 && (
                <EventDayRefereeAssign
                  key={selected.id}
                  dayId={selected.id}
                  // Épreuve continuée : affectation commune sur sa première journée seule (ADR-0119 §5)
                  competitions={competitions.filter(
                    c =>
                      selected.competitionIds.includes(c.id) &&
                      !selected.continuedIds?.includes(c.id)
                  )}
                  onAssigned={() => void loadDay()}
                />
              )}

              <EventArchiveExport key={`export-${selected.id}`} days={days} dayId={selected.id} />

              <h3>{t('eventDay.conflicts')}</h3>
              {conflicts.length === 0 ? (
                <p className="text-muted">{t('eventDay.no_conflicts')}</p>
              ) : (
                <ul>
                  {conflicts.map(c => (
                    <li key={`${c.dayRefereeId}-${c.kind}`} className="event-day-conflict">
                      <Icon icon={TriangleAlert} />{' '}
                      {t(`eventDay.conflict_${c.kind}`, {
                        name: refName.get(c.dayRefereeId) ?? '?',
                      })}{' '}
                      — {c.assignments.map(a => formatAssignment(a, t)).join(' ; ')}
                    </li>
                  ))}
                </ul>
              )}

              {referees.length > 0 && (
                <>
                  <h4>{t('eventDay.breaks_title')}</h4>
                  <DayRefereeBreaksPanel
                    dayId={selected.id}
                    date={selected.date}
                    referees={referees.map(r => ({ id: r.id, name: dayRefereeFullName(r) }))}
                    windows={windows}
                    onChanged={() => void loadDay()}
                  />
                </>
              )}

              <h3>{t('eventDay.strips_title')}</h3>
              {selected.stripCount === 0 ? (
                <p className="text-muted">{t('eventDay.strips_no_config')}</p>
              ) : (
                <>
                  <DayStripBoardPanel
                    dayId={selected.id}
                    occupation={strips}
                    competitions={competitions
                      .filter(c => selected.competitionIds.includes(c.id))
                      .map(c => ({ id: c.id, title: c.title }))}
                  />
                  <h4>{t('eventDay.strip_windows_title')}</h4>
                  <DayStripWindowsPanel
                    dayId={selected.id}
                    date={selected.date}
                    stripCount={selected.stripCount}
                    windows={windows}
                    onChanged={() => void loadDay()}
                  />
                </>
              )}
            </>
          )}
        </section>
      </div>
    </Modal>
  );
};

export default EventDayModal;
