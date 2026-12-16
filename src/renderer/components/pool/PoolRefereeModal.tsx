/**
 * BPM - Escrime - Modale de désignation des arbitres d'une poule (#1532, docs/adr/0084 §9)
 * Aucun plafond : les arbitres se choisissent dans l'ordre, le premier est principal (P), les
 * suivants assistants (A1, A2…). Poule dédoublée (docs/adr/0074 §5) : une sélection par piste,
 * son P puis ses A ; un arbitre n'est que sur une piste.
 * Extraite de PoolView (plafond de longueur #1155).
 * Licensed under GPL-3.0
 */
import React from 'react';
import { Gavel, Square, SquareCheck, TriangleAlert } from 'lucide-react';
import type { Referee } from '../../../shared/types';
import {
  roleLabels,
  rolesOfSelection,
  canSelectOnStrip,
  selectionBlock,
  stripOfReferee,
  type RefereeSelection,
} from '../../../shared/domain/referees/refereeSelection';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import Modal from '../common/Modal';
import { COL_GAP, REF_EMPTY, REF_BTN, REF_PICK_BTN } from '../poolView.styles';

interface PoolRefereeModalProps {
  poolNumber: number;
  /** Poule dédoublée : ses pistes, dans l'ordre des séries ; une sélection par piste */
  strips?: number[];
  competitionReferees: Referee[];
  isLoadingReferees: boolean;
  /** Arbitres choisis, dans l'ordre, par piste (une seule liste hors poule dédoublée) */
  selection: RefereeSelection;
  /** Piste qui reçoit les clics (poule dédoublée) */
  activeStrip: number;
  onActiveStripChange: (rank: number) => void;
  onClose: () => void;
  /** Aucun arbitre : vide la poule */
  onClear: () => void;
  onToggle: (refereeId: string) => void;
  onConfirm: () => void;
  /** Avertissement d'un arbitre (neutralité, occupé ailleurs) : affiché, jamais bloquant */
  refereeWarning?: (referee: Referee) => string | undefined;
}

export const PoolRefereeModal: React.FC<PoolRefereeModalProps> = ({
  poolNumber,
  strips,
  competitionReferees,
  isLoadingReferees,
  selection,
  activeStrip,
  onActiveStripChange,
  onClose,
  onClear,
  onToggle,
  onConfirm,
  refereeWarning,
}) => {
  const { t } = useTranslation();
  const split = !!strips && strips.length > 1;
  const chosen = rolesOfSelection(selection);
  const labels = roleLabels(chosen);
  const warning = (ref: Referee) => {
    const text = refereeWarning?.(ref);
    return text ? (
      <span className="pv-ref-warning" title={text}>
        <Icon icon={TriangleAlert} /> {text}
      </span>
    ) : null;
  };
  return (
    <Modal title={t('poolView.assign_referees')} onClose={onClose} size="sm">
      <p className="u-hint mb-4">
        {split
          ? t('poolView.select_referees_split', { n: poolNumber })
          : t('poolView.select_referees_roles', { n: poolNumber })}
      </p>
      {split && (
        <div className="pv-ref-strips" role="group" aria-label={t('poolView.referee_strip_choice')}>
          {strips!.map((strip, rank) => (
            <Button
              key={strip}
              size="sm"
              variant={rank === activeStrip ? 'primary' : 'secondary'}
              aria-pressed={rank === activeStrip}
              disabledReason={
                !canSelectOnStrip(selection, rank) &&
                t('disabledReason.referee_strip_needs_previous')
              }
              onClick={() => onActiveStripChange(rank)}
            >
              {t('poolView.referee_strip_n', { n: strip, count: selection[rank]?.length ?? 0 })}
            </Button>
          ))}
        </div>
      )}
      <div style={COL_GAP}>
        <Button
          variant={chosen.length === 0 ? 'primary' : 'secondary'}
          onClick={onClear}
          style={REF_BTN}
        >
          {t('poolView.no_referee')}
        </Button>
        {isLoadingReferees && <p style={REF_EMPTY}>{t('poolView.loading_referees')}</p>}
        {!isLoadingReferees && competitionReferees.length === 0 && (
          <p style={REF_EMPTY}>{t('poolView.no_checked_referee')}</p>
        )}
        {!isLoadingReferees &&
          competitionReferees.map(ref => {
            const strip = stripOfReferee(selection, ref.id);
            const selected = strip !== null;
            const index = chosen.findIndex(c => c.refereeId === ref.id);
            const block = selectionBlock(selection, activeStrip, ref.id);
            return (
              <Button
                key={ref.id}
                onClick={() => onToggle(ref.id)}
                disabledReason={
                  (block === 'other_strip' &&
                    t('disabledReason.referee_other_strip', {
                      n: strips?.[strip!] ?? strip! + 1,
                    })) ||
                  (block === 'needs_previous' &&
                    t('disabledReason.referee_strip_needs_previous')) ||
                  (block === 'holds_next' && t('disabledReason.referee_strip_holds_next'))
                }
                aria-pressed={selected}
                variant={selected ? 'primary' : 'secondary'}
                {...REF_PICK_BTN}
              >
                <Icon icon={selected ? SquareCheck : Square} />{' '}
                {selected && <span className="pv-ref-role">{labels[index]}</span>}{' '}
                <Icon icon={Gavel} /> {ref.lastName} {ref.firstName}
                {ref.club && <span className="pv-ref-club">({ref.club})</span>}
                {warning(ref)}
              </Button>
            );
          })}
        {!isLoadingReferees && competitionReferees.length > 0 && (
          <Button variant="primary" onClick={onConfirm} style={REF_BTN}>
            {t('poolView.validate_count', { n: chosen.length })}
          </Button>
        )}
      </div>
    </Modal>
  );
};

export default PoolRefereeModal;
