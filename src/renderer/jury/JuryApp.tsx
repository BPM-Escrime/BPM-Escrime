/**
 * BPM - Escrime - Page du juré sur téléphone ou tablette (escrime artistique, docs/adr/0098 § 6).
 * Espace fermé, code d'un juge, puis sa feuille (ArtisticJudgeView, ADR-0097 § 7) par le contrat
 * sur WsClient. Le cookie bp_jury_token lie la session au juge ; le code ne reste nulle part.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '../contexts/TranslationContext';
import { BpmClientProvider } from '../api/BpmClientContext';
import { createWsClient } from '../api/WsClient';
import { useArtisticSeat } from '../hooks/useArtisticState';
import ArtisticJudgeView from '../components/artistic/ArtisticJudgeView';
import { ToastProvider } from '../components/Toast';

export interface JuryAccessStatus {
  enabled: boolean;
  authenticated: boolean;
  /** Épreuve et juge du code (connecté seulement) */
  competitionId?: string;
  judgeId?: string;
}

export async function fetchJuryStatus(): Promise<JuryAccessStatus> {
  const res = await fetch('/api/jury/status', { credentials: 'same-origin' });
  return (await res.json()) as JuryAccessStatus;
}

/** Sans fournisseur, une coupure réseau ne serait dite qu'à la console (« Toast used outside provider ») */
export const JuryApp: React.FC = () => (
  <ToastProvider>
    <JuryPages />
  </ToastProvider>
);

const JuryPages: React.FC = () => {
  const { t } = useTranslation();
  const [status, setStatus] = useState<JuryAccessStatus | null>(null);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(() => {
    fetchJuryStatus()
      .then(s => {
        setStatus(s);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, []);
  useEffect(refresh, [refresh]);
  useEffect(() => {
    document.title = `${t('juryPage.title')} – BPM - Escrime`;
  }, [t]);

  if (failed) return <p className="jury-message">{t('juryPage.unreachable')}</p>;
  if (!status) return <p className="jury-message">{t('juryPage.loading')}</p>;
  if (!status.enabled) return <p className="jury-message">{t('juryPage.closed')}</p>;
  if (!status.authenticated || !status.competitionId || !status.judgeId) {
    return <JuryLogin onLogged={refresh} />;
  }
  return <JuryConnected competitionId={status.competitionId} judgeId={status.judgeId} />;
};

const JuryConnected: React.FC<{ competitionId: string; judgeId: string }> = ({
  competitionId,
  judgeId,
}) => {
  const client = useMemo(() => createWsClient(), []);
  useEffect(() => () => client.close(), [client]);
  return (
    <BpmClientProvider client={client}>
      <JurySheet competitionId={competitionId} judgeId={judgeId} />
    </BpmClientProvider>
  );
};

const JurySheet: React.FC<{ competitionId: string; judgeId: string }> = ({
  competitionId,
  judgeId,
}) => {
  const { t } = useTranslation();
  const seat = useArtisticSeat(competitionId);
  // Lecture en cours : null ; refusée ou injoignable : undefined
  if (seat === null) return <p className="jury-message">{t('juryPage.loading')}</p>;
  if (seat === undefined) return <p className="jury-message">{t('juryPage.unreachable')}</p>;
  // Code d'un juge qui n'est plus au jury : la feuille ne s'ouvre pas
  if (seat.kind !== 'judge' || seat.judgeId !== judgeId) {
    return <p className="jury-message">{t('juryPage.unlinked')}</p>;
  }
  return (
    <ArtisticJudgeView
      competition={{ id: competitionId, title: t('juryPage.title') }}
      judgeId={judgeId}
      president={seat.president}
      deliberation
    />
  );
};

const JuryLogin: React.FC<{ onLogged: () => void }> = ({ onLogged }) => {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/jury/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      if (res.ok) return onLogged();
      setError(t(res.status === 429 ? 'juryPage.too_many_attempts' : 'juryPage.wrong_code'));
    } catch {
      setError(t('juryPage.unreachable'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="jury-login" onSubmit={submit}>
      <h1>{t('juryPage.title')}</h1>
      <label>
        {t('juryPage.code')}
        <input
          type="text"
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          value={code}
          onChange={e => setCode(e.target.value)}
          autoFocus
        />
      </label>
      {error && (
        <p className="jury-error" role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={!code.trim() || busy}>
        {t('juryPage.login')}
      </button>
    </form>
  );
};
