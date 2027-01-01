/**
 * BPM - Escrime - Onglet Participants d'une épreuve artistique (docs/adr/0127 § 3) : tireurs par
 * les opérations existantes, puis prestations avec leurs participants. Aucune règle ici.
 * Licensed under GPL-3.0
 */
import React, { Suspense, useState } from 'react';
import { Download, ListOrdered, Pencil, Plus, Upload, Users } from 'lucide-react';
import { fencerFromDTO, registerInput } from '../../api/fencerMapping';
import { fencerNames, type ArtisticFencerDTO } from '../../hooks/useArtisticFencers';
import type {
  ArtisticProfileDTO,
  ArtisticStateDTO,
  useArtisticState,
} from '../../hooks/useArtisticState';
import { openImportFile, type ImportData } from '../../hooks/useCompetitionImport';
import { useTranslation } from '../../hooks/useTranslation';
import { usePlatform } from '../../platform/PlatformContext';
import type { Fencer } from '../../../shared/types';
import { canChangeStatus } from '../../../shared/domain/artistic/artisticState';
import {
  fencerCountIssue,
  individualPerformances,
  PERFORMANCE_EXITS,
} from '../../../shared/domain/artistic/participants';
import { Button } from '../common/Button';
import { Icon } from '../common/Icon';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';
import { formsText, type useChoreImport } from './choreImport';

const ImportModal = React.lazy(() => import('../ImportModal'));

type Performance = ArtisticStateDTO['performances'][number];
type Category = 'duel' | 'battle' | 'ensemble';

/** Catégories d'un profil publié ; un règlement générique donne les siennes */
const CATEGORIES: NonNullable<ArtisticProfileDTO['categories']> = [
  { id: 'duel' },
  { id: 'battle' },
  { id: 'ensemble' },
];

const FIELDS = ['lastName', 'firstName', 'club', 'license'] as const;
type Identity = Record<(typeof FIELDS)[number], string>;
const EMPTY: Identity = { lastName: '', firstName: '', club: '', license: '' };
const FIELD_LABEL: Record<keyof Identity, string> = {
  lastName: 'fencer.last_name',
  firstName: 'fencer.first_name',
  club: 'fencer.club',
  license: 'fencer.license',
};

