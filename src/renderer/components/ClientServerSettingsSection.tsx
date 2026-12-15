/**
 * BPM - Escrime - Paramètres → Mode Client-Serveur (#1982, docs/adr/0029)
 * Mode serveur du poste (activation, port 8065 par défaut, HTTPS) : getStationServerStatus,
 * updateStationServerSettings. Comptes des postes clients, déclarés une seule fois pour toutes
 * les épreuves : listStationAccounts, createStationAccount, updateStationAccount,
 * deleteStationAccount. Fonctions du poste, jamais servies sur le réseau. Empreinte du
 * certificat en infobulle de l'adresse, à comparer sur le poste client.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Trash2 } from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
import { useBpmClient } from '../api/BpmClientContext';
import { toError } from '../../shared/services/logger';
import { CREATABLE_ROLES, type StationAccountView } from '../../shared/domain/stations/accounts';
import type { StationRole } from '../../shared/domain/stations/roles';
import type { StationServerStatus } from '../../shared/types/stationServer';
import { useToast } from './Toast';
import { Button } from './common/Button';
import { Icon } from './common/Icon';
import { HINT, BOLD, TOGGLE_LABEL } from './settingsModal.styles';

const ERROR_KEYS = {
  login_taken: 'apiError.login_taken',
  weak_password: 'apiError.weak_password',
} as const;

/** Démarrage impossible : codes du catalogue traduits (ADR-0009, clés `apiError.<code>`) */
const START_ERROR_KEYS = {
  port_in_use: 'apiError.port_in_use',
  tls_cert_failed: 'apiError.tls_cert_failed',
  internal: 'apiError.internal',
} as const;

/** Libellés des rôles système (clés statiques, ADR-0029 « Rôles ») */
const ROLE_KEYS: Record<StationRole, string> = {
  admin: 'clientServer.role_admin',
  dayDirector: 'clientServer.role_dayDirector',
  competitionDirector: 'clientServer.role_competitionDirector',
  assistant: 'clientServer.role_assistant',
  checkIn: 'clientServer.role_checkIn',
  referee: 'clientServer.role_referee',
  public: 'clientServer.role_public',
};

/** Mode serveur : activation, port, HTTPS, adresse (empreinte en infobulle) */
export const StationServerSettings: React.FC = () => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const [status, setStatus] = useState<StationServerStatus | null>(null);
  const [port, setPort] = useState('');

  const apply = useCallback((s: StationServerStatus) => {
    setStatus(s);
    setPort(String(s.port));
  }, []);

  useEffect(() => {
    client
      .query('getStationServerStatus', {})
      .then(apply)
      .catch(() => undefined);
  }, [client, apply]);

  const change = (patch: {
    enabled?: boolean;
    port?: number;
    useHttps?: boolean;
    startAtLaunch?: boolean;
  }) =>
    void client
      .call('updateStationServerSettings', patch)
      .then(apply)
      .catch(() => undefined);

  if (!status) return null;

  const fingerprintTip = status.fingerprint
    ? `${t('clientServer.fingerprint')} ${status.fingerprint}`
    : undefined;

  return (
    <div className="form-group">
      <label style={BOLD}>{t('clientServer.server_title')}</label>
      <p style={HINT}>{t('clientServer.server_hint')}</p>
      <label className="u-row" style={TOGGLE_LABEL}>
        <input
          type="checkbox"
          checked={status.enabled}
          onChange={e => change({ enabled: e.target.checked })}
        />
        {t('clientServer.enable')}
      </label>
      <div className="u-row">
        <label htmlFor="station-server-port">{t('clientServer.port')}</label>
        <input
          id="station-server-port"
          className="form-input mcp-port-input"
          type="number"
          min={1024}
          max={65535}
          value={port}
          onChange={e => setPort(e.target.value)}
          onBlur={() => {
            if (Number(port) !== status.port) change({ port: Number(port) });
          }}
        />
      </div>
      <label className="u-row" style={TOGGLE_LABEL}>
        <input
          type="checkbox"
          checked={status.useHttps}
          onChange={e => change({ useHttps: e.target.checked })}
        />
        {t('clientServer.https')}
      </label>
      {!status.useHttps && <p style={HINT}>{t('clientServer.http_warning')}</p>}
      <label className="u-row" style={TOGGLE_LABEL}>
        <input
          type="checkbox"
          checked={status.startAtLaunch}
          onChange={e => change({ startAtLaunch: e.target.checked })}
        />
        {t('clientServer.start_at_launch')}
      </label>
      <p style={HINT} role="status">
        {status.running && status.url ? (
          <>
            {t('clientServer.address')}{' '}
            {/* Infobulle au survol et au focus (CSS), lue aussi par les lecteurs d'écran */}
            <code
              className="station-server-url"
              data-tooltip={fingerprintTip}
              aria-label={fingerprintTip ? `${status.url} — ${fingerprintTip}` : undefined}
              tabIndex={fingerprintTip ? 0 : undefined}
            >
              {status.url}
            </code>
          </>
        ) : status.error ? (
          t('clientServer.error', {
            error:
              status.error in START_ERROR_KEYS
                ? t(START_ERROR_KEYS[status.error as keyof typeof START_ERROR_KEYS])
                : status.error,
          })
        ) : (
          t('clientServer.stopped')
        )}
      </p>
    </div>
  );
};

