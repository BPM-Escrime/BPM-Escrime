/**
 * BPM - Escrime - Connexion de ce poste à un poste serveur (#1982, docs/adr/0029, lot 4)
 * Postes serveurs annoncés sur le réseau (mDNS, lot 6) ou adresse saisie, puis certificat : empreinte à comparer avec celle du poste serveur (première
 * connexion en HTTPS), ou avertissement HTTP hors boucle locale ; puis compte. Le processus
 * principal garde le jeton ; l'écran se recharge sur les données du serveur.
 * QR « Rejoindre la salle » (#2460) lu par caméra ou image : adresse remplie, empreinte du QR
 * comparée au certificat servi (égale : confirmée ; différente : refus).
 * Licensed under GPL-3.0
 */
import React, { useState } from 'react';
import { Modal } from '../common/Modal';
import { Button } from '../common/Button';
import { useTranslation } from '../../hooks/useTranslation';
import { useBpmClient } from '../../api/BpmClientContext';
import { toError } from '../../../shared/services/logger';
import { parseJoinCode, sameFingerprint } from '../../../shared/domain/stations/joinCode';
import { QrScanner } from '../club/QrScanner';
import { decodeQrImage } from '../club/qrImage';

interface Certificate {
  url: string;
  secure: boolean;
  loopback: boolean;
  fingerprint: string | null;
  pinned: 'none' | 'match' | 'mismatch';
}

/** Refus connus traduits (clés `apiError.<code>`, ADR-0009) ; sinon le message du moteur */
const ERROR_KEYS = {
  invalid_credentials: 'apiError.invalid_credentials',
  certificate_mismatch: 'apiError.certificate_mismatch',
  certificate_not_confirmed: 'apiError.certificate_not_confirmed',
  insecure_not_accepted: 'apiError.insecure_not_accepted',
} as const;

interface Props {
  onClose: () => void;
  /** Connecté : l'écran se recharge sur les données du serveur */
  onConnected: () => void;
}

