/**
 * BPM - Escrime - Assistant de premier démarrage du serveur (docs/adr/0099) : écran de
 * l'application web du poste, servi au seul compte `admin` (les opérations refusent les autres :
 * l'écran ne s'affiche pas). Trois étapes passables : réseau autorisé, rôle par défaut des
 * nouveaux comptes, récapitulatif. « Plus tard » masque l'assistant pour la session seulement.
 * Licensed under GPL-3.0
 */
import React, { useEffect, useState } from 'react';
import { Modal } from './common/Modal';
import { Button } from './common/Button';
import { useTranslation } from '../hooks/useTranslation';
import { useBpmClient } from '../api/BpmClientContext';
import { useStationApi } from '../api/stationApi';
import { FIRST_SETUP_LATER_KEY } from '../../shared/domain/stations/firstSetup';
import { CREATABLE_ROLES } from '../../shared/domain/stations/accounts';
import { toError } from '../../shared/services/logger';

interface FirstSetupState {
  done: boolean;
  allowedSubnet: string | null;
  proposed: string[];
}

/** Libellés des rôles système (mêmes clés que l'écran des comptes) */
const ROLE_LABELS: Record<string, string> = {
  dayDirector: 'clientServer.role_dayDirector',
  competitionDirector: 'clientServer.role_competitionDirector',
  assistant: 'clientServer.role_assistant',
  checkIn: 'clientServer.role_checkIn',
  clubManager: 'clientServer.role_clubManager',
  referee: 'clientServer.role_referee',
  public: 'clientServer.role_public',
};

type Step = 0 | 1 | 2;

export const FirstSetupWizard: React.FC = () => {
  const { t } = useTranslation();
  const client = useBpmClient();
  const stationApi = useStationApi();
  const [state, setState] = useState<FirstSetupState | null>(null);
  // « Plus tard » : masqué pour la session du navigateur (rechargement compris), de retour à la
  // connexion suivante (login.ts efface la marque)
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem(FIRST_SETUP_LATER_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [step, setStep] = useState<Step>(0);
  const [subnet, setSubnet] = useState('');
  const [subnetSkipped, setSubnetSkipped] = useState(false);
  const [roleId, setRoleId] = useState('assistant');
  const [savedRole, setSavedRole] = useState('assistant');
  const [customRoles, setCustomRoles] = useState<{ id: string; name: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    // Refusée à tout rôle autre qu'admin (ou hors --server) : l'assistant n'apparaît pas
    stationApi.firstSetup
      .get()
      .then(s => {
        if (!alive) return;
        setState(s);
        setSubnet(s.allowedSubnet ?? s.proposed[0] ?? '');
      })
      .catch(() => alive && setState(null));
    client
      .query('getDefaultAccountRole', {})
      .then(r => {
        if (!alive) return;
        setRoleId(r.roleId);
        setSavedRole(r.roleId);
      })
      .catch(() => undefined);
    client
      .query('listRoles', {})
      .then(r => alive && setCustomRoles(r.roles.map(x => ({ id: x.id, name: x.name }))))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [client, stationApi]);

  if (!state || state.done || hidden) return null;

  const roleLabel = (id: string): string =>
    id in ROLE_LABELS ? t(ROLE_LABELS[id]) : (customRoles.find(r => r.id === id)?.name ?? id);
  const fail = (err: unknown) =>
    setError(t('firstSetup.failed', { message: toError(err).message }));
  const later = () => {
    try {
      sessionStorage.setItem(FIRST_SETUP_LATER_KEY, '1');
    } catch {
      // Stockage indisponible : masqué pour cet affichage seulement
    }
    setHidden(true);
  };

  const saveRole = async () => {
    // Un seul chemin d'écriture du rôle par défaut : setDefaultAccountRole (ADR-0096 § 2)
    if (roleId === savedRole) return true;
    try {
      await client.call('setDefaultAccountRole', { roleId });
      setSavedRole(roleId);
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  };

  const finish = async () => {
    setBusy(true);
    setError(null);
    try {
      const wanted = !subnetSkipped && subnet.trim() !== '' ? subnet.trim() : undefined;
      setState(await stationApi.firstSetup.complete(wanted));
    } catch (err) {
      // Plage refusée : retour à l'étape du réseau, rien n'est écrit
      fail(err);
      setStep(0);
    } finally {
      setBusy(false);
    }
  };

  const retained = subnetSkipped || subnet.trim() === '' ? null : subnet.trim();
  const address = globalThis.location?.origin ?? '';

  return (
    <Modal
      title={t('firstSetup.title')}
      onClose={later}
      closeOnOverlay={false}
      size="md"
      footer={
        <>
          <Button variant="secondary" onClick={later}>
            {t('firstSetup.later')}
          </Button>
          {step > 0 && (
            <Button variant="secondary" onClick={() => setStep((step - 1) as Step)}>
              {t('firstSetup.back')}
            </Button>
          )}
          {step === 0 && (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setSubnetSkipped(true);
                  setStep(1);
                }}
              >
                {t('firstSetup.skip')}
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setSubnetSkipped(false);
                  setStep(1);
                }}
              >
                {t('firstSetup.next')}
              </Button>
            </>
          )}
          {step === 1 && (
            <>
              <Button variant="secondary" onClick={() => setStep(2)}>
                {t('firstSetup.skip')}
              </Button>
              <Button
                variant="primary"
                onClick={async () => {
                  if (await saveRole()) setStep(2);
                }}
              >
                {t('firstSetup.next')}
              </Button>
            </>
          )}
          {step === 2 && (
            <Button variant="primary" onClick={() => void finish()} disabled={busy}>
              {t('firstSetup.finish')}
            </Button>
          )}
        </>
      }
    >
      <p>{t('firstSetup.step', { n: step + 1 })}</p>
      {error && <p role="alert">{error}</p>}
      {step === 0 && (
        <section aria-label={t('firstSetup.subnet_title')}>
          <h3>{t('firstSetup.subnet_title')}</h3>
          <p>{t('firstSetup.subnet_help')}</p>
          <label>
            {t('firstSetup.subnet_label')}
            <input
              className="form-input"
              value={subnet}
              onChange={e => setSubnet(e.target.value)}
              inputMode="text"
              autoComplete="off"
            />
          </label>
          {state.proposed.length > 0 && (
            <p>{t('firstSetup.subnet_proposed', { list: state.proposed.join(', ') })}</p>
          )}
        </section>
      )}
      {step === 1 && (
        <section aria-label={t('firstSetup.role_title')}>
          <h3>{t('firstSetup.role_title')}</h3>
          <p>{t('firstSetup.role_help')}</p>
          <label>
            {t('firstSetup.role_label')}
            <select className="form-input" value={roleId} onChange={e => setRoleId(e.target.value)}>
              {CREATABLE_ROLES.filter(r => r in ROLE_LABELS).map(r => (
                <option key={r} value={r}>
                  {roleLabel(r)}
                </option>
              ))}
              {customRoles.map(r => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        </section>
      )}
      {step === 2 && (
        <section aria-label={t('firstSetup.recap_title')}>
          <h3>{t('firstSetup.recap_title')}</h3>
          <ul>
            <li>{t('firstSetup.recap_address', { address })}</li>
            <li>
              {t('firstSetup.recap_subnet', {
                subnet: retained ?? t('firstSetup.recap_subnet_fallback'),
              })}
            </li>
            <li>{t('firstSetup.recap_role', { role: roleLabel(savedRole) })}</li>
          </ul>
        </section>
      )}
    </Modal>
  );
};
