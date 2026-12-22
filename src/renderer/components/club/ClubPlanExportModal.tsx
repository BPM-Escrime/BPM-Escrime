/**
 * BPM - Escrime - Mode Club : format d'export d'un plan de cours, PDF ou JSON (#2918).
 * Licensed under GPL-3.0
 */
import React from 'react';
import { FileDown, FileJson } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';

export const ClubPlanExportModal: React.FC<{
  onPdf: () => void;
  onJson: () => void;
  onClose: () => void;
}> = ({ onPdf, onJson, onClose }) => {
  const { t } = useTranslation();
  const choose = (run: () => void) => () => {
    onClose();
    run();
  };
  return (
    <Modal
      title={t('clubPlan.export')}
      onClose={onClose}
      size="sm"
      footer={<Button onClick={onClose}>{t('actions.cancel')}</Button>}
    >
      <div className="club-row">
        <Button icon={<FileDown size={15} aria-hidden="true" />} onClick={choose(onPdf)}>
          PDF
        </Button>
        <Button icon={<FileJson size={15} aria-hidden="true" />} onClick={choose(onJson)}>
          JSON
        </Button>
      </div>
    </Modal>
  );
};
