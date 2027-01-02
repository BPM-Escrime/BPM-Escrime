/**
 * BPM - Escrime - Carton signalé par le juge depuis sa feuille (docs/adr/0127 § 10, 0090) : bouton
 * de l'en-tête, puis boîte de dialogue ; la feuille et ses choix non validés restent dessous. Motifs
 * du barème, signalements de ce juge seulement. Un signalement ne déduit aucun point. Un vote ouvert
 * (§ 11) ajoute son bouton : voix de ce juge seulement.
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import {
  useArtisticReports,
  type ArtisticProfileDTO,
  type ArtisticStateDTO,
} from '../../hooks/useArtisticState';
import { isPerformanceOpen } from '../../../shared/domain/artistic/performanceStatus';
import {
  CARD_COLORS,
  VOTE_CHOICES,
  type CardColor,
} from '../../../shared/domain/artistic/incidents';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';

interface Props {
  competitionId: string;
  performance: ArtisticStateDTO['performances'][number];
  judgeId: string;
  program: ArtisticProfileDTO['programs'][number];
  reasons: ArtisticProfileDTO['reasons'];
  /** Phrases, éléments ou cellules de la feuille, dans l'ordre */
  targets: readonly { readonly id: string; readonly label: string }[];
  /** Celle à l'écran : proposée par défaut */
  current: string;
  /** Libellé du choix : phrase ou cellule, et son absence */
  targetName: string;
  offTarget: string;
  run: (
    command: 'reportArtisticPenalty' | 'correctArtisticPenaltyReport' | 'castArtisticVote',
    input: Record<string, unknown>
  ) => Promise<unknown>;
}

const CardReports: React.FC<Props> = ({
  competitionId,
  performance,
  judgeId,
  program,
  reasons,
  targets,
  current,
  targetName,
  offTarget,
  run,
}) => {
  const { t } = useTranslation();
  const { reports, votes } = useArtisticReports(competitionId, performance, program, judgeId);
  const [shown, setShown] = useState(false);
  const [voting, setVoting] = useState(false);
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const [color, setColor] = useState<CardColor>('yellow');
  const [busy, setBusy] = useState(false);

  const open = isPerformanceOpen(performance.status);
  const reasonLabel = (code: string) =>
    reasons.find(r => r.code === code)?.label ?? t(`artistic.reason_${code}`);
  const targetLabel = (id: string | null) =>
    id === null ? offTarget : (targets.find(x => x.id === id)?.label ?? id);
  const pickReason = (code: string) => {
    setReason(code);
    setColor(reasons.find(r => r.code === code)?.color ?? 'yellow');
  };
  const show = () => {
    setTarget(current);
    // Jamais un motif par défaut, sauf s'il est le seul
    pickReason(reasons.length === 1 ? reasons[0].code : '');
    setShown(true);
  };
  const send = async (command: Parameters<Props['run']>[0], input: Record<string, unknown>) => {
    if (busy) return false;
    setBusy(true);
    const out = await run(command, {
      competitionId,
      performanceId: performance.performanceId,
      ...(command === 'castArtisticVote' ? { judgeId } : { authorId: judgeId }),
      ...input,
    });
    setBusy(false);
    return Boolean(out);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason) return;
    // Refusé : la boîte reste ouverte, rien n'est perdu
    if (await send('reportArtisticPenalty', { program, phraseId: target || null, color, reason }))
      setShown(false);
  };

  return (
    <>
      {votes.length > 0 && (
        <Button variant="warning" className="artistic-cards-open" onClick={() => setVoting(true)}>
          {t('artistic.vote')} ({votes.length})
        </Button>
      )}
      {voting && (
        <Modal
          title={t('artistic.vote')}
          onClose={() => setVoting(false)}
          size="md"
          scroll
          bodyClassName="artistic-sheet-view artistic-cards"
        >
          {votes.length === 0 && <p className="artistic-empty">{t('artistic.vote_none')}</p>}
          {votes.length > 0 && <p className="artistic-hint">{t('artistic.vote_abstain_hint')}</p>}
          {votes.map(v => {
            const label = `${reasonLabel(v.reason)} (${
              v.program === program ? '' : `${t(`artistic.program_${v.program}`)}, `
            }${targetLabel(v.phraseId)})`;
            return (
              <div
                key={v.incidentId}
                className="artistic-segmented"
                role="group"
                aria-label={label}
              >
                <strong>{label}</strong>
                {VOTE_CHOICES.map(choice => (
                  <Button
                    key={choice}
                    variant={choice === v.choice ? 'primary' : 'secondary'}
                    aria-pressed={choice === v.choice}
                    disabled={busy}
                    onClick={() =>
                      void send('castArtisticVote', { incidentId: v.incidentId, choice })
                    }
                  >
                    {t(`artistic.vote_${choice}`)}
                  </Button>
                ))}
              </div>
            );
          })}
        </Modal>
      )}
      <Button className="artistic-cards-open" onClick={show}>
        {t('artistic.report_card')}
        {reports.length > 0 && ` (${reports.length})`}
      </Button>
      {shown && (
        <Modal
          title={t('artistic.report_card')}
          onClose={() => setShown(false)}
          size="md"
          scroll
          bodyClassName="artistic-sheet-view artistic-cards"
        >
          {open && (
            <form className="artistic-sheet-view" onSubmit={e => void submit(e)}>
              <label className="artistic-field">
                <span className="artistic-field-label">{t('artistic.card_reason')}</span>
                <select value={reason} onChange={e => pickReason(e.target.value)}>
                  <option value="">—</option>
                  {reasons.map(r => (
                    <option key={r.code} value={r.code}>
                      {reasonLabel(r.code)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="artistic-field">
                <span className="artistic-field-label">{targetName}</span>
                <select value={target} onChange={e => setTarget(e.target.value)}>
                  <option value="">{offTarget}</option>
                  {targets.map(x => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              <div
                className="artistic-segmented"
                role="group"
                aria-label={t('artistic.card_color')}
              >
                {CARD_COLORS.map(c => (
                  <Button
                    key={c}
                    variant={c === color ? 'primary' : 'secondary'}
                    aria-pressed={c === color}
                    onClick={() => setColor(c)}
                  >
                    <span className={`artistic-card-dot is-${c}`} aria-hidden="true" />
                    {t(`artistic.color_${c}`)}
                  </Button>
                ))}
              </div>
              <Button type="submit" variant="warning" disabled={busy || !reason}>
                {t('artistic.report_send')}
              </Button>
            </form>
          )}
          <h3 className="artistic-subhead">{t('artistic.my_reports')}</h3>
          {reports.length === 0 ? (
            <p className="artistic-empty">{t('artistic.my_reports_none')}</p>
          ) : (
            <ul className="artistic-my-reports">
              {reports.map(r => (
                <li key={r.reportId}>
                  <span>
                    <span className={`artistic-card-dot is-${r.color}`} aria-hidden="true" />
                    {t(`artistic.color_${r.color}`)} · {reasonLabel(r.reason)} (
                    {targetLabel(r.phraseId)})
                  </span>
                  {open && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() =>
                        void send('correctArtisticPenaltyReport', {
                          reportId: r.reportId,
                          withdrawn: true,
                        })
                      }
                    >
                      {t('artistic.report_withdraw')}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Modal>
      )}
    </>
  );
};

export default CardReports;
