/**
 * BPM - Escrime - Competition Properties Modal
 * Licensed under GPL-3.0
 */

import React, { useEffect, useState } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  HINT,
  HINT_INDENT,
  CHECK_LABEL_SM,
  MR,
  SM,
  GRID2,
} from './competitionPropertiesModal.styles';
import {
  Competition,
  Weapon,
  Gender,
  Category,
  CompetitionSettings,
  type RefereeRolesSettings,
} from '../../shared/types';
import {
  fromRoundChoice,
  fromRoundOfChoice,
  mergeRefereeing,
  resolveRefereeRoles,
  ROLE_ROUND_CHOICES,
} from '../../shared/domain/referees/refereeingSettings';
import { useTranslation } from '../hooks/useTranslation';
import { useStationApi } from '../api/stationApi';
import { usePlatform } from '../platform/PlatformContext';
import { useDirectoryRefusal } from '../hooks/useDirectoryRefusal';
import { GREG_DEFAULT_LEVEL, GREG_LEVELS, GregLevel } from '../../shared/utils/gregPublication';
import { flatSettingsOf, formulaOf, type FormulaV2 } from '../../shared/domain/formula/formulaV2';
import { applyCoherenceV2, formulaViewV2 } from '../../shared/domain/formula/formulaV2Operations';
import { operationsBetweenV2 } from '../../shared/domain/formula/formulaV2Diff';
import { Button } from './common/Button';
import { FormulaEditor } from './formula/FormulaEditor';
import { useFormulaPreview } from '../hooks/useFormulaPreview';
import { useBpmClient } from '../api/BpmClientContext';
import { loadCompetition } from '../api/competitionMapping';
import { useToast } from './Toast';
import { ApiError } from '../../shared/api/client';
import { isoDay, localToday } from '../../shared/utils/birthDate';
import { CompetitionColorField } from './competition/CompetitionColorField';
import { DEFAULT_COMPETITION_COLOR } from '../../shared/domain/competition/competitionColor';
import { useIsClientStation } from './app/ClientConnectionControl';

/** Libellés des tours de départ des rôles (clés statiques) */
const ROUND_KEYS = {
  64: 'properties.roles_round_64',
  32: 'properties.roles_round_32',
  16: 'properties.roles_round_16',
  8: 'properties.roles_round_8',
  4: 'properties.roles_round_4',
  2: 'properties.roles_round_2',
} as const;

/** Onglet de la fenêtre, ouvert directement depuis le menu Actions du bandeau (#2541) */
export type PropertiesTab = 'general' | 'formula' | 'refereeing';

interface CompetitionPropertiesModalProps {
  competition: Competition;
  /** Onglet ouvert à l'affichage ; Formule absente en aperçu de formule → Informations générales */
  initialTab?: PropertiesTab;
  onSave: (updates: Partial<Competition>) => void;
  onClose: () => void;
}

