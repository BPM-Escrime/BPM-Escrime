/**
 * BPM - Escrime - Bibliothèque de chorégraphies (#2164, docs/adr/0027) : liste, création, import / export
 * .chore et .bpchoreo, suppression. Onglet du Mode Club (`clubId`) ou outil autonome (`null` :
 * toute la bibliothèque et vocabulaire du poste, docs/adr/0123).
 * Licensed under GPL-3.0
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Pencil, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { emptyChoreography, exampleChoreography } from '../../../shared/domain/choreography';
import { base64ToBytes, bytesToBase64 } from '../../../shared/platform/binary';
import type {
  ChoreographyFileFormat,
  ChoreographyRecord,
  ChoreographySummary,
  ChoreographyVocabulary,
} from '../../../shared/types/choreography';
import { decodeTextFile } from '../../../shared/utils/fileParser/detect';
import { exportChoreographyToPDF } from '../../../shared/utils/pdfExport/choreographyPdf';
import { useTranslation } from '../../hooks/useTranslation';
import { useClubApi } from '../../api/clubApi';
import { defaultPlatform } from '../../platform/PlatformContext';
import { Button } from '../common/Button';
import { EmptyState } from '../common/EmptyState';
import { useConfirm } from '../ConfirmDialog';
import { useToast } from '../Toast';
import { ChoreographyEditor } from './ChoreographyEditor';
import { ChoreographyVocabularyCard } from './ChoreographyVocabularyCard';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const FORMATS: readonly ChoreographyFileFormat[] = ['chore', 'bpchoreo', 'xlsx'];

export const ClubChoreographiesPanel: React.FC<{ clubId: string | null }> = ({ clubId }) => {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { confirm } = useConfirm();
  const api = useClubApi();
  const [list, setList] = useState<ChoreographySummary[]>([]);
  const [editing, setEditing] = useState<ChoreographyRecord | null>(null);

  const [vocabulary, setVocabulary] = useState<ChoreographyVocabulary | null>(null);

  const load = useCallback(async () => {
    setList(await api.listChoreographies(clubId ?? undefined));
    setVocabulary(await api.getChoreographyVocabulary(clubId));
  }, [api, clubId]);

  useEffect(() => {
    setEditing(null);
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn();
    } catch (e) {
      showToast(errText(e), 'error');
    }
    await load();
  };

  const open = (id: string) => run(async () => setEditing(await api.getChoreography(id)));

  const create = () =>
    run(async () =>
      setEditing(await api.createChoreography(clubId, emptyChoreography(t('choreo.untitled'))))
    );

  /** Exemple tiré au hasard, pour donner des idées : une nouvelle fiche, rien n'est écrasé */
  const createExample = () =>
    run(async () =>
      setEditing(
        await api.createChoreography(
          clubId,
          exampleChoreography(t('choreo.example_title'), Math.random)
        )
      )
    );

  const importFile = () =>
    run(async () => {
      const file = await defaultPlatform.openBinaryFile({
        title: t('choreo.import'),
        filters: [{ name: t('choreo.files'), extensions: [...FORMATS] }],
      });
      if (!file) return;
      const extension = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase();
      const format = FORMATS.find(f => f === extension) ?? 'chore';
      const title = file.name.replace(/\.[^.]*$/, '').slice(0, 200);
      // Texte (.chore, .bpchoreo) : UTF-16 ou Windows-1252 acceptés, envoyé en UTF-8
      const bytes =
        format === 'xlsx' ? file.bytes : new TextEncoder().encode(decodeTextFile(file.bytes));
      await api.importChoreography(clubId, format, bytesToBase64(bytes), title);
      showToast(t('choreo.imported'), 'success');
    });

  const exportFile = (id: string, format: ChoreographyFileFormat) =>
    run(async () => {
      // Le modèle Excel ne porte qu'une partie du document : prévenir avant d'écrire
      if (
        format === 'xlsx' &&
        !(await confirm({
          message: t('choreo.xlsx_warning'),
          confirmLabel: t('choreo.export'),
        }))
      )
        return;
      const file = await api.exportChoreography(id, format);
      await defaultPlatform.saveFile({
        title: t('choreo.export'),
        suggestedName: file.fileName,
        filters: [{ name: t('choreo.files'), extensions: [format] }],
        content: base64ToBytes(file.content),
      });
    });

  const exportPdf = (id: string) =>
    run(async () => {
      const found = await api.getChoreography(id);
      if (found) await exportChoreographyToPDF(found.document);
    });

  const remove = async (c: ChoreographySummary) => {
    const ok = await confirm({
      message: t('choreo.delete_confirm', { title: c.title }),
      confirmLabel: t('actions.delete'),
    });
    if (ok) await run(() => api.deleteChoreography(c.id));
  };

  if (editing) {
    return (
      <ChoreographyEditor
        key={editing.id}
        record={editing}
        terms={vocabulary?.terms ?? []}
        onClose={() => {
          setEditing(null);
          void load();
        }}
      />
    );
  }

  return (
    <div className="club-members">
      <section className="club-card" aria-labelledby="club-choreo-title">
        <div className="club-row club-row--between">
          <h2 id="club-choreo-title" className="club-card-title">
            {t('choreo.title', { count: list.length })}
          </h2>
          <Button
            icon={<Download size={15} aria-hidden="true" />}
            onClick={() => void importFile()}
          >
            {t('choreo.import')}
          </Button>
          <Button
            icon={<Sparkles size={15} aria-hidden="true" />}
            onClick={() => void createExample()}
          >
            {t('choreo.example')}
          </Button>
          <Button
            variant="primary"
            icon={<Plus size={15} aria-hidden="true" />}
            onClick={() => void create()}
          >
            {t('choreo.add')}
          </Button>
        </div>
        <p className="club-muted">{t('choreo.help')}</p>
        {list.length === 0 ? (
          <EmptyState title={t('choreo.empty')} />
        ) : (
          <ul className="choreo-list">
            {list.map(c => (
              <li key={c.id} className="club-row club-row--between">
                <span>
                  <strong>{c.title || t('choreo.untitled')}</strong>{' '}
                  <span className="club-muted">{t(`choreo.discipline_${c.discipline}`)}</span>
                </span>
                <span className="club-row">
                  <Button
                    icon={<Pencil size={15} aria-hidden="true" />}
                    onClick={() => void open(c.id)}
                  >
                    {t('actions.edit')}
                  </Button>
                  {defaultPlatform.capabilities.printToPdf && (
                    <Button
                      icon={<FileText size={15} aria-hidden="true" />}
                      onClick={() => void exportPdf(c.id)}
                    >
                      PDF
                    </Button>
                  )}
                  {FORMATS.filter(f => f !== 'xlsx' || c.discipline === 'artistic').map(format => (
                    <Button
                      key={format}
                      icon={<Upload size={15} aria-hidden="true" />}
                      onClick={() => void exportFile(c.id, format)}
                    >
                      .{format}
                    </Button>
                  ))}
                  <Button
                    icon={<Trash2 size={15} aria-hidden="true" />}
                    aria-label={t('actions.delete')}
                    onClick={() => void remove(c)}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {vocabulary && (
        <ChoreographyVocabularyCard
          key={`${vocabulary.clubId}:${vocabulary.revision}`}
          vocabulary={vocabulary}
          onChange={setVocabulary}
        />
      )}
    </div>
  );
};