export const ConnectServerModal: React.FC<Props> = ({ onClose, onConnected }) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const [url, setUrl] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [cert, setCert] = useState<Certificate | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [acceptInsecure, setAcceptInsecure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<Array<{ name: string; url: string }> | null>(null);
  const [searching, setSearching] = useState(false);
  const [scanning, setScanning] = useState(false);

  const message = (err: unknown) => {
    const code = (err as { code?: unknown }).code;
    return typeof code === 'string' && code in ERROR_KEYS
      ? t(ERROR_KEYS[code as keyof typeof ERROR_KEYS])
      : toError(err).message;
  };

  const search = async () => {
    setSearching(true);
    try {
      setFound(await client.query('listLanServers', {}));
    } catch {
      setFound([]);
    } finally {
      setSearching(false);
    }
  };

  /** `expected` : empreinte lue dans le QR du poste serveur */
  const check = async (target = url, expected?: string) => {
    setBusy(true);
    setError(null);
    setConfirmed(false);
    setAcceptInsecure(false);
    try {
      const next = await client.query('getServerCertificate', { url: target });
      if (expected && !sameFingerprint(expected, next.fingerprint ?? '')) {
        setCert(null);
        setError(t('apiError.certificate_mismatch'));
        return;
      }
      setCert(next);
      setConfirmed(!!expected);
    } catch (err) {
      setCert(null);
      setError(t('client.failed', { message: message(err) }));
    } finally {
      setBusy(false);
    }
  };

  const readJoinCode = (text: string | null) => {
    setScanning(false);
    const join = text ? parseJoinCode(text) : null;
    if (!join) {
      setCert(null);
      setError(t('client.qr_unknown'));
      return;
    }
    setUrl(join.url);
    void check(join.url, join.fingerprint);
  };

  const openImage = async (file: File | undefined) => {
    if (file) readJoinCode(await decodeQrImage(file).catch(() => null));
  };

  const insecure = !!cert && !cert.secure && !cert.loopback;
  const ready =
    !!cert &&
    cert.pinned !== 'mismatch' &&
    (!cert.secure || cert.pinned === 'match' || confirmed) &&
    (!insecure || acceptInsecure) &&
    !!login &&
    !!password;

  const connect = async () => {
    if (!cert) return;
    setBusy(true);
    setError(null);
    try {
      await client.call('connectServer', {
        url: cert.url,
        login,
        password,
        ...(cert.secure && cert.pinned === 'none' && cert.fingerprint
          ? { confirmFingerprint: cert.fingerprint }
          : {}),
        ...(insecure ? { acceptInsecure: true } : {}),
      });
      setPassword('');
      onConnected();
    } catch (err) {
      setError(t('client.failed', { message: message(err) }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={t('client.connect_title')}
      onClose={onClose}
      size="md"
      scroll
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('actions.cancel')}
          </Button>
          <Button variant="primary" disabled={!ready || busy} onClick={() => void connect()}>
            {t('client.connect')}
          </Button>
        </>
      }
    >
      <div className="client-connect-form">
        <Button variant="secondary" disabled={searching} onClick={() => void search()}>
          {t(searching ? 'client.searching' : 'client.search')}
        </Button>
        {found && found.length === 0 && <p>{t('client.none_found')}</p>}
        {found && found.length > 0 && (
          <ul className="client-connect-found" aria-label={t('client.found')}>
            {found.map(server => (
              <li key={server.url}>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setUrl(server.url);
                    void check(server.url);
                  }}
                >
                  {`${server.name} — ${server.url}`}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <Button variant="secondary" disabled={busy} onClick={() => setScanning(v => !v)}>
          {t(scanning ? 'client.scan_stop' : 'client.scan')}
        </Button>
        {scanning && (
          <QrScanner
            onDecode={text => {
              // Un autre QR devant la caméra n'arrête pas la lecture
              if (parseJoinCode(text)) readJoinCode(text);
            }}
          />
        )}
        <label className="client-connect-field">
          <span>{t('client.qr_image')}</span>
          <input type="file" accept="image/*" onChange={e => void openImage(e.target.files?.[0])} />
        </label>
        <label className="client-connect-field">
          <span>{t('client.url_label')}</span>
          <input
            value={url}
            placeholder={t('client.url_placeholder')}
            onChange={e => {
              setUrl(e.target.value);
              setCert(null);
            }}
          />
        </label>
        <Button variant="secondary" disabled={!url || busy} onClick={() => void check()}>
          {t('client.check')}
        </Button>

        {cert?.secure && cert.pinned === 'none' && (
          <div className="client-connect-cert">
            <p>{t('client.fingerprint_label')}</p>
            <code className="client-connect-fingerprint">{cert.fingerprint}</code>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={e => setConfirmed(e.target.checked)}
              />{' '}
              {t('client.fingerprint_confirm')}
            </label>
          </div>
        )}
        {cert?.pinned === 'match' && <p>{t('client.fingerprint_known')}</p>}
        {cert?.pinned === 'mismatch' && (
          <p className="client-connect-error" role="alert">
            {t('apiError.certificate_mismatch')}
          </p>
        )}
        {insecure && (
          <div className="client-connect-cert client-connect-cert--warn">
            <p>{t('client.insecure_warning')}</p>
            <label>
              <input
                type="checkbox"
                checked={acceptInsecure}
                onChange={e => setAcceptInsecure(e.target.checked)}
              />{' '}
              {t('client.insecure_accept')}
            </label>
          </div>
        )}

        {cert && cert.pinned !== 'mismatch' && (
          <>
            <label className="client-connect-field">
              <span>{t('client.login_label')}</span>
              <input
                value={login}
                autoComplete="username"
                onChange={e => setLogin(e.target.value)}
              />
            </label>
            <label className="client-connect-field">
              <span>{t('client.password_label')}</span>
              <input
                type="password"
                value={password}
                autoComplete="current-password"
                onChange={e => setPassword(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && ready && !busy) void connect();
                }}
              />
            </label>
          </>
        )}
        {error && (
          <p className="client-connect-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
};
