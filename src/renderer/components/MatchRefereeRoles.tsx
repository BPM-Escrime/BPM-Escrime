/**
 * BPM - Escrime - Arbitres d'un match avec leur rôle, onglet Arbitres (docs/adr/0084 §9)
 * Le principal se choisit dans le sélecteur du match ; ici, les autres arbitres : un choix de rôle
 * par arbitre (P, A ou V, V au tableau seulement), ajout et retrait. Écrit par assignReferee ;
 * l'écran relit l'état. Refus du moteur affichés traduits (referee_already_assigned).
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import type { Match, Referee, RefereeRole } from '../../shared/types';
import { useBpmClient } from '../api/BpmClientContext';
import { useTranslation } from '../hooks/useTranslation';
import { refereeErrorMessage } from './pool/refereeErrors';
import { useToast } from './Toast';
import { Button } from './common/Button';

interface MatchRefereeRolesProps {
  competitionId: string;
  match: Match;
  referees: Referee[];
}

/** Libellés des rôles (clés statiques) */
const ROLE_KEYS = {
  P: 'tableauReferee.role_P',
  A: 'tableauReferee.role_A',
  V: 'tableauReferee.role_V',
} as const;

export const MatchRefereeRoles: React.FC<MatchRefereeRolesProps> = ({
  competitionId,
  match,
  referees,
}) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { showToast } = useToast();
  // Vidéo : match de tableau seulement (docs/adr/0084 §1)
  const roles: RefereeRole[] = match.poolId ? ['P', 'A'] : ['P', 'A', 'V'];
  const [newId, setNewId] = useState('');
  const [newRole, setNewRole] = useState<RefereeRole>('A');
  const others = (match.refereeRoles ?? []).filter(e => e.referee.id !== match.referee?.id);
  const taken = new Set((match.refereeRoles ?? []).map(e => e.referee.id));

  const assign = async (refereeId: string | null, role: RefereeRole) => {
    try {
      await client.call('assignReferee', { competitionId, matchId: match.id, refereeId, role });
    } catch (e) {
      showToast(refereeErrorMessage(e, t), 'error');
    }
  };

  const roleSelect = (value: RefereeRole, onChange: (r: RefereeRole) => void, label: string) => (
    <select
      className="referee-role-select"
      value={value}
      aria-label={label}
      onChange={e => onChange(e.target.value as RefereeRole)}
    >
      {roles.map(r => (
        <option key={r} value={r}>
          {t(ROLE_KEYS[r])}
        </option>
      ))}
    </select>
  );

  return (
    <div className="referee-roles">
      {others.map(e => {
        const name = `${e.referee.lastName} ${e.referee.firstName}`;
        return (
          <div key={e.referee.id} className="referee-roles-row">
            <span>{name}</span>
            {roleSelect(
              e.role,
              role => void assign(e.referee.id, role),
              t('refereeManager.role_of', { name })
            )}
            <Button
              size="sm"
              aria-label={t('refereeManager.role_remove', { name })}
              onClick={() => void assign(null, e.role)}
            >
              ✕
            </Button>
          </div>
        );
      })}
      <div className="referee-roles-row">
        <select
          className="referee-role-select"
          aria-label={t('refereeManager.role_add_referee')}
          value={newId}
          onChange={e => setNewId(e.target.value)}
        >
          <option value="">{t('refereeManager.role_add_referee')}</option>
          {referees
            .filter(r => r.status !== 'unavailable' && !taken.has(r.id))
            .map(r => (
              <option key={r.id} value={r.id}>
                {r.firstName} {r.lastName}
              </option>
            ))}
        </select>
        {roleSelect(newRole, setNewRole, t('refereeManager.role_new'))}
        <Button
          size="sm"
          disabledReason={!newId && t('refereeManager.role_pick_referee')}
          onClick={() => {
            void assign(newId, newRole).then(() => setNewId(''));
          }}
        >
          {t('refereeManager.role_add')}
        </Button>
      </div>
    </div>
  );
};

export default MatchRefereeRoles;
