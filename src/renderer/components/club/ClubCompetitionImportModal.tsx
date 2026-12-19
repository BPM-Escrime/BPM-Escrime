/**
 * BPM - Escrime - Mode Club (docs/adr/0100) : import d'un `.bpm` de compétition dans les combats
 * du club. Fichier choisi par la plateforme, aperçu sans écriture (getClubCompetitionImportPreview),
 * correspondance tireurs ↔ membres, import par le contrat (importClubCompetition). Réglage de la
 * pondération des compétitions, imports précédents et annulation.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileUp, Trash2 } from 'lucide-react';
import { ApiError } from '../../../shared/api/client';
import type {
  Club,
  ClubCompetitionImport,
  ClubCompetitionPreview,
  ClubCompetitionPreviewFencer,
  ClubMember,
} from '../../../shared/types/club';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { DATA_FILE_FILTERS, openDataFile, useFilesApi } from '../../api/filesApi';
import { usePlatform } from '../../platform/PlatformContext';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';
import EncryptedBpmPrompt from '../EncryptedBpmPrompt';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';

const IGNORE = '';
const CREATE = '__create__';

interface Props {
  clubId: string;
  members: ClubMember[];
  onClose: () => void;
  /** Après un import ou une annulation : les statistiques se rechargent */
  onChanged: () => void;
}

interface Loaded {
  fileName: string;
  content: string;
  password?: string;
  preview: ClubCompetitionPreview;
}

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Choix initial d'un tireur : membre rapproché, sinon ignoré */
const initialChoice = (f: ClubCompetitionPreviewFencer): string =>
  f.status === 'matched' && f.memberId ? f.memberId : IGNORE;