const ArtisticParticipants: React.FC<{
  competitionId: string;
  profile: ArtisticProfileDTO;
  performances: readonly Performance[];
  fencers: readonly ArtisticFencerDTO[];
  reloadFencers: () => Promise<void>;
  run: ReturnType<typeof useArtisticState>['run'];
  chore: ReturnType<typeof useChoreImport>;
}> = ({ competitionId, profile, performances, fencers, reloadFencers, run, chore }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const platform = usePlatform();
  const [draft, setDraft] = useState<Identity>(EMPTY);
  const [editing, setEditing] = useState<{ id: string } & Identity>();
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'' | Category>('');
  const [importData, setImportData] = useState<ImportData | null>(null);

  const kata = profile.kata !== undefined;
  const withCategory = !kata && profile.discipline === 'laser_choreography';
  const categories = profile.categories ?? CATEGORIES;
  const categoryPart = withCategory && category ? { category } : {};
  // Ordre de la liste des tireurs, pas celui des coches
  const chosen = fencers.filter(f => checked.has(f.id)).map(f => f.id);
  const draftIssue = fencerCountIssue(
    chosen.length,
    withCategory ? category : null,
    profile.categories
  );

  const register = async (input: Partial<Fencer>[]) => {
    const out = await run('registerFencers', {
      competitionId,
      fencers: input.map(registerInput),
    });
    if (!out) return false;
    if (out.duplicates?.length) {
      showToast(t('artistic.fencers_duplicates', { n: out.duplicates.length }), 'warning');
    }
    await reloadFencers();
    return true;
  };

  const saveEdit = async () => {
    if (!editing?.lastName.trim() || !editing.firstName.trim()) return;
    const out = await run('updateFencerDetails', {
      competitionId,
      fencerId: editing.id,
      details: {
        lastName: editing.lastName.trim(),
        firstName: editing.firstName.trim(),
        club: editing.club.trim() || null,
        license: editing.license.trim() || null,
      },
    });
    if (!out) return;
    setEditing(undefined);
    await reloadFencers();
  };

  const registerEach = async () => {
    const entries = individualPerformances(
      chosen,
      kata ? 'Kata' : t('artistic.solo_label'),
      performances.map(p => p.order)
    );
    for (const entry of entries) {
      const out = await run('registerArtisticPerformance', {
        competitionId,
        ...entry,
        ...categoryPart,
      });
      if (!out) return;
    }
    setChecked(new Set());
  };

  const registerNamed = async () => {
    if (!title.trim()) return;
    const out = await run('registerArtisticPerformance', {
      competitionId,
      title: title.trim(),
      fencerIds: chosen,
      ...categoryPart,
    });
    if (!out) return;
    setTitle('');
    setChecked(new Set());
  };

  const exit = async (p: Performance, reason: string, status: string) => {
    const message = t('artistic.exit_confirm', {
      title: p.title,
      reason: t(`artistic.exit_${reason}`),
    });
    if (!(await confirm(message))) return;
    await run('changeArtisticPerformanceStatus', {
      competitionId,
      performanceId: p.performanceId,
      status: status as never,
    });
  };

  const openImport = async (type: 'xml' | 'fff') => {
    const data = await openImportFile(platform, type);
    if (data) setImportData(data);
  };

  const toggle = (id: string) =>
    setChecked(previous => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const inputs = (values: Identity, set: (v: Identity) => void, label: string) =>
    FIELDS.map(field => (
      <div key={field} className="artistic-field">
        <span className="artistic-field-label" aria-hidden="true">
          {t(FIELD_LABEL[field])}
        </span>
        <input
          aria-label={`${label} ${t(FIELD_LABEL[field])}`}
          value={values[field]}
          onChange={e => set({ ...values, [field]: e.target.value })}
        />
      </div>
    ));

  return (
    <>
      <section className="artistic-card" aria-labelledby="artistic-fencers">
        <div className="artistic-card-head">
          <h3 id="artistic-fencers">
            <Icon icon={Users} size={20} />
            {t('artistic.fencers')}
          </h3>
          <div className="artistic-toolbar">
            {(['xml', 'fff'] as const).map(type => (
              <Button
                key={type}
                icon={<Icon icon={Download} />}
                onClick={() => void openImport(type)}
              >
                {t(`artistic.import_${type}`)}
              </Button>
            ))}
          </div>
        </div>
        <form
          className="artistic-toolbar"
          onSubmit={e => {
            e.preventDefault();
            if (!draft.lastName.trim() || !draft.firstName.trim()) return;
            void register([draft]).then(ok => ok && setDraft(EMPTY));
          }}
        >
          {inputs(draft, setDraft, t('fencer.add'))}
          <Button type="submit" icon={<Icon icon={Plus} />}>
            {t('fencer.add')}
          </Button>
        </form>
        {fencers.length === 0 ? (
          <p className="artistic-empty">{t('artistic.no_fencers')}</p>
        ) : (
          <div className="artistic-table-wrap">
            <table className="table artistic-table">
              <thead>
                <tr>
                  <th scope="col" />
                  {FIELDS.map(f => (
                    <th key={f} scope="col">
                      {t(FIELD_LABEL[f])}
                    </th>
                  ))}
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {fencers.map(f => (
                  <tr key={f.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`${f.lastName} ${f.firstName}`}
                        checked={checked.has(f.id)}
                        onChange={() => toggle(f.id)}
                      />
                    </td>
                    {editing?.id === f.id ? (
                      <td colSpan={FIELDS.length + 1}>
                        <form
                          className="artistic-toolbar"
                          onSubmit={e => {
                            e.preventDefault();
                            void saveEdit();
                          }}
                        >
                          {inputs(
                            editing,
                            v => setEditing({ ...v, id: f.id }),
                            t('artistic.edit_fencer')
                          )}
                          <Button type="submit" variant="primary">
                            {t('artistic.confirm')}
                          </Button>
                          <Button onClick={() => setEditing(undefined)}>
                            {t('artistic.cancel')}
                          </Button>
                        </form>
                      </td>
                    ) : (
                      <>
                        {FIELDS.map(field => (
                          <td key={field}>{f[field]}</td>
                        ))}
                        <td className="artistic-actions">
                          <Button
                            size="sm"
                            icon={<Icon icon={Pencil} />}
                            aria-label={`${t('artistic.edit_fencer')} ${f.lastName} ${f.firstName}`}
                            onClick={() =>
                              setEditing({
                                id: f.id,
                                lastName: f.lastName,
                                firstName: f.firstName,
                                club: f.club ?? '',
                                license: f.license ?? '',
                              })
                            }
                          >
                            {t('artistic.edit_fencer')}
                          </Button>
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="artistic-card" aria-labelledby="artistic-perfs">
        <div className="artistic-card-head">
          <h3 id="artistic-perfs">
            <Icon icon={ListOrdered} size={20} />
            {t('artistic.performances')}
          </h3>
          <Button
            icon={<Icon icon={Upload} />}
            disabled={chore.busy}
            onClick={() => void chore.importFiles()}
          >
            {t('artistic.import_chore')}
          </Button>
        </div>
        {chore.report.length > 0 && (
          <ul className="artistic-hint" role="status">
            {chore.report.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}
        <p className="artistic-hint">{t('artistic.fencers_checked', { n: chosen.length })}</p>
        {draftIssue && (
          <p className="artistic-alert" role="status">
            {t(`artistic.fighters_${draftIssue}`)}
          </p>
        )}
        <form
          className="artistic-toolbar"
          onSubmit={e => {
            e.preventDefault();
            void registerNamed();
          }}
        >
          {withCategory && (
            <div className="artistic-field">
              <span className="artistic-field-label" aria-hidden="true">
                {t('artistic.category')}
              </span>
              <select
                aria-label={t('artistic.category')}
                value={category}
                onChange={e => setCategory(e.target.value as '' | Category)}
              >
                <option value="">{t('artistic.category_none')}</option>
                {categories.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.label ?? t(`artistic.category_${c.id}`)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <Button
            disabledReason={chosen.length === 0 && t('artistic.check_fencers')}
            onClick={() => void registerEach()}
          >
            {t('artistic.add_each')}
          </Button>
          {!kata && (
            <>
              <div className="artistic-field artistic-field--grow">
                <span className="artistic-field-label" aria-hidden="true">
                  {t('artistic.performance_title')}
                </span>
                <input
                  aria-label={t('artistic.performance_title')}
                  placeholder={t('artistic.performance_title_placeholder')}
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                />
              </div>
              {/* Un seul tireur : prestation individuelle, jamais titrée d'un nom */}
              <Button
                type="submit"
                variant="primary"
                icon={<Icon icon={Plus} />}
                disabledReason={chosen.length === 1 && t('artistic.solo_use_each')}
              >
                {t('artistic.add_performance')}
              </Button>
            </>
          )}
        </form>
        {performances.length === 0 ? (
          <p className="artistic-empty">{t('artistic.no_performances')}</p>
        ) : (
          <div className="artistic-table-wrap">
            <table className="table artistic-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{t('artistic.performance_title')}</th>
                  <th scope="col">{t('artistic.fencers')}</th>
                  <th scope="col">{t('artistic.status')}</th>
                  <th scope="col" />
                </tr>
              </thead>
              <tbody>
                {performances.map(p => {
                  const issue = fencerCountIssue(
                    p.fencerIds.length,
                    p.category,
                    profile.categories
                  );
                  return (
                    <tr key={p.performanceId}>
                      <td className="artistic-num">{p.order}</td>
                      <td>
                        {p.title}
                        {p.declared?.cells && (
                          <small className="artistic-muted">
                            {' '}
                            {t('artistic.declared_forms', { forms: formsText(p.declared.cells) })}
                          </small>
                        )}
                      </td>
                      <td>
                        {fencerNames(p.fencerIds, fencers)}
                        {issue && (
                          <span className="badge badge-warning">
                            {t(`artistic.fighters_${issue}`)}
                          </span>
                        )}
                      </td>
                      <td>{t(`artistic.status_${p.status}`)}</td>
                      <td className="artistic-actions">
                        {PERFORMANCE_EXITS.filter(x => canChangeStatus(p.status, x.status)).map(
                          x => (
                            <Button
                              key={x.reason}
                              size="sm"
                              aria-label={`${t(`artistic.exit_${x.reason}`)} ${p.title}`}
                              onClick={() => void exit(p, x.reason, x.status)}
                            >
                              {t(`artistic.exit_${x.reason}`)}
                            </Button>
                          )
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {importData && (
        <Suspense fallback={null}>
          <ImportModal
            format={importData.format}
            filepath={importData.filepath}
            content={importData.content}
            fencers={fencers.map(fencerFromDTO)}
            onImport={async imported => {
              // Lots de la commande, comme l'import d'une épreuve sportive
              for (let i = 0; i < imported.length; i += 2000) {
                if (!(await register(imported.slice(i, i + 2000)))) return;
              }
            }}
            onClose={() => setImportData(null)}
          />
        </Suspense>
      )}
    </>
  );
};

export default ArtisticParticipants;
