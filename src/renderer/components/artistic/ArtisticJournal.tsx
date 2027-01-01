/**
 * BPM - Escrime - Journal d'une épreuve artistique (docs/adr/0127 § 1) : événements artistiques
 * de `getCompetitionEvents`, lecture seule. Les noms sont résolus à l'affichage ; aucune note
 * n'est affichée (ADR-0097 § 3 : le moteur les masque déjà aux comptes du réseau).
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollText } from 'lucide-react';
import { useBpmClient } from '../../api/BpmClientContext';
import { useTranslation } from '../../hooks/useTranslation';
import { ARTISTIC_EVENT } from '../../../shared/domain/artistic/performanceStatus';
import type { JournalEvent } from '../../../shared/api/events';
import { Icon } from '../common/Icon';

const ARTISTIC_TYPES = new Set<string>(Object.values(ARTISTIC_EVENT));
const PAGE = 5000;

/** Champs affichés d'un événement, quel que soit son type */
interface Shown {
  performanceId?: string;
  /** Départage : ordre voulu par le jury */
  performanceIds?: string[];
  judgeId?: string;
  timekeeperId?: string;
  /** Programme d'un passage ou d'un ordre de passage (docs/adr/0127 § 6) */
  program?: string;
  status?: string;
}

const ArtisticJournal: React.FC<{
  competitionId: string;
  performances: readonly { performanceId: string; title: string }[];
  /** Nom et connexion du juge, résolus par l'écran (docs/adr/0127 § 8) */
  judgeDetails: (judgeId: string) => string[];
  /** Comptes lisibles par l'appelant (`listArtisticJudgeAccounts`) ; vide sans le droit */
  accounts: readonly { accountId: string; login: string }[];
}> = ({ competitionId, performances, judgeDetails, accounts }) => {
  const { t, language } = useTranslation();
  const client = useBpmClient();
  const [events, setEvents] = useState<JournalEvent[] | null>(null);
  const [error, setError] = useState('');
  const alive = useRef(true);

  const load = useCallback(async () => {
    try {
      const found: JournalEvent[] = [];
      let since = 0;
      for (;;) {
        const page = await client.query('getCompetitionEvents', {
          competitionId,
          since,
          limit: PAGE,
        });
        found.push(...page.events.filter(e => ARTISTIC_TYPES.has(e.type)));
        if (page.events.length < PAGE) break;
        since = page.events[page.events.length - 1].revision;
      }
      if (alive.current) {
        setEvents(found);
        setError('');
      }
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    }
  }, [client, competitionId]);

  useEffect(() => {
    alive.current = true;
    void load();
    let stop: (() => void) | undefined;
    try {
      stop = client.subscribe('onCompetitionEvents', { competitionId }, event => {
        if (event.competitionId && event.competitionId !== competitionId) return;
        if (event.type === 'journal:appended' || event.type === 'session:changed') void load();
      });
    } catch {
      stop = undefined;
    }
    return () => {
      alive.current = false;
      stop?.();
    };
  }, [client, competitionId, load]);

  const titleOf = (id?: string) => performances.find(p => p.performanceId === id)?.title ?? id;
  const judgeName = (judgeId: string) => {
    const details = judgeDetails(judgeId).join(', ');
    return details ? `${judgeId} (${details})` : judgeId;
  };
  const detail = ({ judgeId, timekeeperId, program, status }: Shown): string =>
    [
      judgeId && judgeName(judgeId),
      timekeeperId,
      // « single » : un seul programme, rien à dire
      program && program !== 'single' && t(`artistic.program_${program}`),
      status && t(`artistic.status_${status}`),
    ]
      .filter(Boolean)
      .join(' · ');

  /**
   * Auteur : compte du réseau « compte@session » (wsAdapter) rendu par son nom de connexion, jamais
   * la session ni l'identifiant ; juge entré par code « jury:J1 » ; le reste tel quel.
   */
  const authorName = (author: string | null): string => {
    if (!author) return '—';
    if (author.startsWith('jury:')) return judgeName(author.slice('jury:'.length));
    const [accountId, session] = author.split('@');
    const login = accounts.find(a => a.accountId === accountId)?.login;
    if (login) return login;
    return session === undefined ? author : t('artistic.journal_unknown_account');
  };

  return (
    <section className="artistic-card" aria-labelledby="artistic-journal">
      <div className="artistic-card-head">
        <h3 id="artistic-journal">
          <Icon icon={ScrollText} size={20} />
          {t('artistic.tab_journal')}
        </h3>
      </div>
      {error && (
        <p className="artistic-alert" role="alert">
          {error}
        </p>
      )}
      {events === null ? (
        !error && <div aria-busy="true" />
      ) : events.length === 0 ? (
        <p className="artistic-empty">{t('artistic.journal_empty')}</p>
      ) : (
        <div className="artistic-table-wrap">
          <table className="table artistic-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{t('artistic.journal_time')}</th>
                <th scope="col">{t('artistic.journal_event')}</th>
                <th scope="col">{t('artistic.performance_title')}</th>
                <th scope="col">{t('artistic.journal_detail')}</th>
                <th scope="col">{t('artistic.journal_author')}</th>
              </tr>
            </thead>
            <tbody>
              {events.map(e => {
                const shown = e.payload as Shown;
                return (
                  <tr key={e.eventId}>
                    <td className="artistic-num">{e.revision}</td>
                    <td className="artistic-num">{new Date(e.at).toLocaleString(language)}</td>
                    <td>{t(`artistic.event_${e.type}`)}</td>
                    <td>
                      {shown.performanceIds?.map(titleOf).join(' › ') ??
                        titleOf(shown.performanceId) ??
                        '—'}
                    </td>
                    <td>{detail(shown) || '—'}</td>
                    <td>{authorName(e.author)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

export default ArtisticJournal;
