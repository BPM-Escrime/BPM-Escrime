/**
 * BPM - Escrime - Formulaire d'ajout / modification d'un arbitre
 * Licensed under GPL-3.0
 */

import React from 'react';
import { Button } from '../common/Button';
import NationalityPicker from '../common/NationalityPicker';
import { INPUT } from '../refereeManager.styles';
import type { RefereeManagerState } from './useRefereeManager';
import { useTranslation } from '../../hooks/useTranslation';

interface Props {
  newReferee: RefereeManagerState['newReferee'];
  setNewReferee: RefereeManagerState['setNewReferee'];
  editingId: RefereeManagerState['editingId'];
  addError: RefereeManagerState['addError'];
  submitReferee: RefereeManagerState['submitReferee'];
  cancelEdit: RefereeManagerState['cancelEdit'];
}

export const RefereeForm: React.FC<Props> = ({
  newReferee,
  setNewReferee,
  editingId,
  addError,
  submitReferee,
  cancelEdit,
}) => {
  const { t } = useTranslation();
  return (
    <div className="is-2afd08">
      <h3 className="is-29c898">{editingId ? 'Modifier un arbitre' : 'Ajouter un arbitre'}</h3>
      <div
        className="is-886621"
        onKeyDown={e => {
          // Validation par retour chariot (#1826)
          if (
            e.key === 'Enter' &&
            e.target instanceof HTMLInputElement &&
            !e.nativeEvent.isComposing
          ) {
            e.preventDefault();
            void submitReferee();
          }
        }}
      >
        <input
          placeholder={t('refereeManager.ph_name')}
          aria-label={t('refereeManager.ph_name')}
          value={newReferee.name}
          onChange={e => setNewReferee({ ...newReferee, name: e.target.value })}
          style={INPUT}
        />
        <input
          placeholder={t('refereeManager.ph_club')}
          aria-label={t('refereeManager.ph_club')}
          value={newReferee.club}
          onChange={e => setNewReferee({ ...newReferee, club: e.target.value })}
          style={INPUT}
        />
        <input
          placeholder={t('refereeManager.ph_license')}
          aria-label={t('refereeManager.ph_license')}
          value={newReferee.license}
          onChange={e => setNewReferee({ ...newReferee, license: e.target.value })}
          style={INPUT}
        />
        <input
          placeholder={t('refereeManager.ph_category')}
          aria-label={t('refereeManager.ph_category')}
          value={newReferee.category}
          onChange={e => setNewReferee({ ...newReferee, category: e.target.value })}
          style={INPUT}
        />
        {/* Même sélecteur de nationalité que l'ajout d'un tireur (#1504) */}
        <div aria-label={t('refereeManager.ph_nationality')}>
          <NationalityPicker
            value={newReferee.nationality || 'FRA'}
            onChange={code => setNewReferee({ ...newReferee, nationality: code })}
          />
        </div>
      </div>
      {addError && <p className="is-72cabb">{addError}</p>}
      <div className="is-52d632">
        <Button variant="primary" onClick={submitReferee}>
          {editingId ? 'Enregistrer' : `+ ${t('actions.add')}`}
        </Button>
        {editingId && <Button onClick={cancelEdit}>{t('actions.cancel')}</Button>}
      </div>
    </div>
  );
};
