/**
 * BPM - Escrime - Paramètres → Mode Client-Serveur (#1982, docs/adr/0029)
 * Mode serveur du poste (activation, port 8065 par défaut, HTTPS) : getStationServerStatus,
 * updateStationServerSettings. Comptes des postes clients, déclarés une seule fois pour toutes
 * les épreuves : listStationAccounts, createStationAccount, updateStationAccount,
 * deleteStationAccount. Fonctions du poste, jamais servies sur le réseau. Empreinte du
 * certificat en infobulle de l'adresse, à comparer sur le poste client.
 * Licensed under GPL-3.0
 */
import { StationJoinQr } from './app/StationJoinQr';
import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
import { useBpmClient } from '../api/BpmClientContext';
import { useStationApi } from '../api/stationApi';
import { toError } from '../../shared/services/logger';
import { CREATABLE_ROLES, type StationAccountView } from '../../shared/domain/stations/accounts';
import type { StationRole } from '../../shared/domain/stations/roles';
import type { Scope } from '../../shared/domain/stations/permissions';
import type { DiskUsage } from '../../shared/domain/stations/diskUsage';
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

/** Refus de la mise à jour traduits (ADR-0009) ; le détail de `update_refused` est au journal du serveur */
const UPDATE_ERROR_KEYS = {
  update_none: 'apiError.update_none',
  update_refused: 'apiError.update_refused',
  update_unreachable: 'apiError.update_unreachable',
  unavailable: 'apiError.unavailable',
  restore_refused: 'apiError.restore_refused',
  restore_busy: 'apiError.restore_busy',
  backup_no_space: 'apiError.backup_no_space',
  write_failed: 'apiError.backup_write_failed',
  internal: 'apiError.internal',
} as const;

const updateErrorText = (e: unknown, t: (key: string) => string): string => {
  const code = (e as { code?: unknown })?.code;
  return typeof code === 'string' && code in UPDATE_ERROR_KEYS
    ? t(UPDATE_ERROR_KEYS[code as keyof typeof UPDATE_ERROR_KEYS])
    : toError(e).message;
};

/** Erreurs des sauvegardes : toujours traduites par leur code, jamais le message brut (ADR-0107 § 7) */
const backupErrorText = (e: unknown, t: (key: string) => string): string => {
  const code = (e as { code?: unknown })?.code;
  return typeof code === 'string' && code in UPDATE_ERROR_KEYS
    ? t(UPDATE_ERROR_KEYS[code as keyof typeof UPDATE_ERROR_KEYS])
    : t('apiError.internal');
};

/** Libellés des rôles système (clés statiques, ADR-0029 « Rôles ») */
const ROLE_KEYS: Record<StationRole, string> = {
  admin: 'clientServer.role_admin',
  dayDirector: 'clientServer.role_dayDirector',
  competitionDirector: 'clientServer.role_competitionDirector',
  assistant: 'clientServer.role_assistant',
  checkIn: 'clientServer.role_checkIn',
  clubManager: 'clientServer.role_clubManager',
  referee: 'clientServer.role_referee',
  public: 'clientServer.role_public',
};

type ServerBackupView = Awaited<
  ReturnType<ReturnType<typeof useStationApi>['backups']['list']>
>[number];
type ServerUpdateView = Awaited<ReturnType<ReturnType<typeof useStationApi>['update']['get']>>;

