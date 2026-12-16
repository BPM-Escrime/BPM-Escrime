/**
 * BPM - Escrime - Paramètres → Mode Client-Serveur : rôles personnalisés et journal de sécurité
 * (docs/adr/0054, lot 5). Rôles : listRoles, createRole, updateRole, deleteRole ; cases des
 * permissions : listPermissions (accordables seulement). Journal : listStationAudit. L'écran
 * affiche, il ne décide pas : l'anti-escalade et les refus viennent du moteur.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil, Trash2 } from 'lucide-react';
import { useTranslation } from '../hooks/useTranslation';
import { useBpmClient } from '../api/BpmClientContext';
import { toError } from '../../shared/services/logger';
import { useToast } from './Toast';
import { Button } from './common/Button';
import { Icon } from './common/Icon';
import { HINT, BOLD } from './settingsModal.styles';

interface RoleView {
  id: string;
  name: string;
  description: string;
  permissions: string[];
}
interface PermissionView {
  id: string;
  risk: string;
  scopes: string[];
  grantable: boolean;
}
interface AuditView {
  at: string;
  account: string;
  command: string;
  permission: string;
  scope: string;
  decision: string;
}

/** Libellés des décisions du journal (clés statiques, ADR-0054 § 8) */
const DECISION_KEYS = {
  permission_denied: 'clientServer.audit_permission_denied',
  scope_denied: 'clientServer.audit_scope_denied',
  lease_required: 'clientServer.audit_lease_required',
  changed: 'clientServer.audit_changed',
} as const;

/** Refus du catalogue traduits (ADR-0009, clés `apiError.<code>`) */
const ERROR_KEYS = {
  role_name_taken: 'apiError.role_name_taken',
  role_in_use: 'apiError.role_in_use',
  role_not_found: 'apiError.role_not_found',
} as const;

/** Libellés des rôles système (clés statiques) */
const ROLE_LABELS = {
  admin: 'clientServer.role_admin',
  dayDirector: 'clientServer.role_dayDirector',
  competitionDirector: 'clientServer.role_competitionDirector',
  assistant: 'clientServer.role_assistant',
  checkIn: 'clientServer.role_checkIn',
  clubManager: 'clientServer.role_clubManager',
  referee: 'clientServer.role_referee',
  public: 'clientServer.role_public',
} as const;

/** Groupe d'une permission : ce qui précède les deux-points (`pools:draw` → `pools`) */
const groupOf = (id: string): string => id.split(':')[0] ?? id;

