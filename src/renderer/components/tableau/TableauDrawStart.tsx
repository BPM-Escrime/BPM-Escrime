/**
 * BPM - Escrime - Tableau individuel à tirer par le moteur (docs/adr/0045 amendée le 2026-11-29) :
 * le DT choisit « tirage par la machine » (graine facultative) ou « tirage manuel », puis valide.
 * Les blocs de la saisie manuelle viennent de l'aperçu `generateTableau` (`dryRun`,
 * `draw.blocks`) ; le tirage passe par `onDraw` (generateTableau, sans placement de l'écran).
 * Licensed under GPL-3.0
 */
import React, { useCallback, useState } from 'react';
import { useBpmClient } from '../../api/BpmClientContext';
import { useTranslation } from '../../hooks/useTranslation';
import { useToast } from '../Toast';
import { Button } from '../common/Button';
import {
  DEFAULT_DRAW_CHOICE,
  TableauDrawChoice,
  drawChoiceRequest,
  type TableauDrawRequest,
} from './TableauDrawChoice';

export interface TableauDrawStartProps {
  competitionId: string;
  /** Tableau séparé : groupe du tableau (docs/adr/0024) */
  group?: string;
  thirdPlaceMatch: boolean;
  nameOf: (id: string) => string;
  onDraw: (request: TableauDrawRequest) => Promise<unknown>;
}

export const TableauDrawStart: React.FC<TableauDrawStartProps> = ({
  competitionId,
  group,
  thirdPlaceMatch,
  nameOf,
  onDraw,
}) => {
  const client = useBpmClient();
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [choice, setChoice] = useState(DEFAULT_DRAW_CHOICE);
  const [busy, setBusy] = useState(false);

  const preview = useCallback(async () => {
    const out = await client.call('generateTableau', {
      competitionId,
      thirdPlaceMatch,
      dryRun: true,
      ...(group ? { group } : {}),
    });
    return out.draw.blocks;
  }, [client, competitionId, group, thirdPlaceMatch]);

  const request = drawChoiceRequest(choice);
  const submit = async () => {
    if (!request) return;
    setBusy(true);
    try {
      await onDraw(request);
    } catch (e) {
      showToast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tableau-draw-start" data-testid="tableau-draw-start">
      <TableauDrawChoice
        value={choice}
        onChange={setChoice}
        preview={preview}
        nameOf={nameOf}
        action={
          <Button
            variant="primary"
            onClick={() => void submit()}
            disabledReason={!request && t('disabledReason.incomplete')}
            loading={busy}
            data-testid="tableau-draw-submit"
          >
            {t('tableauDraw.draw_button')}
          </Button>
        }
      />
    </div>
  );
};
