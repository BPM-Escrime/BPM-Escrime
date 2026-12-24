/**
 * BPM - Escrime - « Afficher l'auteur de la saisie d'un score » (#2477, docs/adr/0109) : réglage
 * du poste, décoché par défaut ; auteurs lus par listScoreAuthors, relus sur les signaux de
 * l'épreuve.
 * Licensed under GPL-3.0
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { useBpmClient } from '../api/BpmClientContext';
import { translateStatic } from '../contexts/TranslationContext';
import type { Output } from '../../shared/api/contract';

export const SCORE_AUTHOR_KEY = 'bellepoule-show-score-author';
const CHANGED = 'bellepoule:score-author';

export const readShowScoreAuthor = (): boolean => {
  try {
    return localStorage.getItem(SCORE_AUTHOR_KEY) === 'true';
  } catch {
    return false;
  }
};

export function writeShowScoreAuthor(show: boolean): void {
  localStorage.setItem(SCORE_AUTHOR_KEY, String(show));
  window.dispatchEvent(new Event(CHANGED));
}

type Authors = Output<'listScoreAuthors'>;

const Context = createContext<Authors>({});

export const ScoreAuthorsProvider: React.FC<{
  competitionId: string;
  children: React.ReactNode;
}> = ({ competitionId, children }) => {
  const client = useBpmClient();
  const [show, setShow] = useState(readShowScoreAuthor);
  const [authors, setAuthors] = useState<Authors>({});

  useEffect(() => {
    const update = () => setShow(readShowScoreAuthor());
    window.addEventListener(CHANGED, update);
    return () => window.removeEventListener(CHANGED, update);
  }, []);

  useEffect(() => {
    if (!show) {
      setAuthors({});
      return;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      client
        .query('listScoreAuthors', { competitionId })
        .then(a => alive && setAuthors(a))
        .catch(() => undefined);
    };
    load();
    const off = client.subscribe('onCompetitionEvents', { competitionId }, () => {
      clearTimeout(timer);
      timer = setTimeout(load, 200);
    });
    return () => {
      alive = false;
      clearTimeout(timer);
      off();
    };
  }, [client, competitionId, show]);

  return <Context.Provider value={authors}>{children}</Context.Provider>;
};

/** « Saisi par … » du match ; null si le réglage est décoché ou sans saisie connue */
export function useScoreAuthorLabel(): (matchId: string) => string | null {
  const authors = useContext(Context);
  const t = translateStatic;
  return matchId => {
    const a = authors[matchId];
    if (!a || a.source === 'engine') return null;
    const who =
      a.source === 'screen'
        ? t('scoreAuthor.server')
        : a.source === 'station'
          ? (a.name ?? t('scoreAuthor.station'))
          : a.source === 'tablet'
            ? t('scoreAuthor.tablet')
            : a.source === 'mcp'
              ? t('scoreAuthor.agent')
              : t('scoreAuthor.device');
    return t('scoreAuthor.by', { name: who });
  };
}

/** Mention discrète sous un score (rien si le réglage est décoché) */
export const ScoreAuthorNote: React.FC<{ matchId: string }> = ({ matchId }) => {
  const label = useScoreAuthorLabel()(matchId);
  return label ? <span className="score-author">{label}</span> : null;
};