/** Rôles personnalisés : création, permissions par groupe, suppression */
export const StationRolesSettings: React.FC = () => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { showToast } = useToast();
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [catalogue, setCatalogue] = useState<PermissionView[]>([]);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<string | null>(null);
  const [editPicked, setEditPicked] = useState<Set<string>>(new Set());

  const reload = useCallback(async () => {
    try {
      setRoles((await client.query('listRoles', {})).roles);
    } catch {
      setRoles([]);
    }
  }, [client]);

  useEffect(() => {
    void reload();
    client
      .query('listPermissions', {})
      .then(r => setCatalogue(r.permissions.filter(p => p.grantable)))
      .catch(() => setCatalogue([]));
  }, [client, reload]);

  const groups = useMemo(() => {
    const byGroup = new Map<string, PermissionView[]>();
    for (const p of catalogue) {
      const key = groupOf(p.id);
      byGroup.set(key, [...(byGroup.get(key) ?? []), p]);
    }
    return [...byGroup.entries()];
  }, [catalogue]);

  const fail = (err: unknown) => {
    const code = (err as { code?: unknown }).code;
    const message =
      typeof code === 'string' && code in ERROR_KEYS
        ? t(ERROR_KEYS[code as keyof typeof ERROR_KEYS])
        : toError(err).message;
    showToast(t('clientServer.roles_failed', { message }), 'error');
  };

  const flip = (set: Set<string>, id: string): Set<string> => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
  const toggle = (id: string) => setPicked(prev => flip(prev, id));
  const toggleEdit = (id: string) => setEditPicked(prev => flip(prev, id));

  const saveEdit = async (roleId: string) => {
    try {
      await client.call('updateRole', { roleId, permissions: [...editPicked] });
      setEditing(null);
      showToast(t('clientServer.roles_updated'), 'success');
      await reload();
    } catch (err) {
      fail(err);
    }
  };

  /** Cases par groupe, en volets dépliables : même rendu pour la création et la modification */
  const boxes = (chosen: Set<string>, onToggle: (id: string) => void) =>
    groups.map(([group, perms]) => {
      const count = perms.filter(p => chosen.has(p.id)).length;
      return (
        <details key={group} className="station-perm-group">
          <summary>
            <span className="station-perm-group-name">{group}</span>
            <span className="station-perm-group-count">
              {count}/{perms.length}
            </span>
          </summary>
          <div className="station-perm-grid">
            {perms.map(p => (
              <label key={p.id} className="station-perm">
                <input
                  type="checkbox"
                  checked={chosen.has(p.id)}
                  onChange={() => onToggle(p.id)}
                  aria-label={p.id}
                />
                <span>{p.id}</span>
              </label>
            ))}
          </div>
        </details>
      );
    });

  const create = async () => {
    try {
      await client.call('createRole', { name, permissions: [...picked] });
      setName('');
      setPicked(new Set());
      showToast(t('clientServer.roles_created'), 'success');
      await reload();
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (roleId: string) => {
    try {
      await client.call('deleteRole', { roleId });
      showToast(t('clientServer.roles_deleted'), 'success');
      await reload();
    } catch (err) {
      fail(err);
    }
  };

  return (
    <div className="form-group">
      <label style={BOLD}>{t('clientServer.roles_title')}</label>
      <p style={HINT}>{t('clientServer.roles_hint')}</p>
      {roles.length === 0 ? (
        <p style={HINT}>{t('clientServer.roles_none')}</p>
      ) : (
        <ul className="mcp-folder-list">
          {roles.map(r => (
            <li key={r.id} className="mcp-folder station-account">
              <strong>{r.name}</strong>
              <span className="mcp-folder-default">
                {t('clientServer.roles_permissions_n', { count: r.permissions.length })}
              </span>
              <Button
                type="button"
                variant="ghost"
                title={t('clientServer.roles_edit')}
                aria-label={t('clientServer.roles_edit')}
                onClick={() => {
                  setEditing(editing === r.id ? null : r.id);
                  setEditPicked(new Set(r.permissions));
                }}
              >
                <Icon icon={Pencil} />
              </Button>
              <Button
                type="button"
                variant="ghost"
                title={t('clientServer.roles_delete')}
                aria-label={t('clientServer.roles_delete')}
                onClick={() => void remove(r.id)}
              >
                <Icon icon={Trash2} />
              </Button>
              {editing === r.id && (
                <div className="station-role-edit">
                  {boxes(editPicked, toggleEdit)}
                  <Button
                    type="button"
                    disabled={editPicked.size === 0}
                    onClick={() => void saveEdit(r.id)}
                  >
                    {t('clientServer.roles_save')}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <details className="station-role-create">
        <summary>{t('clientServer.roles_create')}</summary>
        <div className="station-role-create-body">
          <input
            className="form-input"
            placeholder={t('clientServer.roles_name')}
            aria-label={t('clientServer.roles_name')}
            value={name}
            autoComplete="off"
            onChange={e => setName(e.target.value)}
          />
          {boxes(picked, toggle)}
          <Button
            type="button"
            disabled={name.trim().length < 2 || picked.size === 0}
            onClick={() => void create()}
          >
            {t('clientServer.roles_add')}
          </Button>
        </div>
      </details>
    </div>
  );
};

/** Journal de sécurité : refus et changements, les plus récents d'abord, identifiants seulement */
export const StationAuditSettings: React.FC = () => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const [entries, setEntries] = useState<AuditView[]>([]);

  useEffect(() => {
    client
      .query('listStationAudit', { limit: 50 })
      .then(r => setEntries(r.entries))
      .catch(() => setEntries([]));
  }, [client]);

  return (
    <div className="form-group">
      <label style={BOLD}>{t('clientServer.audit_title')}</label>
      <p style={HINT}>{t('clientServer.audit_hint')}</p>
      {entries.length === 0 ? (
        <p style={HINT}>{t('clientServer.audit_none')}</p>
      ) : (
        <ul className="mcp-folder-list">
          {entries.map((e, i) => (
            <li key={`${e.at}-${i}`} className="mcp-folder station-account">
              <span>{e.at}</span>
              <strong>{e.command}</strong>
              <span className="mcp-folder-default">
                {e.permission} · {e.scope} ·{' '}
                {t(
                  DECISION_KEYS[e.decision as keyof typeof DECISION_KEYS] ?? DECISION_KEYS.changed
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** Matrice en lecture : permissions de chaque rôle système, fournies par le moteur (listRoles) */
export const StationRolesMatrix: React.FC = () => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const [systemRoles, setSystemRoles] = useState<{ id: string; permissions: string[] }[]>([]);

  useEffect(() => {
    client
      .query('listRoles', {})
      .then(r => setSystemRoles(r.systemRoles))
      .catch(() => setSystemRoles([]));
  }, [client]);

  const rows = useMemo(() => {
    const totals = new Map<string, Set<string>>();
    for (const role of systemRoles) {
      for (const id of role.permissions) {
        const g = groupOf(id);
        totals.set(g, new Set([...(totals.get(g) ?? []), id]));
      }
    }
    return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [systemRoles]);

  return (
    <div className="form-group">
      <label style={BOLD}>{t('clientServer.matrix_title')}</label>
      <p style={HINT}>{t('clientServer.matrix_hint')}</p>
      <table>
        <thead>
          <tr>
            <th scope="col">{t('clientServer.matrix_group')}</th>
            {systemRoles.map(r => (
              <th key={r.id} scope="col">
                {t(ROLE_LABELS[r.id as keyof typeof ROLE_LABELS] ?? 'clientServer.role_public')}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([group, all]) => (
            <tr key={group}>
              <th scope="row">{group}</th>
              {systemRoles.map(r => (
                <td key={r.id}>
                  {`${r.permissions.filter(id => all.has(id)).length}/${all.size}`}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