/** Mode serveur : activation, port, HTTPS, adresse (empreinte en infobulle) */
export const StationServerSettings: React.FC = () => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const stationApi = useStationApi();
  const [status, setStatus] = useState<StationServerStatus | null>(null);
  const [port, setPort] = useState('');
  const [disk, setDisk] = useState<DiskUsage | null>(null);
  // Mise à jour du serveur Pi (ADR-0095 § 5 et 7) : vérification seulement à la demande
  const [update, setUpdate] = useState<ServerUpdateView | null>(null);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);

  // Sauvegardes du serveur Pi (ADR-0106) : restauration par nom, après confirmation explicite
  const [backups, setBackups] = useState<ServerBackupView[]>([]);
  const [confirmBackup, setConfirmBackup] = useState<ServerBackupView | null>(null);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  const apply = useCallback((s: StationServerStatus) => {
    setStatus(s);
    setPort(String(s.port));
  }, []);

  useEffect(() => {
    client
      .query('getStationServerStatus', {})
      .then(apply)
      .catch(() => undefined);
    // Espace disque du dossier de données, avertissement à 80 % (ADR-0095 § 10)
    stationApi.disk
      .getUsage()
      .then(setDisk)
      .catch(() => undefined);
    stationApi.update
      .get()
      .then(u => {
        setUpdate(u);
        if (u.supported) {
          stationApi.backups
            .list()
            .then(setBackups)
            .catch(() => undefined);
        }
      })
      .catch(() => undefined);
  }, [client, stationApi, apply]);

  const checkUpdate = () => {
    setUpdateBusy(true);
    setUpdateMsg(null);
    stationApi.update
      .get(true)
      .then(u => {
        setUpdate(u);
        if (!u.available) setUpdateMsg(t('clientServer.update_none'));
      })
      .catch((e: unknown) =>
        setUpdateMsg(t('clientServer.update_failed', { error: updateErrorText(e, t) }))
      )
      .finally(() => setUpdateBusy(false));
  };

  const installUpdate = () => {
    setUpdateBusy(true);
    setUpdateMsg(t('clientServer.update_installing'));
    stationApi.update
      .install()
      .then(() => {
        setUpdate(u => (u ? { ...u, available: null, pending: true } : u));
        setUpdateMsg(t('clientServer.update_done'));
      })
      .catch((e: unknown) =>
        setUpdateMsg(t('clientServer.update_failed', { error: updateErrorText(e, t) }))
      )
      .finally(() => setUpdateBusy(false));
  };

  const createBackup = () => {
    setBackupBusy(true);
    setBackupMsg(t('clientServer.backups_creating'));
    stationApi.backups
      .create()
      .then(() => {
        setBackupMsg(t('clientServer.backups_created', { date: new Date().toLocaleString() }));
        // La liste se rafraîchit sans remettre en cause la création réussie
        stationApi.backups
          .list()
          .then(setBackups)
          .catch(() => undefined);
      })
      .catch((e: unknown) =>
        setBackupMsg(t('clientServer.backups_create_failed', { error: backupErrorText(e, t) }))
      )
      .finally(() => setBackupBusy(false));
  };

  const restoreBackup = (b: ServerBackupView) => {
    setBackupBusy(true);
    setBackupMsg(t('clientServer.backups_restoring'));
    stationApi.backups
      .restore(b.name)
      .then(() => {
        setConfirmBackup(null);
        setBackupMsg(t('clientServer.backups_done'));
      })
      .catch((e: unknown) => {
        setConfirmBackup(null);
        setBackupMsg(t('clientServer.backups_failed', { error: updateErrorText(e, t) }));
      })
      .finally(() => setBackupBusy(false));
  };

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
      {status.running && status.url && status.fingerprint && (
        <StationJoinQr url={status.url} fingerprint={status.fingerprint} />
      )}
      {disk && (
        <p style={HINT} role={disk.warning ? 'alert' : 'status'} data-testid="server-disk">
          {t(disk.warning ? 'clientServer.disk_warning' : 'clientServer.disk', {
            percent: disk.usedPercent,
            free: (disk.freeBytes / 1024 ** 3).toFixed(1),
          })}
        </p>
      )}
      {update?.supported && (
        <div data-testid="server-update">
          <p style={HINT}>
            {t('clientServer.update_current', {
              version: update.current.version,
              build: update.current.build,
            })}
          </p>
          {update.pending && <p style={HINT}>{t('clientServer.update_pending')}</p>}
          {update.available && (
            <p style={HINT}>
              {t('clientServer.update_available', {
                version: update.available.version ?? String(update.available.build),
              })}
            </p>
          )}
          {updateMsg && (
            <p style={HINT} role="status">
              {updateMsg}
            </p>
          )}
          <Button
            type="button"
            variant="secondary"
            disabled={updateBusy || update.pending}
            onClick={update.available ? installUpdate : checkUpdate}
          >
            {t(update.available ? 'clientServer.update_install' : 'clientServer.update_check')}
          </Button>
        </div>
      )}
      {update?.supported && (
        <div data-testid="server-backups">
          <p style={HINT}>{t('clientServer.backups_title')}</p>
          <Button type="button" variant="secondary" disabled={backupBusy} onClick={createBackup}>
            {t('clientServer.backups_create')}
          </Button>
          <ul style={HINT}>
            {backups.map(b => (
              <li key={b.name}>
                {t(`clientServer.backups_kind_${b.kind}`)} — {new Date(b.date).toLocaleString()}{' '}
                <Button
                  type="button"
                  variant="secondary"
                  disabled={backupBusy}
                  onClick={() => setConfirmBackup(b)}
                >
                  {t('clientServer.backups_restore')}
                </Button>
              </li>
            ))}
          </ul>
          {confirmBackup && (
            <div role="alertdialog" aria-label={t('clientServer.backups_restore')}>
              <p style={HINT} role="alert">
                {t('clientServer.backups_confirm', {
                  date: new Date(confirmBackup.date).toLocaleString(),
                })}
              </p>
              <Button
                type="button"
                variant="danger"
                disabled={backupBusy}
                onClick={() => restoreBackup(confirmBackup)}
              >
                {t('clientServer.backups_confirm_yes')}
              </Button>{' '}
              <Button type="button" variant="secondary" onClick={() => setConfirmBackup(null)}>
                {t('clientServer.backups_cancel')}
              </Button>
            </div>
          )}
          {backupMsg && (
            <p style={HINT} role="status">
              {backupMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

/** Identifiant d'une portée (la portée `station` n'en a pas) */
const idOf = (scope: Scope): string => ('id' in scope ? (scope.id ?? '') : '');

type ScopeKind = 'competition' | 'arena' | 'weapon';

/** Armes du Mode Club proposées en portée (code → clé de libellé) */
const CLUB_WEAPON_CHOICES: readonly { id: string; label: string }[] = [
  { id: 'E', label: 'clientServer.accounts_weapon_E' },
  { id: 'F', label: 'clientServer.accounts_weapon_F' },
  { id: 'S', label: 'clientServer.accounts_weapon_S' },
  { id: 'L', label: 'clientServer.accounts_weapon_L' },
  { id: 'C', label: 'clientServer.accounts_weapon_C' },
  { id: 'A', label: 'clientServer.accounts_weapon_A' },
];

/** Rôle et portée d'un compte : mêmes choix à la création et à la modification */
const RoleScopeFields: React.FC<{
  customRoles: { id: string; name: string }[];
  /** Épreuves proposées : liste déroulante à choix multiple (ids séparés par des virgules) */
  competitions: { id: string; title: string }[];
  role: string;
  onRole: (v: string) => void;
  scopeType: ScopeKind;
  onScopeType: (v: ScopeKind) => void;
  scopeText: string;
  onScopeText: (v: string) => void;
}> = ({
  customRoles,
  competitions,
  role,
  onRole,
  scopeType,
  onScopeType,
  scopeText,
  onScopeText,
}) => {
  const { t } = useTranslation();
  const chosen = scopeText
    .split(',')
    .map(v => v.trim())
    .filter(Boolean);
  const pickable =
    scopeType === 'weapon'
      ? CLUB_WEAPON_CHOICES.map(w => ({ id: w.id, title: t(w.label) }))
      : scopeType === 'competition'
        ? competitions
        : [];
  const flip = (id: string) =>
    onScopeText((chosen.includes(id) ? chosen.filter(c => c !== id) : [...chosen, id]).join(', '));
  return (
    <>
      <select
        className="form-input"
        aria-label={t('clientServer.accounts_role')}
        value={role}
        onChange={e => onRole(e.target.value)}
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
        onChange={e => onScopeType(e.target.value as ScopeKind)}
      >
        <option value="competition">{t('clientServer.accounts_scope_type_competition')}</option>
        <option value="arena">{t('clientServer.accounts_scope_type_arena')}</option>
        <option value="weapon">{t('clientServer.accounts_scope_type_weapon')}</option>
      </select>
      {pickable.length > 0 ? (
        <details className="station-perm-group station-scope-picker">
          <summary aria-label={t('clientServer.accounts_scope')}>
            <span className="station-perm-group-name">
              {chosen.length === 0
                ? t('clientServer.accounts_scope_all')
                : t('clientServer.accounts_scope_n', { count: chosen.length })}
            </span>
          </summary>
          <div className="station-perm-grid">
            {pickable.map(c => (
              <label key={c.id} className="station-perm">
                <input
                  type="checkbox"
                  checked={chosen.includes(c.id)}
                  onChange={() => flip(c.id)}
                  aria-label={c.title}
                />
                <span>{c.title}</span>
              </label>
            ))}
          </div>
        </details>
      ) : (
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
          onChange={e => onScopeText(e.target.value)}
        />
      )}
    </>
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
  const [competitions, setCompetitions] = useState<{ id: string; title: string }[]>([]);
  const [roleChoice, setRoleChoice] = useState<string>('assistant');
  const [scopeText, setScopeText] = useState('');
  const [scopeType, setScopeType] = useState<ScopeKind>('competition');
  // Modification du rôle et de la portée d'un compte existant
  const [roleEditing, setRoleEditing] = useState<string | null>(null);
  const [editRole, setEditRole] = useState('assistant');
  const [editScopeType, setEditScopeType] = useState<ScopeKind>('competition');
  const [editScopeText, setEditScopeText] = useState('');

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
    // Présélection du rôle à la création : réglage du poste serveur, n'attribue aucun droit
    // (docs/adr/0096 § 2, docs/adr/0099 § 3) ; refus ou réglage absent : assistant
    client
      .query('getDefaultAccountRole', {})
      .then(r => setRoleChoice(r.roleId))
      .catch(() => undefined);
    client
      .query('listCompetitions', {})
      .then(list => setCompetitions(list.map(c => ({ id: c.id, title: c.title }))))
      .catch(() => setCompetitions([]));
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
      const typed = scopeType !== 'competition';
      await client.call('createStationAccount', {
        login,
        password,
        role: system ? (roleChoice as StationRole) : 'assistant',
        competitionIds: typed ? [] : ids,
        ...(typed && ids.length > 0
          ? { scopes: ids.map(id => ({ type: scopeType as 'arena' | 'weapon', id })) }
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

  const startRoleEdit = (a: StationAccountView) => {
    const arenas = (a.scopes ?? []).filter(sc => sc.type === 'arena');
    const weapons = (a.scopes ?? []).filter(sc => sc.type === 'weapon');
    const typedScopes = arenas.length > 0 ? arenas : weapons;
    const ids =
      typedScopes.length > 0
        ? typedScopes.map(sc => idOf(sc))
        : (a.scopes ?? [])
            .filter(sc => sc.type === 'competition')
            .map(sc => idOf(sc))
            .concat(a.scopes === undefined ? a.competitionIds : []);
    setRoleEditing(roleEditing === a.id ? null : a.id);
    setEditRole((a.roleIds ?? [a.role])[0] ?? a.role);
    setEditScopeType(arenas.length > 0 ? 'arena' : weapons.length > 0 ? 'weapon' : 'competition');
    setEditScopeText(ids.filter(Boolean).join(', '));
  };

  const saveRole = async (a: StationAccountView) => {
    try {
      const ids = editScopeText
        .split(',')
        .map(v => v.trim())
        .filter(Boolean);
      // Les autres portées (phase, piste…) sont gardées ; arène, épreuve et arme viennent du choix
      const kept = (a.scopes ?? []).filter(
        sc => sc.type !== 'arena' && sc.type !== 'competition' && sc.type !== 'weapon'
      );
      const chosen = ids.map(id => ({ type: editScopeType, id }));
      await client.call('updateStationAccount', {
        accountId: a.id,
        // Le rôle choisi remplace le premier ; les autres rôles du compte sont gardés
        roleIds: [editRole, ...(a.roleIds ?? [a.role]).slice(1).filter(id => id !== editRole)],
        scopes: [...kept, ...chosen],
      });
      setRoleEditing(null);
      showToast(t('clientServer.accounts_updated'), 'success');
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
                  title={t('clientServer.accounts_edit')}
                  aria-label={t('clientServer.accounts_edit')}
                  onClick={() => startRoleEdit(a)}
                >
                  <Icon icon={Pencil} />
                </Button>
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
              {roleEditing === a.id && (
                <span className="u-row">
                  <RoleScopeFields
                    customRoles={customRoles}
                    competitions={competitions}
                    role={editRole}
                    onRole={setEditRole}
                    scopeType={editScopeType}
                    onScopeType={setEditScopeType}
                    scopeText={editScopeText}
                    onScopeText={setEditScopeText}
                  />
                  <Button type="button" onClick={() => void saveRole(a)}>
                    {t('clientServer.roles_save')}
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
        <RoleScopeFields
          customRoles={customRoles}
          competitions={competitions}
          role={roleChoice}
          onRole={setRoleChoice}
          scopeType={scopeType}
          onScopeType={setScopeType}
          scopeText={scopeText}
          onScopeText={setScopeText}
        />
        <Button type="button" disabled={!login || !password} onClick={() => void create()}>
          {t('clientServer.accounts_add')}
        </Button>
      </div>
    </div>
  );
};