const CompetitionPropertiesModal: React.FC<CompetitionPropertiesModalProps> = ({
  competition,
  initialTab = 'general',
  onSave,
  onClose,
}) => {
  const modalRef = useFocusTrap<HTMLDivElement>(true, onClose);
  const { t } = useTranslation();
  // Nouvelle interface de formule (aperçu) : la formule passe dans Organisation (#2013 D11)
  const formulaPreview = useFormulaPreview();
  const [title, setTitle] = useState(competition.title);
  const [date, setDate] = useState(isoDay(competition.date) ?? localToday());
  const [location, setLocation] = useState(competition.location || '');
  const [organizer, setOrganizer] = useState(competition.organizer || '');
  const [color, setColor] = useState(competition.color || DEFAULT_COMPETITION_COLOR);
  const [weapon, setWeapon] = useState<Weapon>(competition.weapon);
  const [gender, setGender] = useState<Gender>(competition.gender);
  const [category, setCategory] = useState<Category>(competition.category);

  // Formule v2 de l'épreuve, quelle que soit l'arme (ADR-0036, amendée le 2026-11-30, PR 3) :
  // écrite par la commande de formule, comme la fenêtre de formule
  const client = useBpmClient();
  const { showToast } = useToast();
  const [storedFormula] = useState<FormulaV2>(() => formulaOf(competition));
  const [formula, setFormula] = useState<FormulaV2>(storedFormula);
  const [saving, setSaving] = useState(false);
  // Signature des matchs de tableau : onglet Arbitrage (#2013, Q10)
  const [signTableauMatches, setSignTableauMatches] = useState(
    competition.settings?.signTableauMatches ?? false
  );
  // Relevé après changement de catégorie / arme : « Garder » masque l'alerte
  const [coherenceKept, setCoherenceKept] = useState(false);

  const [refereeFeatureEnabled, setRefereeFeatureEnabled] = useState(
    competition.settings?.refereeFeatureEnabled ?? false
  );
  const [blackCardEnabled, setBlackCardEnabled] = useState(
    competition.settings?.blackCardEnabled ?? false
  );
  const [trainerCommentsEnabled, setTrainerCommentsEnabled] = useState(
    competition.settings?.trainerCommentsEnabled ?? false
  );
  const [expertMode, setExpertMode] = useState(competition.settings?.expertMode ?? true);
  // Dossier propre de l'épreuve sur ce poste (docs/adr/0030) : réglage du poste, enregistré
  // dès le choix par le contrat ; vide = dossier du poste. Section absente hors bureau et à
  // la création (épreuve sans identifiant : réglable ensuite dans ses propriétés), et sur un
  // poste client : l'épreuve est sauvegardée par le poste serveur, qui l'héberge (#2725).
  const station = useStationApi();
  const { desktop: platformDesktop } = usePlatform();
  const refuseDir = useDirectoryRefusal();
  const clientStation = useIsClientStation();
  const desktop = competition.id && clientStation === false ? platformDesktop : undefined;
  const [backupDir, setBackupDir] = useState('');
  useEffect(() => {
    if (!desktop) return;
    station.backup
      .getCompetitionDir(competition.id)
      .then(r => setBackupDir(r.dir ?? ''))
      .catch(() => undefined);
  }, [desktop, station, competition.id]);
  // Niveau GREG de la publication des résultats (#1328) ; absent = Autre
  const [gregLevel, setGregLevel] = useState<GregLevel>(
    competition.settings?.gregLevel ?? GREG_DEFAULT_LEVEL
  );
  // Refus de la commande : toast, le dossier affiché reste le précédent (#2260)
  const chooseBackupDir = async () => {
    let dir: string | null | undefined;
    try {
      dir = await desktop?.pickDirectory({ title: t('properties.backup_dir_choose') });
      if (!dir) return;
      const r = await station.backup.setCompetitionDir(competition.id, dir);
      setBackupDir(r.dir ?? '');
    } catch (e) {
      refuseDir(e, dir);
    }
  };
  const clearBackupDir = async () => {
    try {
      const r = await station.backup.resetCompetitionDir(competition.id);
      setBackupDir(r.dir ?? '');
    } catch (e) {
      refuseDir(e);
    }
  };
  // Rôles posés par l'affectation automatique (docs/adr/0084 §4, §9) : écrits par
  // setRefereeingSettings, champs modifiés seulement. maxRefereesPerMatch, relu en
  // compatibilité par le moteur, se lit « tout le tableau » ; il n'est plus écrit.
  const [storedRoles] = useState(() =>
    resolveRefereeRoles(competition.settings?.refereeing?.roles, competition.settings)
  );
  const [assistantPools, setAssistantPools] = useState(storedRoles.assistant.pools);
  const [assistantFrom, setAssistantFrom] = useState(
    fromRoundChoice(storedRoles.assistant.fromRound)
  );
  const [videoFrom, setVideoFrom] = useState(fromRoundChoice(storedRoles.video.fromRound));

  /** Rôles modifiés depuis l'ouverture (champs changés seulement) ; null : rien à écrire */
  const rolesChanges = (): RefereeRolesSettings | null => {
    const assistant: NonNullable<RefereeRolesSettings['assistant']> = {};
    if (assistantPools !== storedRoles.assistant.pools) assistant.pools = assistantPools;
    if (assistantFrom !== fromRoundChoice(storedRoles.assistant.fromRound))
      assistant.fromRound = fromRoundOfChoice(assistantFrom);
    const video: NonNullable<RefereeRolesSettings['video']> = {};
    if (videoFrom !== fromRoundChoice(storedRoles.video.fromRound))
      video.fromRound = fromRoundOfChoice(videoFrom);
    const patch: RefereeRolesSettings = {
      ...(Object.keys(assistant).length ? { assistant } : {}),
      ...(Object.keys(video).length ? { video } : {}),
    };
    return Object.keys(patch).length ? patch : null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setActiveTab('general');
      return;
    }
    // Formule modifiée : épreuve enregistrée, commande de formule (même arme) puis réglages relus ;
    // à la création (pas encore d'épreuve), la formule part avec les réglages
    const operations = operationsBetweenV2(storedFormula, formula);
    let base: Partial<CompetitionSettings> = competition.settings || {};
    if (operations.length > 0 && competition.id && weapon === competition.weapon) {
      setSaving(true);
      try {
        await client.call('updateCompetitionFormula', {
          competitionId: competition.id,
          operations,
        });
        base = (await loadCompetition(client, competition.id))?.settings ?? base;
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : String(err), 'error');
        setSaving(false);
        return;
      }
      setSaving(false);
    } else if (operations.length > 0 && !competition.id) {
      base = { ...base, ...flatSettingsOf(formula), formula };
    }

    // Rôles des arbitres : par la commande des réglages d'arbitrage, champs modifiés seulement ;
    // à la création (épreuve sans identifiant), ils partent avec les réglages
    const rolesPatch = rolesChanges();
    if (rolesPatch && competition.id) {
      setSaving(true);
      try {
        await client.call('setRefereeingSettings', {
          competitionId: competition.id,
          roles: rolesPatch,
        });
        base = (await loadCompetition(client, competition.id))?.settings ?? base;
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : String(err), 'error');
        setSaving(false);
        return;
      }
      setSaving(false);
    } else if (rolesPatch) {
      base = {
        ...base,
        refereeing: mergeRefereeing(base.refereeing, { roles: rolesPatch }),
      };
    }

    const settings: CompetitionSettings = {
      ...base,
      signTableauMatches,
      manualRanking: competition.settings?.manualRanking ?? false,
      defaultRanking: competition.settings?.defaultRanking ?? 9999,
      randomScore: competition.settings?.randomScore ?? false,
      minTeamSize: competition.settings?.minTeamSize ?? 3,
      refereeFeatureEnabled,
      blackCardEnabled,
      trainerCommentsEnabled,
      expertMode,
      gregLevel,
    } as CompetitionSettings;

    onSave({
      title,
      date: new Date(date),
      location,
      organizer,
      color,
      weapon,
      gender,
      category,
      settings,
    });
    onClose();
  };

  // Cohérence avec la catégorie, jugée sur la formule v2 (vide pour l'arme « Autre »)
  const coherenceIssues = formulaViewV2({
    weapon,
    category,
    settings: { ...competition.settings, formula },
  }).coherence;
  const contextChanged = category !== competition.category || weapon !== competition.weapon;

  type TabId = PropertiesTab;
  const TABS: { id: TabId; label: string }[] = [
    { id: 'general', label: t('properties.general_info') },
    ...(formulaPreview ? [] : [{ id: 'formula' as const, label: t('properties.formula') }]),
    { id: 'refereeing', label: t('properties.refereeing') },
  ];
  const [selectedTab, setActiveTab] = useState<TabId>(initialTab);
  // Réglage d'aperçu relu après l'ouverture : onglet Formule absent → Informations générales
  const activeTab: TabId = selectedTab === 'formula' && formulaPreview ? 'general' : selectedTab;

  function renderGeneral() {
    return (
      <div>
        {desktop && (
          <div className="form-group">
            <label>{t('properties.backup_dir_label')}</label>
            <p style={HINT}>{t('properties.backup_dir_hint')}</p>
            <p style={HINT} data-testid="competition-backup-dir">
              <code>{backupDir || t('properties.backup_dir_none')}</code>
            </p>
            <div className="u-row">
              <Button type="button" style={SM} onClick={() => void chooseBackupDir()}>
                {t('properties.backup_dir_choose')}
              </Button>
              {backupDir && (
                <Button type="button" style={SM} onClick={() => void clearBackupDir()}>
                  {t('properties.backup_dir_clear')}
                </Button>
              )}
            </div>
          </div>
        )}
        <div className="form-group">
          <label htmlFor="title">{t('competition.title')}</label>
          <input
            type="text"
            id="title"
            className="form-input"
            value={title}
            onChange={e => setTitle(e.target.value)}
            required
          />
        </div>

        <div style={GRID2}>
          <div className="form-group">
            <label htmlFor="date">{t('competition.date')}</label>
            <input
              type="date"
              id="date"
              className="form-input"
              value={date}
              onChange={e => setDate(e.target.value)}
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="location">{t('competition.location')}</label>
            <input
              type="text"
              id="location"
              className="form-input"
              value={location}
              onChange={e => setLocation(e.target.value)}
            />
          </div>
        </div>

        <div className="form-group">
          <label htmlFor="organizer">{t('competition.organizer')}</label>
          <input
            type="text"
            id="organizer"
            className="form-input"
            value={organizer}
            onChange={e => setOrganizer(e.target.value)}
          />
        </div>
        <CompetitionColorField id="competition-color" value={color} onChange={setColor} />
        <div className="form-group">
          <label htmlFor="greg-level">{t('properties.greg_level_label')}</label>
          <select
            id="greg-level"
            className="form-input form-select"
            value={gregLevel}
            onChange={e => setGregLevel(e.target.value as GregLevel)}
          >
            {GREG_LEVELS.map(code => (
              <option key={code} value={code}>
                {t(`properties.greg_level_${code}`)}
              </option>
            ))}
          </select>
          <div style={HINT}>{t('properties.greg_level_hint')}</div>
        </div>
        <div className="is-80ae82">
          <div className="form-group">
            <label htmlFor="weapon">{t('competition.weapon')}</label>
            <select
              id="weapon"
              className="form-input form-select"
              value={weapon}
              onChange={e => {
                const w = e.target.value as Weapon;
                setWeapon(w);
                if (w === Weapon.LASER) setGender(Gender.MIXED);
              }}
            >
              <option value="E">{t('weapons.epee')}</option>
              <option value="F">{t('weapons.foil')}</option>
              <option value="S">{t('weapons.sabre')}</option>
              <option value="L">{t('weapons.laser')}</option>
              <option value="C">
                {formulaPreview ? t('weapons.other') : t('properties.weapon_custom')}
              </option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="gender">{t('competition.gender')}</label>
            <select
              id="gender"
              className="form-input form-select"
              value={gender}
              onChange={e => setGender(e.target.value as Gender)}
            >
              <option value="M">{t('genders.male')}</option>
              <option value="F">{t('genders.female')}</option>
              <option value="X">{t('genders.mixed')}</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="category">{t('competition.category')}</label>
            <select
              id="category"
              className="form-input form-select"
              value={category}
              onChange={e => setCategory(e.target.value as Category)}
            >
              <option value={Category.U9}>{t('categories.U9')}</option>
              <option value={Category.U11}>{t('categories.U11')}</option>
              <option value={Category.U13}>{t('categories.U13')}</option>
              <option value={Category.U15}>{t('categories.U15')}</option>
              <option value={Category.U17}>{t('categories.U17')}</option>
              <option value={Category.U20}>{t('categories.U20')}</option>
              <option value={Category.U23}>{t('categories.U23')}</option>
              <option value={Category.SENIOR}>{t('categories.senior')}</option>
              <option value={Category.V35}>{t('categories.V35')}</option>
              <option value={Category.V1}>{t('categories.V1')}</option>
              <option value={Category.V2}>{t('categories.V2')}</option>
              <option value={Category.V3}>{t('categories.V3')}</option>
              <option value={Category.V4}>{t('categories.V4')}</option>
            </select>
          </div>
        </div>
        {contextChanged && !coherenceKept && coherenceIssues.length > 0 && (
          <div
            className="formula-coherence has-issues"
            role="alert"
            data-testid="coherence-category-alert"
          >
            <p>{t('properties.coherence_category_changed', { count: coherenceIssues.length })}</p>
            <div className="u-row mt-2">
              <Button
                type="button"
                variant="primary"
                style={SM}
                onClick={() => setFormula(applyCoherenceV2(formula, coherenceIssues))}
              >
                {t('properties.coherence_apply_all')}
              </Button>
              <Button type="button" style={SM} onClick={() => setCoherenceKept(true)}>
                {t('properties.coherence_keep')}
              </Button>
              {!formulaPreview && (
                <Button type="button" style={SM} onClick={() => setActiveTab('formula')}>
                  {t('properties.coherence_show')}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  function renderFormula() {
    return (
      <FormulaEditor
        weapon={weapon}
        category={category}
        gender={gender}
        formula={formula}
        onChange={setFormula}
        fencerCount={competition.fencerCount || 32}
        isTeamEvent={!!competition.isTeamEvent}
        fromSplit={!!competition.settings?.splitFromCompetitionId}
        stored={competition.id ? storedFormula : undefined}
      />
    );
  }

  /** Choix d'un tour de départ : jamais, tout le tableau, ou un tour (docs/adr/0084 §4) */
  function renderRoundOptions() {
    return (
      <>
        <option value="never">{t('properties.roles_never')}</option>
        <option value="all">{t('properties.roles_whole_tableau')}</option>
        {ROLE_ROUND_CHOICES.map(n => (
          <option key={n} value={String(n)}>
            {t(ROUND_KEYS[n])}
          </option>
        ))}
      </>
    );
  }

  function renderRefereeing() {
    return (
      <div>
        <div className="form-group">
          <label>
            <input
              type="checkbox"
              checked={signTableauMatches}
              onChange={e => setSignTableauMatches(e.target.checked)}
              style={MR}
            />
            {t('competition.sign_tableau_matches_label')}
          </label>
          <small style={HINT_INDENT}>{t('competition.sign_tableau_matches_description')}</small>
        </div>
        <div className="form-group">
          <label style={CHECK_LABEL_SM}>
            <input
              type="checkbox"
              checked={refereeFeatureEnabled}
              onChange={e => setRefereeFeatureEnabled(e.target.checked)}
            />
            {t('properties.referees_enable')}
          </label>
          <small style={HINT_INDENT}>{t('properties.referees_enable_hint')}</small>
        </div>
        <div className="form-group is-342d98">
          <label style={CHECK_LABEL_SM}>
            <input
              type="checkbox"
              checked={blackCardEnabled}
              onChange={e => setBlackCardEnabled(e.target.checked)}
            />
            {t('properties.black_card_enable')}
          </label>
          <small style={HINT_INDENT}>{t('properties.black_card_hint')}</small>
        </div>
        <div className="form-group is-342d98">
          <label style={CHECK_LABEL_SM}>
            <input
              type="checkbox"
              checked={trainerCommentsEnabled}
              onChange={e => setTrainerCommentsEnabled(e.target.checked)}
            />
            {t('properties.trainers_enable')}
          </label>
          <small style={HINT_INDENT}>{t('properties.trainers_hint')}</small>
        </div>
        <div className="form-group is-342d98">
          <label style={CHECK_LABEL_SM}>
            <input
              type="checkbox"
              checked={expertMode}
              onChange={e => setExpertMode(e.target.checked)}
            />
            {t('properties.expert_mode')}
          </label>
          <small style={HINT_INDENT}>{t('properties.expert_mode_hint')}</small>
        </div>
        <div className="form-group">
          <label>{t('properties.roles_title')}</label>
          <p style={HINT}>{t('properties.roles_hint')}</p>
        </div>
        <div className="form-group">
          <label style={CHECK_LABEL_SM}>
            <input
              type="checkbox"
              checked={assistantPools}
              onChange={e => setAssistantPools(e.target.checked)}
            />
            {t('properties.roles_assistant_pools')}
          </label>
          <small style={HINT_INDENT}>{t('properties.roles_assistant_pools_hint')}</small>
        </div>
        <div className="form-group">
          <label htmlFor="rolesAssistantFrom" style={{ ...SM, color: 'var(--color-text)' }}>
            {t('properties.roles_assistant_from')}
          </label>
          <select
            id="rolesAssistantFrom"
            className="form-input"
            value={assistantFrom}
            onChange={e => setAssistantFrom(e.target.value)}
          >
            {renderRoundOptions()}
          </select>
        </div>
        <div className="form-group">
          <label htmlFor="rolesVideoFrom" style={{ ...SM, color: 'var(--color-text)' }}>
            {t('properties.roles_video_from')}
          </label>
          <select
            id="rolesVideoFrom"
            className="form-input"
            value={videoFrom}
            onChange={e => setVideoFrom(e.target.value)}
          >
            {renderRoundOptions()}
          </select>
        </div>
      </div>
    );
  }

  // Clic extérieur sans effet : fermeture via ✕ / Échap (#1033)
  return (
    <div className="modal-overlay">
      <div
        ref={modalRef}
        className="modal properties-modal"
        onClick={e => e.stopPropagation()}
        style={{
          maxWidth: weapon === Weapon.CUSTOM ? '96vw' : '800px',
          // Format à la carte : plus large pour que la simulation ne soit pas coupée (#1826)
          width: weapon === Weapon.CUSTOM ? '1280px' : undefined,
        }}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <h2>{t('menu.competition_properties')}</h2>
          <button className="btn-close" aria-label={t('actions.close')} onClick={onClose}>
            ×
          </button>
        </div>

        <form onSubmit={e => void handleSubmit(e)} className="modal-body">
          <div className="settings-layout">
            <nav className="settings-nav" role="tablist" aria-orientation="vertical">
              {TABS.map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  id={`properties-tab-${tab.id}`}
                  aria-selected={tab.id === activeTab}
                  aria-controls="properties-panel"
                  className={`settings-nav-item${tab.id === activeTab ? ' is-active' : ''}`}
                  onClick={() => setActiveTab(tab.id)}
                >
                  <span className="settings-nav-label">{tab.label}</span>
                </button>
              ))}
            </nav>
            <div
              className="settings-panel"
              id="properties-panel"
              role="tabpanel"
              aria-labelledby={`properties-tab-${activeTab}`}
            >
              {activeTab === 'general' && renderGeneral()}
              {activeTab === 'formula' && renderFormula()}
              {activeTab === 'refereeing' && renderRefereeing()}
            </div>
          </div>

          <div className="modal-footer">
            <Button type="button" onClick={onClose}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {t('properties.save')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default React.memo(CompetitionPropertiesModal);
