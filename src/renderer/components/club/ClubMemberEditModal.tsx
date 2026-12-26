/**
 * BPM - Escrime - Mode Club (#1872) : fiche d'un membre, en création (« Nouveau membre »)
 * ou en correction (photo par fichier ou webcam, nom, prénom, surnom, licence, date de naissance,
 * latéralité, armes pratiquées, catégorie d'âge).
 * Présences, combats et code carte sont conservés à la modification.
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import type { ClubMember, ClubMemberInput } from '../../../shared/types/club';
import {
  AGE_CATEGORIES,
  memberAgeCategory,
  normalizeAgeCategory,
} from '../../../shared/utils/clubAge';
import { categoryLabel } from '../../../shared/utils/categoryLabel';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';
import { ToggleChip, ToggleChipGroup } from '../common/ToggleChip';
import { FencerPhoto } from '../FencerPhoto';
import type { ClubWeaponCode } from '../../../shared/utils/clubWeapon';
import { CLUB_WEAPON_CHOICES, clubWeaponLabel } from './ClubWeaponSelect';
import { ApiError } from '../../../shared/api/client';
import { localToday } from '../../../shared/utils/birthDate';
import { dateFormatLang, useDateFormat } from '../../services/dateFormat';

interface ClubMemberEditModalProps {
  /** Membre à corriger ; absent = création */
  member?: ClubMember | null;
  /** Enregistre les champs modifiés ; lève une exception en cas d'échec (affichée ici) */
  onSave?: (id: string, data: Partial<ClubMemberInput>) => Promise<void>;
  /** Crée le membre ; lève une exception en cas d'échec (affichée ici) */
  onCreate?: (data: ClubMemberInput) => Promise<void>;
  onClose: () => void;
}

export const ClubMemberEditModal: React.FC<ClubMemberEditModalProps> = ({
  member,
  onSave,
  onCreate,
  onClose,
}) => {
  const { t } = useTranslation();
  const dateLang = dateFormatLang(useDateFormat());
  const [lastName, setLastName] = useState(member?.lastName ?? '');
  const [firstName, setFirstName] = useState(member?.firstName ?? '');
  const [nickname, setNickname] = useState(member?.nickname ?? '');
  const [license, setLicense] = useState(member?.license ?? '');
  const [birthDate, setBirthDate] = useState(member?.birthDate ?? '');
  const [laterality, setLaterality] = useState<string>(member?.laterality ?? '');
  const [category, setCategory] = useState<string>(member?.category ?? '');
  const [weapons, setWeapons] = useState<ClubWeaponCode[]>(member?.weapons ?? []);
  const [photo, setPhoto] = useState<string | undefined>(member?.photo);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSubmit = !saving && (lastName.trim() !== '' || firstName.trim() !== '');
  /** Catégorie calculée à partir de la date de naissance, sinon choisie à la main */
  const computedCategory = birthDate
    ? memberAgeCategory({ birthDate })
    : normalizeAgeCategory(category);

  const submit = async () => {
    if (!canSubmit) return;
    setSaving(true);
    setError(null);
    try {
      const data: ClubMemberInput = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        // Chaîne vide : efface un surnom existant
        nickname: nickname.trim() || (member?.nickname ? '' : undefined),
        license: license.trim() || undefined,
        laterality: laterality === 'R' || laterality === 'L' ? laterality : undefined,
      };
      // Ordre canonique (F, E, S, L, A) ; liste vide envoyée seulement pour effacer
      if (weapons.length > 0 || (member?.weapons.length ?? 0) > 0)
        data.weapons = CLUB_WEAPON_CHOICES.filter(w => weapons.includes(w));
      // Photo envoyée seulement si changée ; null efface la photo existante
      if (photo !== member?.photo) data.photo = photo ?? null;
      if (birthDate) data.birthDate = birthDate;
      else if (computedCategory) data.category = computedCategory;
      if (member && onSave) await onSave(member.id, data);
      else if (onCreate) await onCreate(data);
      onClose();
    } catch (e) {
      // Refus traduit (ADR-0009) ; les autres gardent le message du moteur
      if (e instanceof ApiError && e.code === 'license_duplicate')
        setError(t(`apiError.${e.code}`));
      else setError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      closeOnOverlay={false}
      title={
        member
          ? `${t('actions.edit')} : ${member.firstName} ${member.lastName}`
          : t('club.new_member')
      }
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button onClick={onClose}>{t('actions.cancel')}</Button>
          <Button variant="primary" disabled={!canSubmit} onClick={() => void submit()}>
            {member ? t('actions.save') : t('actions.add')}
          </Button>
        </>
      }
    >
      <form
        className="club-member-edit"
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="club-member-edit-photo">
          <FencerPhoto
            photo={photo}
            firstName={firstName}
            lastName={lastName}
            size="large"
            onPhotoChange={setPhoto}
          />
        </div>
        <label className="form-label">
          {t('fencerList.col_last_name')}
          <input
            className="form-input"
            value={lastName}
            onChange={e => setLastName(e.target.value)}
            autoFocus
          />
        </label>
        <label className="form-label">
          {t('fencerList.col_first_name')}
          <input
            className="form-input"
            value={firstName}
            onChange={e => setFirstName(e.target.value)}
          />
        </label>
        <label className="form-label">
          {t('club.nickname')}
          <input
            className="form-input"
            value={nickname}
            maxLength={100}
            onChange={e => setNickname(e.target.value)}
          />
        </label>
        <label className="form-label">
          {t('fencer.license')}
          <input
            className="form-input"
            value={license}
            onChange={e => setLicense(e.target.value)}
          />
        </label>
        <label className="form-label">
          {t('fencerList.col_birth')}
          <input
            className="form-input"
            type="date"
            lang={dateLang}
            value={birthDate}
            max={localToday()}
            onChange={e => setBirthDate(e.target.value)}
          />
        </label>
        <label className="form-label">
          {t('addFencer.handedness')}
          <select
            className="form-input"
            value={laterality}
            onChange={e => setLaterality(e.target.value)}
          >
            <option value="">—</option>
            <option value="R">{t('addFencer.right')}</option>
            <option value="L">{t('addFencer.left')}</option>
          </select>
        </label>
        <ToggleChipGroup legend={t('club.practiced_weapons')}>
          {CLUB_WEAPON_CHOICES.map(w => (
            <ToggleChip
              key={w}
              pressed={weapons.includes(w)}
              onToggle={on => setWeapons(cur => (on ? [...cur, w] : cur.filter(x => x !== w)))}
            >
              {clubWeaponLabel(w, t)}
            </ToggleChip>
          ))}
        </ToggleChipGroup>
        {birthDate ? (
          <p className="text-sm club-muted">
            {t('clubAge.category')} : {computedCategory ? categoryLabel(computedCategory, t) : '—'}
          </p>
        ) : (
          <label className="form-label">
            {t('clubAge.category')}
            <select
              className="form-input"
              value={category}
              onChange={e => setCategory(e.target.value)}
            >
              <option value="">—</option>
              {AGE_CATEGORIES.map(c => (
                <option key={c} value={c}>
                  {categoryLabel(c, t)}
                </option>
              ))}
            </select>
          </label>
        )}
        {error && (
          <p role="alert" className="text-sm club-error">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
};