export const ClubCompetitionImportModal: React.FC<Props> = ({
  clubId,
  members,
  onClose,
  onChanged,
}) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const club = useClubApi();
  const files = useFilesApi();
  const platform = usePlatform();
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [needPassword, setNeedPassword] = useState<{ fileName: string; content: string } | null>(
    null
  );
  const [chosenRefs, setChosenRefs] = useState<Set<string>>(new Set());
  const [choices, setChoices] = useState<Record<string, string>>({});
  // Tireurs dont l'utilisateur a fait un choix (seuls ceux-là sont gardés pour les imports suivants)
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [onlyToDecide, setOnlyToDecide] = useState(true);
  const [imports, setImports] = useState<ClubCompetitionImport[]>([]);
  const [clubInfo, setClubInfo] = useState<Club | null>(null);
  const [weightText, setWeightText] = useState('');

  const refresh = useCallback(async () => {
    const [list, c] = await Promise.all([
      club.listCompetitionImports(clubId),
      club.getClub(clubId),
    ]);
    setImports(list);
    setClubInfo(c);
    setWeightText(c?.competitionWeight ? String(c.competitionWeight) : '');
  }, [club, clubId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const statusLabel = (status: ClubCompetitionPreviewFencer['status']) =>
    status === 'matched'
      ? t('clubCompetition.status_matched')
      : status === 'ambiguous'
        ? t('clubCompetition.status_ambiguous')
        : t('clubCompetition.status_unknown');

  const memberName = useMemo(() => {
    const byId = new Map(members.map(m => [m.id, `${m.lastName} ${m.firstName}`]));
    return (id: string) => byId.get(id) ?? '?';
  }, [members]);
  const sortedMembers = useMemo(
    () =>
      [...members].sort((a, b) =>
        `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)
      ),
    [members]
  );

  /** Lit le fichier (aperçu) ; archive chiffrée : invite du mot de passe */
  const load = useCallback(
    async (fileName: string, content: string, password?: string) => {
      const preview = await files.club.competitionPreview(clubId, content, { password });
      const refs = preview.competitions
        .filter(c => !c.isTeamEvent && !c.alreadyImported && c.bouts > 0)
        .map(c => c.ref);
      const init: Record<string, string> = {};
      for (const c of preview.competitions)
        for (const f of c.fencers) init[f.key] = initialChoice(f);
      setLoaded({ fileName, content, password, preview });
      setChosenRefs(new Set(refs));
      setChoices(init);
      setTouched(new Set());
      setNeedPassword(null);
    },
    [files, clubId]
  );

  const pickFile = async () => {
    setBusy(true);
    try {
      const picked = await openDataFile(platform, {
        title: t('clubCompetition.pick_file'),
        filters: DATA_FILE_FILTERS.bpm,
      });
      if (!picked) return;
      try {
        await load(picked.name, picked.content);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'password_required') {
          setNeedPassword({ fileName: picked.name, content: picked.content });
          return;
        }
        throw e;
      }
    } catch (e) {
      showToast(errText(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleRef = (ref: string) =>
    setChosenRefs(cur => {
      const next = new Set(cur);
      if (next.has(ref)) next.delete(ref);
      else next.add(ref);
      return next;
    });

  /** Tireurs de toutes les épreuves choisies, une ligne par clé */
  const fencers = useMemo(() => {
    const seen = new Map<string, ClubCompetitionPreviewFencer>();
    for (const c of loaded?.preview.competitions ?? []) {
      if (!chosenRefs.has(c.ref)) continue;
      for (const f of c.fencers) if (!seen.has(f.key)) seen.set(f.key, f);
    }
    return [...seen.values()];
  }, [loaded, chosenRefs]);
  // Un cas ambigu n'est jamais résolu seul : choix explicite exigé (ADR-0100)
  const undecided = fencers.filter(f => f.status === 'ambiguous' && !touched.has(f.key)).length;
  const visibleFencers = onlyToDecide ? fencers.filter(f => f.status !== 'matched') : fencers;

  const confirmImport = async () => {
    if (!loaded || chosenRefs.size === 0) return;
    setBusy(true);
    try {
      // Correspondances validées : tout choix qui diffère du rapprochement automatique
      // Les membres à créer partent avec l'import : une seule transaction (ADR-0100)
      const mappings: Record<string, string | null> = {};
      const newMembers: { key: string; firstName: string; lastName: string; license?: string }[] =
        [];
      for (const f of fencers) {
        if (!touched.has(f.key)) continue;
        const choice = choices[f.key] ?? IGNORE;
        if (choice === CREATE) {
          newMembers.push({
            key: f.key,
            firstName: f.firstName,
            lastName: f.lastName,
            ...(f.license ? { license: f.license } : {}),
          });
        } else {
          mappings[f.key] = choice === IGNORE ? null : choice;
        }
      }
      const report = await files.club.importCompetition({
        clubId,
        content: loaded.content,
        password: loaded.password,
        competitions: [...chosenRefs],
        mappings,
        newMembers,
        fileName: loaded.fileName,
      });
      showToast(
        report.alreadyImported
          ? t('clubCompetition.already_file')
          : t('clubCompetition.imported', {
              bouts: report.import.bouts,
              members: report.import.members,
              duplicates: report.duplicates,
            }),
        report.alreadyImported ? 'info' : 'success'
      );
      setLoaded(null);
      await refresh();
      onChanged();
    } catch (e) {
      showToast(errText(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeImport = async (imp: ClubCompetitionImport) => {
    const ok = await confirm({
      message: t('clubCompetition.delete_confirm', { file: imp.fileName || imp.id }),
      confirmLabel: t('actions.delete'),
    });
    if (!ok) return;
    try {
      await club.deleteCompetitionImport(imp.id);
      await refresh();
      onChanged();
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };

  const saveWeight = async (enabled: boolean, text: string) => {
    const n = Number(text.replace(',', '.'));
    const value = enabled ? (Number.isFinite(n) && n > 0 ? n : 1) : null;
    try {
      await club.updateClub(clubId, { competitionWeight: value });
      await refresh();
      onChanged();
    } catch (e) {
      showToast(errText(e), 'error');
    }
  };
  const weightOn = !!clubInfo?.competitionWeight;

  return (
    <>
      <Modal
        title={t('clubCompetition.title')}
        onClose={onClose}
        size="xl"
        scroll
        footer={
          <>
            <Button onClick={onClose}>{t('actions.close')}</Button>
            {loaded && (
              <Button
                variant="primary"
                loading={busy}
                disabled={chosenRefs.size === 0}
                disabledReason={
                  undecided > 0 ? t('clubCompetition.undecided', { count: undecided }) : undefined
                }
                onClick={() => void confirmImport()}
              >
                {t('clubCompetition.import_n', { count: chosenRefs.size })}
              </Button>
            )}
          </>
        }
      >
        <p className="club-muted">{t('clubCompetition.help')}</p>
        <div className="club-row">
          <Button
            icon={<FileUp size={15} aria-hidden="true" />}
            loading={busy && !loaded}
            onClick={() => void pickFile()}
          >
            {t('clubCompetition.pick_file')}
          </Button>
          {loaded && (
            <span className="text-sm text-muted">
              {t('clubCompetition.file_label', { file: loaded.fileName })}
            </span>
          )}
        </div>

        {loaded && (
          <section aria-label={t('clubCompetition.competitions_title')}>
            {loaded.preview.alreadyImported && (
              <p className="badge badge-warning">{t('clubCompetition.already_file')}</p>
            )}
            {loaded.preview.competitions.length === 0 && (
              <p className="club-muted">{t('clubCompetition.no_competition')}</p>
            )}
            <ul className="club-list">
              {loaded.preview.competitions.map(c => {
                const skipped = Object.values(c.skipped).reduce((a, b) => a + b, 0);
                const disabled = c.isTeamEvent || c.bouts === 0;
                return (
                  <li key={c.ref}>
                    <label className="club-row">
                      <input
                        type="checkbox"
                        checked={chosenRefs.has(c.ref)}
                        disabled={disabled}
                        onChange={() => toggleRef(c.ref)}
                      />
                      <span className="font-medium">{c.title}</span>
                      <span className="text-sm text-muted">
                        {c.date}
                        {c.category ? ` · ${c.category}` : ''}
                      </span>
                      {c.alreadyImported && (
                        <span className="badge badge-warning">
                          {t('clubCompetition.competition_imported')}
                        </span>
                      )}
                      <span className="text-sm text-muted">
                        {c.isTeamEvent
                          ? t('clubCompetition.team_event')
                          : t('clubCompetition.counts', {
                              bouts: c.bouts,
                              skipped,
                              duplicates: c.duplicates,
                            })}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>

            {fencers.length > 0 && (
              <>
                <h3>{t('clubCompetition.fencers_title')}</h3>
                <p className="club-muted">{t('clubCompetition.decisions_help')}</p>
                {undecided > 0 && (
                  <p role="alert" className="badge badge-warning">
                    {t('clubCompetition.undecided', { count: undecided })}
                  </p>
                )}
                <label className="club-row">
                  <input
                    type="checkbox"
                    checked={onlyToDecide}
                    onChange={e => setOnlyToDecide(e.target.checked)}
                  />
                  {t('clubCompetition.only_to_decide')}
                </label>
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">{t('clubCompetition.col_fencer')}</th>
                      <th scope="col">{t('fencer.license')}</th>
                      <th scope="col">{t('clubCompetition.col_club')}</th>
                      <th scope="col">{t('clubCompetition.col_status')}</th>
                      <th scope="col">{t('clubCompetition.col_member')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleFencers.map(f => {
                      const candidates = new Set(f.candidateIds ?? []);
                      return (
                        <tr key={f.key}>
                          <td className="font-medium">{f.name}</td>
                          <td className="text-sm text-muted">{f.license || '-'}</td>
                          <td className="text-sm text-muted">{f.club || '-'}</td>
                          <td>
                            <span
                              className={
                                f.status === 'matched'
                                  ? 'badge badge-success'
                                  : f.status === 'ambiguous'
                                    ? 'badge badge-warning'
                                    : 'badge'
                              }
                            >
                              {statusLabel(f.status)}
                            </span>
                          </td>
                          <td>
                            <select
                              className="form-input"
                              aria-label={t('clubCompetition.member_for', { name: f.name })}
                              value={choices[f.key] ?? IGNORE}
                              onChange={e => {
                                const v = e.target.value;
                                setChoices(cur => ({ ...cur, [f.key]: v }));
                                setTouched(cur => new Set(cur).add(f.key));
                              }}
                            >
                              <option value={IGNORE}>{t('clubCompetition.choice_ignore')}</option>
                              <option value={CREATE}>{t('clubCompetition.choice_create')}</option>
                              {sortedMembers
                                .filter(m => candidates.size === 0 || candidates.has(m.id))
                                .map(m => (
                                  <option key={m.id} value={m.id}>
                                    {memberName(m.id)}
                                  </option>
                                ))}
                              {candidates.size > 0 && (
                                <optgroup label={t('clubCompetition.choice_others')}>
                                  {sortedMembers
                                    .filter(m => !candidates.has(m.id))
                                    .map(m => (
                                      <option key={m.id} value={m.id}>
                                        {memberName(m.id)}
                                      </option>
                                    ))}
                                </optgroup>
                              )}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </>
            )}
          </section>
        )}

        <h3>{t('clubCompetition.weight_title')}</h3>
        <p className="club-muted">{t('clubCompetition.weight_help')}</p>
        <div className="club-row">
          <label className="club-row">
            <input
              type="checkbox"
              checked={weightOn}
              onChange={e => void saveWeight(e.target.checked, weightText || '1')}
            />
            {t('clubCompetition.weight_enable')}
          </label>
          <label className="form-label">
            {t('clubCompetition.weight_coef')}
            <input
              className="form-input"
              type="number"
              min={0.1}
              max={10}
              step={0.1}
              disabled={!weightOn}
              value={weightText}
              onChange={e => setWeightText(e.target.value)}
              onBlur={() => weightOn && void saveWeight(true, weightText)}
            />
          </label>
        </div>

        <h3>{t('clubCompetition.history_title')}</h3>
        {imports.length === 0 ? (
          <p className="club-muted">{t('clubCompetition.history_empty')}</p>
        ) : (
          <ul className="club-list">
            {imports.map(imp => (
              <li key={imp.id} className="club-row">
                <span className="font-medium">{imp.fileName || imp.id}</span>
                <span className="text-sm text-muted">
                  {t('clubCompetition.history_item', {
                    date: imp.importedAt.slice(0, 10),
                    competitions: imp.competitions.length,
                    bouts: imp.bouts,
                  })}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<Trash2 size={14} aria-hidden="true" />}
                  aria-label={t('clubCompetition.delete_import')}
                  onClick={() => void removeImport(imp)}
                />
              </li>
            ))}
          </ul>
        )}
      </Modal>
      {needPassword && (
        <EncryptedBpmPrompt
          fileName={needPassword.fileName}
          onCancel={() => setNeedPassword(null)}
          onSubmit={password => load(needPassword.fileName, needPassword.content, password)}
        />
      )}
    </>
  );
};
