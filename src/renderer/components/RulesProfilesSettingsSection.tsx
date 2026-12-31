/**
 * BPM - Escrime - Paramètres → Règlements artistiques (#3081, docs/adr/0125 § 6 et § 7) :
 * bibliothèque du poste par le contrat, échange en `.choreg`. Officiels en lecture seule.
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../shared/api/client';
import type { RulesProfileRecord, RulesProfileSummary } from '../../shared/types/rulesProfile';
import { DATA_FILE_FILTERS, openDataFile, saveDataFile } from '../api/filesApi';
import { stationAvailable, useStationApi } from '../api/stationApi';
import { useTranslation } from '../hooks/useTranslation';
import { usePlatform } from '../platform/PlatformContext';
import { useConfirm } from './ConfirmDialog';
import { Button } from './common/Button';
import { useToast } from './Toast';
import { applyDrafts, displayValue, rulesFields, type RulesGroup } from './rulesProfileFields';
import { BOLD, HINT, SMALL_BTN } from './settingsModal.styles';

const GROUPS: RulesGroup[] = [
  'categories',
  'units',
  'components',
  'jury',
  'combination',
  'sanctions',
];
const IDENTITY = ['name', 'season', 'source'] as const;
const ERRORS = [
  'invalid_file',
  'invalid_input',
  'rules_profile_not_found',
  'revision_conflict',
  'station_refused',
];
const SHARED_ERRORS = ['invalid_file', 'revision_conflict', 'station_refused'];
const WRAP: React.CSSProperties = { flexWrap: 'wrap', gap: 8, marginBottom: 8 };
const LIST: React.CSSProperties = { listStyle: 'none', padding: 0, margin: '0 0 8px' };
const ROW: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 8 };
const INPUT: React.CSSProperties = { width: 90 };

export const RulesProfilesSettingsSection: React.FC = () => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const platform = usePlatform();
  const api = useStationApi().rules;
  const [profiles, setProfiles] = useState<RulesProfileSummary[] | null>(null);
  const [record, setRecord] = useState<RulesProfileRecord | null>(null);
  const [identity, setIdentity] = useState<Partial<Record<(typeof IDENTITY)[number], string>>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  const show = useCallback((next: RulesProfileRecord | null) => {
    setRecord(next);
    setIdentity({});
    setDrafts({});
  }, []);

  // Message traduit ; le détail du moteur (champ fautif) reste à la suite
  const fail = useCallback(
    (e: unknown) => {
      const code = e instanceof ApiError && ERRORS.includes(e.code) ? e.code : 'generic';
      const detail = e instanceof ApiError && code !== 'generic' ? ` — ${e.message}` : '';
      // codes `rule` et `conflict` : clés communes `apiError.<code>` (docs/adr/0009)
      const key = SHARED_ERRORS.includes(code) ? `apiError.${code}` : `rulesProfiles.error_${code}`;
      showToast(`${t(key)}${detail}`, 'error');
    },
    [showToast, t]
  );

  const run = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (e) {
      fail(e);
    }
  };

  const refresh = useCallback(
    async (selected: RulesProfileRecord | null) => {
      setProfiles(await api.list());
      show(selected);
    },
    [api, show]
  );

  useEffect(() => {
    if (stationAvailable()) void refresh(null).catch(fail);
  }, [refresh, fail]);

  if (!profiles) return null;

  const select = (id: string) => run(async () => show(await api.get(id)));

  const importFile = () =>
    run(async () => {
      const file = await openDataFile(platform, { filters: DATA_FILE_FILTERS.choreg });
      if (!file) return;
      await refresh(await api.import(file.content));
      showToast(t('rulesProfiles.imported'), 'success');
    });

  const exportFile = (id: string) =>
    run(async () => {
      await saveDataFile(platform, await api.export(id), { filters: DATA_FILE_FILTERS.choreg });
    });

  const duplicate = (r: RulesProfileRecord) =>
    run(async () => {
      const name = t('rulesProfiles.copy_name', { name: r.name }).slice(0, 200);
      await refresh(await api.duplicate(r.id, name));
    });

  const remove = async (r: RulesProfileRecord) => {
    if (!(await confirm(t('rulesProfiles.delete_confirm', { name: r.name })))) return;
    await run(async () => {
      await api.delete(r.id);
      await refresh(null);
    });
  };

  const save = (r: RulesProfileRecord) => {
    const document = applyDrafts(r.document, drafts);
    if (!document || r.revision === null) {
      showToast(t('rulesProfiles.invalid_number'), 'error');
      return;
    }
    void run(async () => {
      await refresh(await api.update({ ...document, ...identity }, r.revision as number));
      showToast(t('rulesProfiles.saved'), 'success');
    });
  };

  const badge = (p: RulesProfileSummary) =>
    p.builtin
      ? t('rulesProfiles.official')
      : t('rulesProfiles.revision', { n: p.revision as number });

  const fields = record ? rulesFields(record.document) : [];
  const readOnly = record?.builtin ?? false;

  return (
    <div className="form-group">
      <label style={BOLD}>{t('rulesProfiles.title')}</label>
      <p style={HINT}>{t('rulesProfiles.hint')}</p>
      {profiles.length === 0 ? (
        <p style={HINT}>{t('rulesProfiles.empty')}</p>
      ) : (
        <ul style={LIST}>
          {profiles.map(p => (
            <li key={p.id}>
              <Button
                type="button"
                style={SMALL_BTN}
                variant={record?.id === p.id ? 'primary' : 'secondary'}
                aria-pressed={record?.id === p.id}
                onClick={() => void select(p.id)}
              >
                {p.name} — {t(`rulesProfiles.mode_${p.mode}`)} · {p.season} · {badge(p)}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="u-row" style={WRAP}>
        <Button type="button" style={SMALL_BTN} onClick={() => void importFile()}>
          {t('rulesProfiles.import')}
        </Button>
      </div>

      {record && (
        <fieldset data-testid="rules-profile-form">
          <legend style={BOLD}>{record.name}</legend>
          {readOnly && <p style={HINT}>{t('rulesProfiles.read_only')}</p>}
          {record.document.unconfirmedRules.length > 0 && (
            <p style={HINT}>{t('rulesProfiles.unconfirmed')}</p>
          )}
          {profiles.some(p => p.id === record.id && !p.scorable) && (
            <p style={HINT}>{t('rulesProfiles.not_scorable')}</p>
          )}
          {!readOnly && <p style={HINT}>{t('rulesProfiles.no_person_name')}</p>}
          {IDENTITY.map(key => (
            <label key={key} style={ROW}>
              <span>{t(`rulesProfiles.${key}`)}</span>
              <input
                type="text"
                maxLength={key === 'name' ? 200 : 500}
                disabled={readOnly}
                value={identity[key] ?? record.document[key]}
                onChange={e => setIdentity(v => ({ ...v, [key]: e.target.value }))}
              />
            </label>
          ))}
          {GROUPS.filter(group => fields.some(f => f.group === group)).map(group => (
            <details key={`${record.id}-${group}`}>
              <summary>{t(`rulesProfiles.group_${group}`)}</summary>
              {fields
                .filter(f => f.group === group)
                .map(f => {
                  const key = f.path.join('.');
                  const label = t(`rulesProfiles.field_${f.name}`);
                  return (
                    <label key={key} style={ROW}>
                      <span>{f.item ? `${f.item} — ${label}` : label}</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        style={INPUT}
                        disabled={readOnly}
                        value={drafts[key] ?? displayValue(f)}
                        onChange={e => setDrafts(d => ({ ...d, [key]: e.target.value }))}
                      />
                    </label>
                  );
                })}
            </details>
          ))}
          {!readOnly && <p style={HINT}>{t('rulesProfiles.structure_hint')}</p>}
          <div className="u-row" style={WRAP}>
            {!readOnly && (
              <Button
                type="button"
                variant="primary"
                style={SMALL_BTN}
                onClick={() => save(record)}
              >
                {t('rulesProfiles.save')}
              </Button>
            )}
            <Button type="button" style={SMALL_BTN} onClick={() => void duplicate(record)}>
              {t('rulesProfiles.duplicate')}
            </Button>
            <Button type="button" style={SMALL_BTN} onClick={() => void exportFile(record.id)}>
              {t('rulesProfiles.export')}
            </Button>
            {!readOnly && (
              <Button type="button" style={SMALL_BTN} onClick={() => void remove(record)}>
                {t('rulesProfiles.delete')}
              </Button>
            )}
          </div>
        </fieldset>
      )}
    </div>
  );
};

export default RulesProfilesSettingsSection;
