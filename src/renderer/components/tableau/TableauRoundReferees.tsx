/**
 * BPM - Escrime - Affectation automatique des arbitres d'un tour du tableau (docs/adr/0084 §5, §9)
 * Bouton frère de l'en-tête du tour (jamais dans le bouton replier / déplier) : appelle
 * assignReferees { scope: 'tableauRound', round, replace } ; l'écran relit l'état sur le signal du
 * moteur. Manques et conflits rendus sont affichés, traduits.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { useBpmClient } from '../../api/BpmClientContext';
import { useTranslation } from '../../hooks/useTranslation';
import { useToast } from '../Toast';
import { Button } from '../common/Button';
import { refereeErrorMessage } from '../pool/refereeErrors';

interface TableauRoundRefereesProps {
  competitionId: string;
  /** Taille du tour (64, 32… ; 8 = quarts, 2 = finale) */
  round: number;
  /** Tour entièrement joué : plus rien à affecter */
  played: boolean;
}

/** Libellés des rôles et des motifs de conflit (clés statiques) */
const ROLE_KEYS = {
  P: 'tableauReferee.role_P',
  A: 'tableauReferee.role_A',
  V: 'tableauReferee.role_V',
} as const;
const REASON_KEYS = {
  club: 'refereeManager.reason_club',
  nationality: 'refereeManager.reason_nationality',
  region: 'refereeManager.reason_region',
} as const;
/** Manques détaillés dans le message : les premiers seulement */
const MAX_LISTED = 5;

export const TableauRoundReferees: React.FC<TableauRoundRefereesProps> = ({
  competitionId,
  round,
  played,
}) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { showToast } = useToast();
  const [replace, setReplace] = useState(false);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const out = await client.call('assignReferees', {
        competitionId,
        scope: 'tableauRound',
        round,
        replace,
      });
      if (out.matchAssignments.length > 0)
        showToast(
          t('tableauReferee.round_assigned', { count: out.matchAssignments.length }),
          'success'
        );
      if (out.unassignedMatches.length > 0) {
        const list = out.unassignedMatches
          .slice(0, MAX_LISTED)
          .map(u => {
            const why = u.conflicts
              .map(c => `${c.referee} (${c.reasons.map(r => t(REASON_KEYS[r])).join(', ')})`)
              .join(', ');
            return `${u.matchId} ${t(ROLE_KEYS[u.role])}${why ? ` : ${why}` : ''}`;
          })
          .join(' ; ');
        showToast(
          t('tableauReferee.round_shortage', { count: out.unassignedMatches.length, list }),
          'warning'
        );
      } else if (out.matchAssignments.length === 0) {
        showToast(t('tableauReferee.round_nothing'), 'info');
      }
    } catch (e) {
      showToast(refereeErrorMessage(e, t), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tableau-round-referees">
      <Button
        size="sm"
        loading={busy}
        disabledReason={played && t('tableauReferee.round_played')}
        onClick={e => {
          e.stopPropagation();
          void run();
        }}
      >
        {t('tableauReferee.round_assign')}
      </Button>
      <label className="tableau-round-referees-replace">
        <input
          type="checkbox"
          checked={replace}
          onChange={e => setReplace(e.target.checked)}
          disabled={played}
        />
        {t('tableauReferee.round_replace')}
      </label>
    </div>
  );
};

export default TableauRoundReferees;
