/**
 * BPM - Escrime - Edit Fencer Modal Component
 * Licensed under GPL-3.0
 */

import {
  FENCER_CATEGORIES,
  normalizeFencerCategory,
} from '../../shared/domain/fencers/fencerCategory';
import React, { Suspense, useId, useState } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useTranslation } from '../hooks/useTranslation';
import { Fencer, Gender, FencerStatus } from '../../shared/types';
import FencerPhoto from './FencerPhoto';
import NationalityPicker from './common/NationalityPicker';
import DepartmentPicker from './common/DepartmentPicker';
import { Button } from './common/Button';
import { useToast } from './Toast';
import { teamEntryComplete, teamEntryDraftOf, teamEntryUpdates } from './teamEntryDraft';
import { birthDateOf, isoDay } from '../../shared/utils/birthDate';

// Fiche d'équipe (ADR-0043), à la demande
const TeamEntryFields = React.lazy(() => import('./TeamEntryFields'));

interface EditFencerModalProps {
  fencer: Fencer;
  /** Entrée en équipes : libellés des niveaux (ADR-0043) */
  teamLevels?: readonly string[];
  onSave: (id: string, updates: Partial<Fencer>) => void;
  onClose: () => void;
}

const EditFencerModal: React.FC<EditFencerModalProps> = ({
  fencer,
  teamLevels,
  onSave,
  onClose,
}) => {
  const { t } = useTranslation();
  const uid = useId();
  const { showToast } = useToast();
  const modalRef = useFocusTrap<HTMLDivElement>(true, onClose);
  const [lastName, setLastName] = useState(fencer.lastName);
  const [firstName, setFirstName] = useState(fencer.firstName);
  const [gender, setGender] = useState<Gender>(fencer.gender);
  const [category, setCategory] = useState<string>(fencer.category ?? '');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [genderTouched, setGenderTouched] = useState(false);
  const [team, setTeam] = useState(() => teamEntryDraftOf(fencer));
  const [club, setClub] = useState(fencer.club || '');
  const [region, setRegion] = useState(fencer.region || '');
  const [department, setDepartment] = useState(fencer.department || '');
  const [nationality, setNationality] = useState(fencer.nationality || 'FRA');
  const [license, setLicense] = useState(fencer.license || '');
  const [birthDate, setBirthDate] = useState(() => isoDay(fencer.birthDate) ?? '');
  const [ranking, setRanking] = useState(fencer.ranking?.toString() || '');
  const [status, setStatus] = useState<FencerStatus>(fencer.status);
  const [handedness, setHandedness] = useState<'R' | 'L'>(fencer.handedness ?? 'R');
  const [photo, setPhoto] = useState<string | undefined>(fencer.photo);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (teamLevels && !teamEntryComplete(team)) {
      showToast(t('teamEntry.members_required'), 'warning');
      return;
    }

    onSave(fencer.id, {
      lastName: lastName.toUpperCase(),
      firstName,
      gender,
      club: club || undefined,
      region: region || undefined,
      department: department || undefined,
      nationality,
      license: license || undefined,
      ...(teamLevels ? {} : { birthDate: birthDateOf(birthDate) }),
      ranking: ranking ? parseInt(ranking) : undefined,
      status,
      photo,
      handedness,
      ...(teamLevels
        ? teamEntryUpdates({
            draft: team,
            initial: fencer,
            category: { value: category, touched: categoryTouched },
            gender: { value: gender, touched: genderTouched },
          })
        : { category: normalizeFencerCategory(category) }),
    });

    onClose();
  };

  // Fenêtre de saisie : pas de fermeture par un clic à côté (croix, Annuler ou Échap)
  return (
    <div className="modal-overlay">
      <div
        ref={modalRef}
        className="modal edit-fencer-modal-1"
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        <div className="modal-header">
          <h2>{t('editFencer.title')}</h2>
          <button className="btn-close" aria-label={t('actions.close')} onClick={onClose}>
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="edit-fencer-modal-2">
            <FencerPhoto
              photo={photo}
              firstName={firstName}
              lastName={lastName}
              onPhotoChange={setPhoto}
              editable
              size="medium"
            />
          </div>
          <p className="privacy-note privacy-note--center">{t('privacy.photo_consent')}</p>

          <div className="u-grid-2">
            <div className="form-group">
              <label className="form-label" htmlFor={`${uid}-last-name`}>
                {teamLevels ? t('teamEntry.team_name') : t('fencer.last_name')} *
              </label>
              <input
                id={`${uid}-last-name`}
                type="text"
                className="form-input"
                value={lastName}
                onChange={e => setLastName(e.target.value)}
                required
              />
            </div>

            {!teamLevels && (
              <div className="form-group">
                <label className="form-label" htmlFor={`${uid}-first-name`}>
                  {t('fencer.first_name')} *
                </label>
                <input
                  id={`${uid}-first-name`}
                  type="text"
                  className="form-input"
                  value={firstName}
                  onChange={e => setFirstName(e.target.value)}
                  required
                />
              </div>
            )}
          </div>

          {teamLevels && (
            <Suspense fallback={null}>
              <TeamEntryFields
                idPrefix="edit-fencer"
                draft={team}
                onChange={setTeam}
                levels={teamLevels}
              />
            </Suspense>
          )}

          <div className="u-grid-2">
            <div className="form-group">
              <label className="form-label" htmlFor={`${uid}-sex`}>
                {t('editFencer.sex')}
              </label>
              <select
                id={`${uid}-sex`}
                className="form-input form-select"
                value={gender}
                onChange={e => {
                  setGender(e.target.value as Gender);
                  setGenderTouched(true);
                }}
              >
                <option value={Gender.MALE}>{t('editFencer.male')}</option>
                <option value={Gender.FEMALE}>{t('editFencer.female')}</option>
                <option value={Gender.MIXED}>{t('genders.mixed')}</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="edit-fencer-category">
                {t('editFencer.category')}
              </label>
              <select
                id="edit-fencer-category"
                className="form-input form-select"
                value={category}
                onChange={e => {
                  setCategory(e.target.value);
                  setCategoryTouched(true);
                }}
              >
                <option value="">{t('editFencer.category_unknown')}</option>
                {FENCER_CATEGORIES.map(c => (
                  <option key={c} value={c}>
                    {t(`categories.${c === 'SEN' ? 'senior' : c}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor={`${uid}-status`}>
                {t('editFencer.status')}
              </label>
              <select
                id={`${uid}-status`}
                className="form-input form-select"
                value={status}
                onChange={e => setStatus(e.target.value as FencerStatus)}
              >
                <option value={FencerStatus.NOT_CHECKED_IN}>{t('status.not_checked_in')}</option>
                <option value={FencerStatus.CHECKED_IN}>{t('editFencer.checked_in')}</option>
                <option value={FencerStatus.FORFAIT}>{t('status.forfeit')}</option>
                <option value={FencerStatus.ABANDONED}>{t('status.abandoned')}</option>
                <option value={FencerStatus.EXCLUDED}>{t('status.excluded')}</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor={`${uid}-club`}>
              {t('fencer.club')}
            </label>
            <input
              id={`${uid}-club`}
              type="text"
              className="form-input"
              value={club}
              onChange={e => setClub(e.target.value)}
              placeholder={t('editFencer.club_ph')}
            />
          </div>

          <div className="u-grid-2">
            <div className="form-group">
              <label className="form-label" htmlFor={`${uid}-league`}>
                {t('fencer.league')}
              </label>
              <input
                id={`${uid}-league`}
                type="text"
                className="form-input"
                value={region}
                onChange={e => setRegion(e.target.value)}
                placeholder={t('editFencer.region_ph')}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="edit-fencer-department">
                {t('fencer.department')}
              </label>
              <DepartmentPicker
                id="edit-fencer-department"
                value={department}
                onChange={setDepartment}
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">{t('fencer.nationality')}</label>
            <NationalityPicker value={nationality} onChange={setNationality} />
          </div>

          <div className="u-grid-2">
            <div className="form-group">
              <label className="form-label" htmlFor={`${uid}-ranking`}>
                {t('fencer.ranking')}
              </label>
              <input
                id={`${uid}-ranking`}
                type="number"
                className="form-input"
                value={ranking}
                onChange={e => setRanking(e.target.value)}
                min="1"
                placeholder={t('editFencer.unranked')}
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor={`${uid}-license`}>
                {t('editFencer.license_no')}
              </label>
              <input
                id={`${uid}-license`}
                type="text"
                className="form-input"
                value={license}
                onChange={e => setLicense(e.target.value)}
              />
            </div>
          </div>

          {/* Date de naissance (fichiers FFF) ; équipe : celles des membres */}
          {!teamLevels && (
            <div className="form-group">
              <label className="form-label" htmlFor={`${uid}-birth-date`}>
                {t('fencer.birth_date')}
              </label>
              <input
                id={`${uid}-birth-date`}
                type="date"
                className="form-input"
                value={birthDate}
                onChange={e => setBirthDate(e.target.value)}
              />
            </div>
          )}

          {/* Latéralité modifiable (#1504) */}
          <div className="form-group">
            <label className="form-label" id="edit-fencer-handedness">
              {t('addFencer.handedness')}
            </label>
            <div className="u-row" role="radiogroup" aria-labelledby="edit-fencer-handedness">
              <label>
                <input
                  type="radio"
                  name="edit-handedness"
                  value="R"
                  checked={handedness === 'R'}
                  onChange={() => setHandedness('R')}
                />{' '}
                {t('addFencer.right')}
              </label>
              <label>
                <input
                  type="radio"
                  name="edit-handedness"
                  value="L"
                  checked={handedness === 'L'}
                  onChange={() => setHandedness('L')}
                />{' '}
                {t('addFencer.left')}
              </label>
            </div>
          </div>

          <div className="modal-footer">
            <Button type="button" onClick={onClose}>
              {t('actions.cancel')}
            </Button>
            <Button type="submit" variant="primary">
              {t('editFencer.save')}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default React.memo(EditFencerModal);
