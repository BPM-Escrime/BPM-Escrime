/**
 * BPM - Escrime - Mode client dans l'en-tête (#1982, docs/adr/0029, lot 4)
 * Poste seul : bouton « Se connecter à un serveur ». Connecté : bandeau « Client · compte @
 * serveur », connexion HTTP ou coupure signalées, déconnexion. Session fermée par le serveur :
 * retour au poste seul, annoncé après rechargement.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link2, Unlink } from 'lucide-react';
import { Button } from '../common/Button';
import { useTranslation } from '../../hooks/useTranslation';
import { useBpmClient } from '../../api/BpmClientContext';
import type { BpmClient } from '../../../shared/api/client';
import { useToast } from '../Toast';
import { ConnectServerModal } from './ConnectServerModal';

export interface ClientState {
  status: 'disconnected' | 'connected' | 'reconnecting';
  url?: string;
  login?: string;
  insecure?: boolean;
  closedByServer?: boolean;
}

const CLOSED_FLAG = 'bpm_client_closed_by_server';

/** Recharge l'écran : ses données changent de source (serveur ↔ poste) */
const reloadScreen = () => window.location.reload();

/** État de la connexion ; `known` faux tant que le poste n'a pas répondu */
interface TrackedClientState {
  state: ClientState;
  known: boolean;
}

/**
 * État de la connexion au poste serveur, suivi en direct. `onChange` : avis de chaque
 * changement (lu à l'avis, pas de réabonnement).
 */
function useTrackedClientState(onChange?: (s: ClientState) => void): TrackedClientState {
  const client = useBpmClient();
  const [tracked, setTracked] = useState<TrackedClientState>({
    state: { status: 'disconnected' },
    known: false,
  });
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    let alive = true;
    client
      .query('getClientConnection', {})
      // Réponse vide (bouchon, transport absent) : poste seul
      .then(s => alive && setTracked(t => ({ state: s ?? t.state, known: true })))
      .catch(() => alive && setTracked(t => ({ ...t, known: true })));
    // Hors Electron (interface dans un navigateur), pas de transport : toujours poste seul
    let off: () => void = () => undefined;
    try {
      off = client.subscribe('onClientConnection', {}, s => {
        setTracked({ state: s, known: true });
        onChangeRef.current?.(s);
      });
    } catch {
      /* API indisponible : poste seul */
    }
    return () => {
      alive = false;
      off();
    };
  }, [client]);
  return tracked;
}

/**
 * Poste client connecté à un poste serveur (#2721) : les fonctions du poste (publication GREG /
 * FTP…) s'exécuteraient sur la base locale, sans l'épreuve. `null` tant que l'état n'est pas
 * connu : la publication automatique attend, pour ne rien envoyer au montage.
 */
export function useIsClientStation(): boolean | null {
  const { state, known } = useTrackedClientState();
  return known ? state.status !== 'disconnected' : null;
}

/** Poste client connecté, lu à l'appel (action ponctuelle, #2725) ; poste seul si l'état manque */
export async function isClientStation(client: BpmClient): Promise<boolean> {
  try {
    const s = await client.query('getClientConnection', {});
    return !!s && s.status !== 'disconnected';
  } catch {
    return false;
  }
}

/** État de la connexion ; session fermée par le serveur : écran rechargé (en-tête seul) */
export function useClientConnection(): ClientState {
  return useTrackedClientState(s => {
    if (s.status === 'disconnected' && s.closedByServer) {
      try {
        sessionStorage.setItem(CLOSED_FLAG, '1');
      } catch {
        /* stockage indisponible : pas d'annonce après rechargement */
      }
      reloadScreen();
    }
  }).state;
}

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/**
 * Où sont hébergées les épreuves, lu sur la page d'accueil : ce poste (poste seul) ou le poste
 * serveur distant (mode client). Rien tant que l'état n'est pas connu, pour ne pas annoncer
 * « local » à tort au premier affichage.
 */
export const HostingStatus: React.FC = () => {
  const { t } = useTranslation();
  const { state, known } = useTrackedClientState();
  if (!known) return null;
  if (state.status === 'disconnected') {
    return (
      <p className="hosting-status" role="status">
        {t('client.hosting_local')}
      </p>
    );
  }
  return (
    <p className="hosting-status hosting-status--remote" role="status">
      {t('client.hosting_remote', { server: hostOf(state.url ?? ''), login: state.login ?? '' })}
      {state.status === 'reconnecting' && ` · ${t('client.reconnecting')}`}
    </p>
  );
};

export const ClientConnectionControl: React.FC<{ state: ClientState }> = ({ state }) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(CLOSED_FLAG)) {
        sessionStorage.removeItem(CLOSED_FLAG);
        showToast(t('client.closed_by_server'), 'warning');
      }
    } catch {
      /* stockage indisponible */
    }
  }, [showToast, t]);

  if (state.status === 'disconnected') {
    return (
      <>
        <Button
          className="btn-icon-label"
          onClick={() => setOpen(true)}
          title={t('client.connect_title')}
        >
          <Link2 size={15} />
          <span className="header-btn-label">{t('client.connect_button')}</span>
        </Button>
        {/* Hors de l'en-tête : son flou (backdrop-filter) contiendrait la fenêtre fixe */}
        {open &&
          createPortal(
            <ConnectServerModal onClose={() => setOpen(false)} onConnected={reloadScreen} />,
            document.body
          )}
      </>
    );
  }

  return (
    <div className="client-banner" role="status">
      <span className="client-banner-label">
        {t('client.banner', { login: state.login ?? '', server: hostOf(state.url ?? '') })}
      </span>
      {state.insecure && <span className="client-banner-chip">{t('client.insecure_chip')}</span>}
      {state.status === 'reconnecting' && (
        <span className="client-banner-chip client-banner-chip--alert">
          {t('client.reconnecting')}
        </span>
      )}
      <Button
        variant="ghost"
        className="btn-icon"
        title={t('client.disconnect')}
        aria-label={t('client.disconnect')}
        onClick={() =>
          void client
            .call('disconnectServer', {})
            .then(reloadScreen)
            .catch(() => undefined)
        }
      >
        <Unlink size={15} />
      </Button>
    </div>
  );
};
