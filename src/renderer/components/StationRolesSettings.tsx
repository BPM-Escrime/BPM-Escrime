/**
 * BPM - Escrime - Paramètres → Mode Client-Serveur : rôles personnalisés et journal de sécurité
 * (docs/adr/0054, lot 5). Rôles : listRoles, createRole, updateRole, deleteRole ; cases des
 * permissions : listPermissions (accordables seulement). Journal : listStationAudit. L'écran
 * affiche, il ne décide pas : l'anti-escalade et les refus viennent du moteur.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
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

  const fail = (err: unknown) =>
    showToast(t('clientServer.roles_failed', { message: toError(err).message }), 'error');

  const toggle = (id: string) =>
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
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
                title={t('clientServer.roles_delete')}
                aria-label={t('clientServer.roles_delete')}
                onClick={() => void remove(r.id)}
              >
                <Icon icon={Trash2} />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <input
        className="form-input"
        placeholder={t('clientServer.roles_name')}
        aria-label={t('clientServer.roles_name')}
        value={name}
        autoComplete="off"
        onChange={e => setName(e.target.value)}
      />
      {groups.map(([group, perms]) => (
        <fieldset key={group}>
          <legend style={HINT}>{group}</legend>
          {perms.map(p => (
            <div key={p.id}>
              <label>
                <input
                  type="checkbox"
                  checked={picked.has(p.id)}
                  onChange={() => toggle(p.id)}
                  aria-label={p.id}
                />{' '}
                {p.id}
              </label>
            </div>
          ))}
        </fieldset>
      ))}
      <Button
        type="button"
        disabled={name.trim().length < 2 || picked.size === 0}
        onClick={() => void create()}
      >
        {t('clientServer.roles_add')}
      </Button>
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
