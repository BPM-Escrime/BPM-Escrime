/**
 * BPM - Escrime - Accès des juges par code, sans compte (escrime artistique, docs/adr/0098)
 * Ouvre l'espace « Jury » de la saisie distante : un code par juge, montré une seule fois, à
 * remettre au juré qui saisit sur son téléphone ou sa tablette. Passe par le contrat :
 * getArtisticJuryAccessStatus, configureArtisticJuryAccess (aucun code relu ensuite).
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from '../../hooks/useTranslation';
import { useBpmClient } from '../../api/BpmClientContext';
import { toError } from '../../../shared/services/logger';
import { useToast } from '../Toast';
import { UrlCopyRow } from './UrlCopyRow';

interface Props {
  competitionId: string;
  /** URL du serveur distant (http(s)://ip:port) */
  serverUrl: string;
  /** Saisie distante démarrée : relit l'état à chaque changement */
  isRemoteActive: boolean;
  copiedIndex: number | null;
  onCopy: (url: string, id: number) => void;
  onQr: (url: string, label: string) => void;
}

interface JuryStatus {
  running: boolean;
  enabled: boolean;
  judgeIds: string[];
}

type JuryCode = { judgeId: string; code: string };

export const JuryAccessPanel: React.FC<Props> = ({
  competitionId,
  serverUrl,
  isRemoteActive,
  copiedIndex,
  onCopy,
  onQr,
}) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { showToast } = useToast();
  const [status, setStatus] = useState<JuryStatus | null>(null);
  // Codes rendus par le dernier appel : en mémoire de l'écran seulement, jamais relus
  const [codes, setCodes] = useState<JuryCode[]>([]);
  const url = `${serverUrl}/jury/`;

  useEffect(() => {
    let alive = true;
    client
      .query('getArtisticJuryAccessStatus', { competitionId })
      .then(s => alive && setStatus(s))
      .catch(() => alive && setStatus(null));
    return () => {
      alive = false;
    };
  }, [client, competitionId, isRemoteActive]);

  const configure = useCallback(
    async (input: { enabled?: boolean; regenerate?: boolean }) => {
      try {
        const r = await client.call('configureArtisticJuryAccess', { competitionId, ...input });
        setCodes(r.codes);
        const s = await client.query('getArtisticJuryAccessStatus', { competitionId });
        setStatus(s);
        showToast(t(r.enabled ? 'rsm.jury_opened' : 'rsm.jury_closed'), 'success');
      } catch (err) {
        showToast(t('rsm.jury_failed', { message: toError(err).message }), 'error');
      }
    },
    [client, competitionId, showToast, t]
  );

  const enabled = !!status?.enabled;
  const running = !!status?.running;
  return (
    <div className="arena-url-card">
      <div className="arena-url-header">
        <strong>{t('rsm.jury_card')}</strong>
      </div>
      <UrlCopyRow
        url={url}
        id={993}
        copiedIndex={copiedIndex}
        onCopy={onCopy}
        onQr={() => onQr(url, t('rsm.jury_qr'))}
      />
      <div className="arena-url-row">
        <span>{t(enabled ? 'rsm.jury_status_open' : 'rsm.jury_status_closed')}</span>
        {enabled && (
          <span>{t('rsm.jury_active_count', { count: String(status?.judgeIds.length ?? 0) })}</span>
        )}
      </div>
      <div className="arena-url-row">
        {!enabled && (
          <button
            type="button"
            className="btn-copy"
            disabled={!running}
            onClick={() => void configure({ enabled: true })}
          >
            {t('rsm.jury_open')}
          </button>
        )}
        {enabled && (
          <>
            <button
              type="button"
              className="btn-copy"
              onClick={() => void configure({ regenerate: true })}
            >
              {t('rsm.jury_regenerate')}
            </button>
            <button
              type="button"
              className="btn-copy"
              onClick={() => {
                setCodes([]);
                void configure({ enabled: false });
              }}
            >
              {t('rsm.jury_close')}
            </button>
          </>
        )}
      </div>
      {codes.length > 0 && (
        <div className="arena-url-row" role="status">
          <div>
            <strong>{t('rsm.jury_codes_title')}</strong>
            <p>{t('rsm.jury_codes_hint')}</p>
            <ul className="jury-codes">
              {codes.map(c => (
                <li key={c.judgeId}>
                  <span>{c.judgeId}</span>{' '}
                  {/* Deux groupes de cinq (ADR-0127 § 9) : la saisie ignore espaces et tirets */}
                  <code>
                    {c.code.slice(0, 5)} {c.code.slice(5)}
                  </code>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
