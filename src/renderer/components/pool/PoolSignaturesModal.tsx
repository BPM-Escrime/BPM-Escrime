/**
 * BPM - Escrime - Consultation des signatures d'une poule (#1826)
 * Lecture seule : nom des tireurs et signature enregistrée sur la tablette.
 * L'édition se fait uniquement sur la feuille de poule distante, verrouillée une fois tout signé.
 * Licensed under GPL-3.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Modal } from '../common/Modal';
import { useTranslation } from '../../hooks/useTranslation';
import type { Fencer } from '../../../shared/types';
import { useBpmClient } from '../../api/BpmClientContext';
import { useConfirm } from '../ConfirmDialog';

interface PoolSignaturesModalProps {
  competitionId: string;
  poolId: string;
  poolNumber: number;
  fencers: Fencer[];
  onClose: () => void;
  /** Après remise à zéro : le poste ne considère plus la poule comme signée (ADR-0072) */
  onReset: () => void;
}

export const PoolSignaturesModal: React.FC<PoolSignaturesModalProps> = ({
  competitionId,
  poolId,
  poolNumber,
  fencers,
  onClose,
  onReset,
}) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { confirm } = useConfirm();
  const [signatures, setSignatures] = useState<Map<string, string>>(new Map());

  const loadSignatures = useCallback(() => {
    client
      .query('getPoolSignatures', { poolId })
      .then(sigs => setSignatures(new Map(sigs.map(s => [s.fencerId, s.signatureData]))))
      .catch(() => {});
  }, [client, poolId]);

  useEffect(() => {
    let alive = true;
    client
      .query('getPoolSignatures', { poolId })
      .then(sigs => {
        if (alive) setSignatures(new Map(sigs.map(s => [s.fencerId, s.signatureData])));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [client, poolId]);

  const handleReset = async () => {
    if (!(await confirm({ message: t('poolView.signatures_reset_confirm') }))) return;
    try {
      await client.call('resetPoolSignatures', { competitionId, poolId });
      setSignatures(new Map());
      onReset();
      loadSignatures();
    } catch {
      // Refus du moteur (feuille déjà vide, poule absente) : la liste reste affichée
      loadSignatures();
    }
  };

  return (
    <Modal title={t('poolView.signatures_title', { n: poolNumber })} onClose={onClose} scroll>
      {signatures.size > 0 && (
        <div className="pool-signatures-actions">
          <button type="button" className="btn btn-secondary" onClick={handleReset}>
            {t('poolView.signatures_reset')}
          </button>
        </div>
      )}
      <table className="table pool-signatures-table">
        <tbody>
          {fencers.map(f => {
            const sig = signatures.get(f.id);
            return (
              <tr key={f.id}>
                <td>
                  <strong>{f.lastName}</strong> {f.firstName}
                </td>
                <td>
                  {sig ? (
                    <img
                      className="pool-signature-img"
                      src={sig}
                      alt={`${f.lastName} ${f.firstName}`}
                    />
                  ) : (
                    <span className="text-muted">{t('poolView.not_signed')}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Modal>
  );
};

export default PoolSignaturesModal;
