/**
 * BPM - Escrime - Comptes des postes clients (#1982, docs/adr/0029, lot 3)
 * Le poste serveur crée les comptes « assistant » : identifiant, mot de passe, épreuves
 * désignées. Passe par le contrat (listStationAccounts, createStationAccount,
 * updateStationAccount, deleteStationAccount), fonction du poste jamais servie sur le réseau.
 * Empreinte du certificat de ce poste, à comparer sur le poste client (lot 4).
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Trash2 } from 'lucide-react';
import { useTranslation } from '../../hooks/useTranslation';
import { useBpmClient } from '../../api/BpmClientContext';
import { toError } from '../../../shared/services/logger';
import type { StationAccountView } from '../../../shared/domain/stations/accounts';
import { useToast } from '../Toast';
import { Icon } from '../common/Icon';

const ERROR_KEYS = {
  login_taken: 'apiError.login_taken',
  weak_password: 'apiError.weak_password',
} as const;

interface Props {
  competitionId: string;
  /** URL du serveur distant (http(s)://ip:port), à saisir sur le poste client */
  serverUrl: string;
}

export const StationAccountsPanel: React.FC<Props> = ({ competitionId, serverUrl }) => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const { showToast } = useToast();
  const [accounts, setAccounts] = useState<StationAccountView[]>([]);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [thisOnly, setThisOnly] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [fingerprint, setFingerprint] = useState<string | null>(null);
  const secure = serverUrl.startsWith('https:');

  useEffect(() => {
    if (!secure) return;
    let alive = true;
    client
      .query('getRemoteCertFingerprint', {})
      .then(fp => alive && setFingerprint(fp))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [client, secure]);

  const reload = useCallback(async () => {
    try {
      setAccounts((await client.query('listStationAccounts', {})).accounts);
    } catch {
      setAccounts([]);
    }
  }, [client]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Refus connus traduits (clés `apiError.<code>`, ADR-0009) ; sinon le message du moteur
  const fail = (err: unknown) => {
    const code = (err as { code?: unknown }).code;
    const message =
      typeof code === 'string' && code in ERROR_KEYS
        ? t(ERROR_KEYS[code as keyof typeof ERROR_KEYS])
        : toError(err).message;
    showToast(t('rsm.accounts_failed', { message }), 'error');
  };

  const create = async () => {
    try {
      await client.call('createStationAccount', {
        login,
        password,
        role: 'assistant',
        competitionIds: thisOnly ? [competitionId] : [],
      });
      setLogin('');
      setPassword('');
      showToast(t('rsm.accounts_created'), 'success');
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
      showToast(t('rsm.accounts_pwd_changed'), 'success');
    } catch (err) {
      fail(err);
    }
  };

  const remove = async (accountId: string) => {
    try {
      await client.call('deleteStationAccount', { accountId });
      showToast(t('rsm.accounts_deleted'), 'success');
      await reload();
    } catch (err) {
      fail(err);
    }
  };

  const scopeOf = (a: StationAccountView) =>
    a.competitionIds.length === 0
      ? t('rsm.accounts_scope_all')
      : a.competitionIds.length === 1 && a.competitionIds[0] === competitionId
        ? t('rsm.accounts_scope_this')
        : t('rsm.accounts_scope_n', { count: a.competitionIds.length });

  return (
    <div className="arena-url-card">
      <div className="arena-url-header">
        <strong>{t('rsm.accounts_card')}</strong>
      </div>
      <p className="arena-url-label">{t('rsm.accounts_hint', { url: serverUrl })}</p>
      {fingerprint && (
        <p className="arena-url-label">
          {t('rsm.accounts_fingerprint')} <code>{fingerprint}</code>
        </p>
      )}
      {accounts.length === 0 ? (
        <p className="arena-url-label">{t('rsm.accounts_none')}</p>
      ) : (
        accounts.map(a => (
          <div key={a.id} className="arena-url-row">
            <span className="arena-url-label">{a.login}</span>
            <span>{scopeOf(a)}</span>
            <button
              className="btn-copy"
              title={t('rsm.accounts_change_pwd')}
              aria-label={t('rsm.accounts_change_pwd')}
              onClick={() => {
                setEditing(editing === a.id ? null : a.id);
                setNewPassword('');
              }}
            >
              <Icon icon={KeyRound} />
            </button>
            <button
              className="btn-copy"
              title={t('rsm.accounts_delete')}
              aria-label={t('rsm.accounts_delete')}
              onClick={() => void remove(a.id)}
            >
              <Icon icon={Trash2} />
            </button>
            {editing === a.id && (
              <>
                <input
                  type="password"
                  className="arena-password-input"
                  placeholder={t('rsm.accounts_new_pwd')}
                  aria-label={t('rsm.accounts_new_pwd')}
                  value={newPassword}
                  autoComplete="new-password"
                  onChange={e => setNewPassword(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && newPassword) void changePassword(a.id);
                  }}
                />
                <button
                  className="btn-copy"
                  title={t('rsm.set_pwd')}
                  aria-label={t('rsm.set_pwd')}
                  disabled={!newPassword}
                  onClick={() => void changePassword(a.id)}
                >
                  ✓
                </button>
              </>
            )}
          </div>
        ))
      )}
      <div className="arena-url-row">
        <input
          className="arena-password-input"
          placeholder={t('rsm.accounts_login')}
          aria-label={t('rsm.accounts_login')}
          value={login}
          autoComplete="off"
          onChange={e => setLogin(e.target.value)}
        />
        <input
          type="password"
          className="arena-password-input"
          placeholder={t('rsm.accounts_pwd_placeholder')}
          aria-label={t('rsm.accounts_pwd_placeholder')}
          value={password}
          autoComplete="new-password"
          onChange={e => setPassword(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && login && password) void create();
          }}
        />
        <button
          className="btn-copy"
          title={t('rsm.accounts_add')}
          aria-label={t('rsm.accounts_add')}
          disabled={!login || !password}
          onClick={() => void create()}
        >
          +
        </button>
      </div>
      <div className="arena-url-row">
        <label className="arena-url-label">
          <input type="checkbox" checked={thisOnly} onChange={e => setThisOnly(e.target.checked)} />{' '}
          {t('rsm.accounts_this_only')}
        </label>
      </div>
    </div>
  );
};
