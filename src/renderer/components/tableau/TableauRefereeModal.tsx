/**
 * BPM - Escrime - TableauRefereeModal
 * Modal d'assignation des arbitres d'un match du tableau avec leur rôle (docs/adr/0084 §9) :
 * principal (P), assistant (A), vidéo (V). Aucun plafond ; les règles (rôle du prochain arbitre
 * choisi, un seul P, un seul V) sont celles du domaine (shared/domain/referees).
 * Licensed under GPL-3.0
 */

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import type { RefereeRole } from '../../../shared/types';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';
import { Gavel, Square, SquareCheck } from 'lucide-react';
import { Icon } from '../common/Icon';
import {
  allowedRoles,
  checkRefereeRoles,
  type RefereeTarget,
} from '../../../shared/domain/referees/refereeRoles';
import { nextRoleOnAdd } from '../../../shared/domain/referees/refereeSelection';

type RefereeInfo = { id: string; firstName: string; lastName: string };
/** Arbitre d'un match avec son rôle */
export type RefereeWithRole = RefereeInfo & { role: RefereeRole };

interface TableauRefereeModalProps {
  /** Arbitres actuels avec leur rôle, tels que le moteur les a lus */
  currentReferees: RefereeWithRole[];
  referees: Array<RefereeInfo & { club?: string; status?: string }>;
  onAssign: (referees: RefereeWithRole[]) => void;
  onClose: () => void;
}

const REF_BTN: React.CSSProperties = { padding: '0.75rem', fontSize: '0.875rem' };
const CLUB_SPAN: React.CSSProperties = { marginLeft: '0.5rem', opacity: 0.6, fontSize: '0.8rem' };

/** Libellés des rôles (clés statiques) */
const ROLE_KEYS = {
  P: 'tableauReferee.role_P',
  A: 'tableauReferee.role_A',
  V: 'tableauReferee.role_V',
} as const;
const TARGET: RefereeTarget = { kind: 'tableauMatch' };
const ROLES = allowedRoles(TARGET);

/** Arbitres de départ avec leur rôle */
const initialPending = (
  current: TableauRefereeModalProps['currentReferees']
): Array<{ id: string; role: RefereeRole }> => current.map(r => ({ id: r.id, role: r.role }));

const TableauRefereeModal: React.FC<TableauRefereeModalProps> = ({
  currentReferees,
  referees: allReferees,
  onAssign,
  onClose,
}) => {
  const { t } = useTranslation();
  // Arbitres non pointés masqués, sauf ceux déjà assignés (#977)
  const referees = allReferees.filter(
    r => r.status !== 'unavailable' || currentReferees.some(c => c.id === r.id)
  );
  const [pending, setPending] = useState(() => initialPending(currentReferees));
  const roleOf = (id: string) => pending.find(p => p.id === id)?.role;

  const toggle = (id: string) =>
    setPending(prev => {
      if (prev.some(p => p.id === id)) return prev.filter(p => p.id !== id);
      return [...prev, { id, role: nextRoleOnAdd(prev.map(p => p.role)) }];
    });
  const setRole = (id: string, role: RefereeRole) =>
    setPending(prev => prev.map(p => (p.id === id ? { ...p, role } : p)));

  // Un seul principal, un seul arbitre vidéo (docs/adr/0084 §1) : contrôle du domaine
  const duplicate =
    checkRefereeRoles(
      pending.map(p => ({ refereeId: p.id, role: p.role, strip: 0, position: 0 })),
      TARGET
    ) !== null;

  const confirm = () => {
    const byId = new Map([...referees, ...currentReferees].map(r => [r.id, r] as const));
    onAssign(
      pending.flatMap(p => {
        const r = byId.get(p.id);
        return r ? [{ id: r.id, firstName: r.firstName, lastName: r.lastName, role: p.role }] : [];
      })
    );
  };

  // Portail sur body : échappe aux ancêtres transformés (animations de phase)
  return createPortal(
    <Modal title={t('tableauReferee.title_multi')} onClose={onClose} size="sm">
      <p className="tableau-referee-modal-1">{t('tableauReferee.hint_multi')}</p>
      <div className="u-stack-2">
        <Button
          variant={currentReferees.length === 0 ? 'primary' : 'secondary'}
          onClick={() => onAssign([])}
          style={REF_BTN}
        >
          {t('tableauReferee.none')}
        </Button>
        {referees.length === 0 && (
          <p className="tableau-referee-modal-2">{t('tableauReferee.none_checked')}</p>
        )}
        {referees.map(ref => {
          const role = roleOf(ref.id);
          const selected = role !== undefined;
          return (
            <div key={ref.id} className="tableau-referee-row">
              <Button
                variant={selected ? 'primary' : 'secondary'}
                onClick={() => toggle(ref.id)}
                aria-pressed={selected}
                style={{ ...REF_BTN, textAlign: 'left' }}
              >
                <Icon icon={selected ? SquareCheck : Square} /> <Icon icon={Gavel} /> {ref.lastName}{' '}
                {ref.firstName}
                {ref.club && <span style={CLUB_SPAN}>({ref.club})</span>}
              </Button>
              {selected && (
                <select
                  className="tableau-referee-role"
                  value={role}
                  aria-label={t('tableauReferee.role_of', {
                    name: `${ref.lastName} ${ref.firstName}`,
                  })}
                  onChange={e => setRole(ref.id, e.target.value as RefereeRole)}
                >
                  {ROLES.map(r => (
                    <option key={r} value={r}>
                      {t(ROLE_KEYS[r])}
                    </option>
                  ))}
                </select>
              )}
            </div>
          );
        })}
        {referees.length > 0 && (
          <Button
            variant="primary"
            onClick={confirm}
            style={REF_BTN}
            disabledReason={duplicate && t('apiError.referee_already_assigned')}
          >
            {t('tableauReferee.validate_count', { n: pending.length })}
          </Button>
        )}
      </div>
    </Modal>,
    document.body
  );
};

export default TableauRefereeModal;