/** Comptes des postes clients (rôle assistant), pour toutes les épreuves du poste */
export const StationAccountsSettings: React.FC = () => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { showToast } = useToast();
  const [accounts, setAccounts] = useState<StationAccountView[]>([]);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [customRoles, setCustomRoles] = useState<{ id: string; name: string }[]>([]);
  const [roleChoice, setRoleChoice] = useState<string>('assistant');
  const [scopeText, setScopeText] = useState('');
  const [scopeType, setScopeType] = useState<'competition' | 'arena'>('competition');

  const reload = useCallback(async () => {
    try {
      setAccounts((await client.query('listStationAccounts', {})).accounts);
    } catch {
      setAccounts([]);
    }
  }, [client]);

  useEffect(() => {
    void reload();
    client
      .query('listRoles', {})
      .then(r => setCustomRoles(r.roles))
      .catch(() => setCustomRoles([]));
  }, [client, reload]);

  // Refus connus traduits (clés `apiError.<code>`, ADR-0009) ; sinon le message du moteur
  const fail = (err: unknown) => {
    const code = (err as { code?: unknown }).code;
    const message =
      typeof code === 'string' && code in ERROR_KEYS
        ? t(ERROR_KEYS[code as keyof typeof ERROR_KEYS])
        : toError(err).message;
    showToast(t('clientServer.accounts_failed', { message }), 'error');
  };

  const create = async () => {
    try {
      const system = (CREATABLE_ROLES as readonly string[]).includes(roleChoice);
      const ids = scopeText
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
      // Portée choisie par l'utilisateur, indépendante du rôle (le moteur impose l'arène à un arbitre) ;
      // vide = tout le poste
      const arena = scopeType === 'arena';
      await client.call('createStationAccount', {
        login,
        password,
        role: system ? (roleChoice as StationRole) : 'assistant',
        competitionIds: arena ? [] : ids,
        ...(arena && ids.length > 0
          ? { scopes: ids.map(id => ({ type: 'arena' as const, id })) }
          : {}),
        ...(system ? {} : { roleIds: [roleChoice] }),
      });
      setScopeText('');
      setLogin('');
      setPassword('');
      showToast(t('clientServer.accounts_created'), 'success');
      await reload();
    } catch (err) {
      fail(err);
    }
  };

  const changePassword = async (accountId: string) => {
    try {
      await client.call('updateStationAccount', { accountId, password: newPassword });
      setEditing(null);
      setNewPassword('');
      showToast(t('clientServer.accounts_pwd_changed'), 'success');
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (accountId: string) => {
    try {
      await client.call('deleteStationAccount', { accountId });
      showToast(t('clientServer.accounts_deleted'), 'success');
      await reload();
    } catch (err) {
      fail(err);
    }
  };

  // Comptes d'avant le mode Client-Serveur : épreuves désignées gardées
  const rolesOf = (a: StationAccountView) =>
    (a.roleIds ?? [a.role])
      .map(id =>
        id in ROLE_KEYS
          ? t(ROLE_KEYS[id as StationRole])
          : (customRoles.find(r => r.id === id)?.name ?? id)
      )
      .join(', ');

  const scopeOf = (a: StationAccountView) =>
    a.competitionIds.length === 0
      ? t('clientServer.accounts_scope_all')
      : t('clientServer.accounts_scope_n', { count: a.competitionIds.length });

  return (
    <div className="form-group">
      <label style={BOLD}>{t('clientServer.accounts_title')}</label>
      <p style={HINT}>{t('clientServer.accounts_hint')}</p>
      {accounts.length === 0 ? (
        <p style={HINT}>{t('clientServer.accounts_none')}</p>
      ) : (
        <ul className="mcp-folder-list">
          {accounts.map(a => (
            <li key={a.id} className="mcp-folder station-account">
              <strong>{a.login}</strong>
              <span className="mcp-folder-default">
                {rolesOf(a)} · {scopeOf(a)}
              </span>
              <span className="u-row">
                <Button
                  type="button"
                  variant="ghost"
                  title={t('clientServer.accounts_change_pwd')}
                  aria-label={t('clientServer.accounts_change_pwd')}
                  onClick={() => {
                    setEditing(editing === a.id ? null : a.id);
                    setNewPassword('');
                  }}
                >
                  <Icon icon={KeyRound} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  title={t('clientServer.accounts_delete')}
                  aria-label={t('clientServer.accounts_delete')}
                  onClick={() => void remove(a.id)}
                >
                  <Icon icon={Trash2} />
                </Button>
              </span>
              {editing === a.id && (
                <span className="u-row">
                  <input
                    type="password"
                    className="form-input"
                    placeholder={t('clientServer.accounts_new_pwd')}
                    aria-label={t('clientServer.accounts_new_pwd')}
                    value={newPassword}
                    autoComplete="new-password"
                    onChange={e => setNewPassword(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && newPassword) void changePassword(a.id);
                    }}
                  />
                  <Button
                    type="button"
                    disabled={!newPassword}
                    onClick={() => void changePassword(a.id)}
                  >
                    {t('rsm.set_pwd')}
                  </Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="u-row">
        <input
          className="form-input"
          placeholder={t('clientServer.accounts_login')}
          aria-label={t('clientServer.accounts_login')}
          value={login}
          autoComplete="off"
          onChange={e => setLogin(e.target.value)}
        />
        <input
          type="password"
          className="form-input"
          placeholder={t('clientServer.accounts_pwd_placeholder')}
          aria-label={t('clientServer.accounts_pwd_placeholder')}
          value={password}
          autoComplete="new-password"
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && login && password) void create();
          }}
        />
        <select
          className="form-input"
          aria-label={t('clientServer.accounts_role')}
          value={roleChoice}
          onChange={e => setRoleChoice(e.target.value)}
        >
          {CREATABLE_ROLES.map(r => (
            <option key={r} value={r}>
              {t(ROLE_KEYS[r])}
            </option>
          ))}
          {customRoles.map(r => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
        <select
          className="form-input"
          aria-label={t('clientServer.accounts_scope_type')}
          value={scopeType}
          onChange={e => setScopeType(e.target.value as 'competition' | 'arena')}
        >
          <option value="competition">{t('clientServer.accounts_scope_type_competition')}</option>
          <option value="arena">{t('clientServer.accounts_scope_type_arena')}</option>
        </select>
        <input
          className="form-input"
          placeholder={t(
            scopeType === 'arena'
              ? 'clientServer.accounts_scope_arena'
              : 'clientServer.accounts_scope_competitions'
          )}
          aria-label={t('clientServer.accounts_scope')}
          value={scopeText}
          autoComplete="off"
          onChange={e => setScopeText(e.target.value)}
        />
        <Button type="button" disabled={!login || !password} onClick={() => void create()}>
          {t('clientServer.accounts_add')}
        </Button>
      </div>
    </div>
  );
};
