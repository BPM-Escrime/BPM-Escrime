/**
 * BPM - Escrime - Vue du juge sur tablette (épique #2302, EA-12b #2315, docs/adr/0097 § 7).
 * Un compte du réseau lié à un juge voit sa seule feuille : la prestation à noter, son programme,
 * l'état de l'envoi. Aucune règle ici : la prestation par défaut vient du domaine, les notes
 * du moteur ; les notes des autres juges ne sont jamais lues (ADR-0097 § 3). Le président du jury
 * y ajoute la délibération, l'ouverture d'un vote et la décision des incidents (ADR-0098 § 4).
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import type { Competition } from '../../../shared/types';
import { silentPresidentOf } from '../../../shared/domain/artistic/participants';
import { performanceToJudge } from '../../../shared/domain/artistic/judgeSheet';
import { useArtisticState, type ArtisticProfileDTO } from '../../hooks/useArtisticState';
import { useArtisticSync, type ArtisticSyncState } from '../../hooks/useArtisticSync';
import { useTranslation } from '../../hooks/useTranslation';
import { CompetitionViewSkeleton } from '../Skeleton';
import JudgeSheet from './JudgeSheet';
import { profileOf } from './profileOf';
import DeliberationPanel from './DeliberationPanel';

type Program = ArtisticProfileDTO['programs'][number];

const SYNC_BADGE: Record<ArtisticSyncState, string> = {
  synced: 'badge-success',
  pending: 'badge-info',
  offline: 'badge-warning',
  error: 'badge-error',
};

interface Props {
  /** Identifiant et titre suffisent : la page jury n'a pas lu l'épreuve entière (ADR-0098 § 6) */
  competition: Pick<Competition, 'id' | 'title'>;
  judgeId: string;
  president: boolean;
  /**
   * Page du jury par code seulement : le président y voit la délibération et tranche les
   * incidents (ADR-0098 § 4). Un compte du réseau n'a pas ce droit par ce chemin.
   */
  deliberation?: boolean;
}

const ArtisticJudgeView: React.FC<Props> = ({
  competition,
  judgeId,
  president,
  deliberation = false,
}) => {
  const { t } = useTranslation();
  const { state, profiles, reload, errorText } = useArtisticState(competition.id);
  const sync = useArtisticSync({ reload, errorText });
  const [pickedId, setPickedId] = useState('');
  const [program, setProgram] = useState<Program | ''>('');

  const perfs = state?.performances ?? [];
  const suggested = performanceToJudge(perfs, judgeId, president);
  // Suit la prestation à noter, ou le passage (ADR-0127 § 6), tant que le juge n'a pas choisi lui-même
  const [manual, setManual] = useState(false);
  const perfId = manual ? pickedId : (suggested?.performanceId ?? '');
  // Sans passage conduit, le programme que le juge a choisi reste
  // En délibération, la feuille va au programme du vote attendu (ADR-0097 § 7)
  const awaited =
    !!suggested?.awaitedProgram &&
    perfs.find(p => p.performanceId === suggested.performanceId)?.status === 'deliberating';
  const moves = !!suggested?.byPassage || awaited;
  // Sans passage conduit ni vote, le programme que le juge a choisi reste
  const followed = !manual && (moves || !program) ? suggested?.program : undefined;
  const pick = (id: string) => {
    setManual(true);
    setPickedId(id);
  };

  if (!state || !state.profile) return <CompetitionViewSkeleton />;
  const profile = profileOf(state, profiles);
  if (!profile) return <CompetitionViewSkeleton />;
  const chosen = perfs.find(p => p.performanceId === perfId);
  // Président qui ne note pas (ADR-0127 § 8) : la délibération, sans feuille de notes
  const silent = silentPresidentOf(state.jury) === judgeId;
  const chosenProgram = (followed ?? (program || profile.programs[0])) as Program;

  return (
    <div className="artistic-view artistic-judge-view">
      <header className="artistic-header">
        <div className="artistic-header-main">
          <h2>{competition.title}</h2>
          <p className="artistic-header-sub">
            {silent ? (
              t('artistic.president_silent')
            ) : (
              <>
                {t('artistic.judge')} {judgeId}
                {president && <small> ({t('artistic.president')})</small>}
              </>
            )}
          </p>
        </div>
        <div role="status" aria-live="polite" className="artistic-sync">
          <span className={`badge ${SYNC_BADGE[sync.state]}`}>
            {t(`artistic.tablet_sync_${sync.state}`)}
          </span>
          {sync.state === 'offline' && (
            <small className="artistic-muted">{t('artistic.tablet_sync_offline_hint')}</small>
          )}
        </div>
      </header>

      <section className="artistic-card">
        <div className="artistic-toolbar">
          <div className="artistic-field artistic-field--grow">
            <span className="artistic-field-label" aria-hidden="true">
              {t('artistic.performances')}
            </span>
            <select
              aria-label={t('artistic.performances')}
              value={perfId}
              onChange={e => {
                const id = e.target.value;
                const passage = performanceToJudge(
                  perfs.filter(p => p.performanceId === id),
                  judgeId
                );
                if (passage?.byPassage && passage.program) setProgram(passage.program);
                pick(id);
              }}
            >
              <option value="">—</option>
              {perfs.map(p => (
                <option key={p.performanceId} value={p.performanceId}>
                  {p.order}. {p.title} — {t(`artistic.status_${p.status}`)}
                </option>
              ))}
            </select>
          </div>
          {/* Aussi pour le président qui ne note pas : il ouvre un vote dans ce programme */}
          {profile.programs.length > 1 && (
            <div className="artistic-field">
              <span className="artistic-field-label" aria-hidden="true">
                {t('artistic.program')}
              </span>
              <select
                aria-label={t('artistic.program')}
                value={chosenProgram}
                onChange={e => {
                  setProgram(e.target.value as Program);
                  // Autre passage choisi : le suivant ne le remplace plus
                  if (followed && moves) pick(perfId);
                }}
              >
                {profile.programs.map(p => (
                  <option key={p} value={p}>
                    {t(`artistic.program_${p}`)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
        {chosen ? (
          !silent && (
            <JudgeSheet
              key={`${chosen.performanceId}:${judgeId}:${chosenProgram}`}
              competitionId={competition.id}
              performance={chosen}
              judgeId={judgeId}
              program={chosenProgram}
              profile={profile}
              run={sync.run as never}
              compact
            />
          )
        ) : (
          <p className="artistic-empty">{t('artistic.tablet_no_performance')}</p>
        )}
      </section>

      {/* Président du jury : voit la délibération et tranche les incidents (ADR-0098 § 4) */}
      {deliberation && president && chosen && (
        <DeliberationPanel
          key={`d:${chosen.performanceId}`}
          competitionId={competition.id}
          performance={chosen}
          program={chosenProgram}
          judges={[judgeId]}
          authorityId={`jury:${judgeId}`}
          variant="president"
          cells={profile.kata?.cells}
          run={sync.run as never}
        />
      )}
    </div>
  );
};

export default ArtisticJudgeView;
