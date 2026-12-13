import React, { useState, useRef, useId } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { SM, SUBHEAD, HIDDEN } from './pdfTemplateEditor.styles';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type {
  PdfTemplate,
  PdfElementConfig,
  PdfColorScheme,
} from '../../shared/types/pdfTemplate.types';
import {
  buildDefaultColumns,
  columnWidth,
  completeColumns,
  isPdfColumnDocType,
  PDF_COLUMN_WIDTH_MAX,
  PDF_COLUMN_WIDTH_MIN,
  PDF_REQUIRED_COLUMNS,
  PDF_WIDTHLESS_COLUMNS,
} from '../../shared/types/pdfTemplate.types';
import { Button } from './common/Button';
import { exportFileName } from '../../shared/utils/fileNames';

const LOGO_KEY = 'bellepoule-logo';

const COLOR_PRESETS: { label: string; colors: PdfColorScheme }[] = [
  { label: 'Classique', colors: { navy: '#1a2e4a', gold: '#c9a227', green: '#166534' } },
  { label: 'Sabre Laser', colors: { navy: '#1e0a5c', gold: '#6d28d9', green: '#2563eb' } },
  { label: 'FFE Officielle', colors: { navy: '#990000', gold: '#e30613', green: '#003189' } },
];

interface Props {
  template: PdfTemplate;
  onChange: (t: PdfTemplate) => void;
  onReset: () => void;
}

interface OrderListProps {
  items: PdfElementConfig[];
  label: (id: string) => string;
  onChange: (items: PdfElementConfig[]) => void;
  /** Éléments toujours imprimés : ordre seul */
  locked?: ReadonlySet<string>;
  /** Colonnes : largeur en millimètres, vide = automatique (#2475) */
  withWidth?: boolean;
}

/** Liste ordonnable (glisser-déposer ou flèches) avec case de visibilité. */
const OrderList: React.FC<OrderListProps> = ({ items, label, onChange, locked, withWidth }) => {
  const { t } = useTranslation();
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const sorted = [...items].sort((a, b) => a.order - b.order);

  const swap = (fromId: string, toId: string) => {
    const fromEl = sorted.find(el => el.id === fromId);
    const toEl = sorted.find(el => el.id === toId);
    if (!fromEl || !toEl || fromId === toId) return;
    onChange(
      items.map(el => {
        if (el.id === fromId) return { ...el, order: toEl.order };
        if (el.id === toId) return { ...el, order: fromEl.order };
        return el;
      })
    );
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (draggedId) swap(draggedId, targetId);
    setDraggedId(null);
  };

  const toggleVisible = (id: string) =>
    onChange(items.map(el => (el.id === id ? { ...el, visible: !el.visible } : el)));

  // Largeur saisie : entier de 5 à 120 mm ; vide ou hors bornes = automatique
  const setWidth = (id: string, raw: string) =>
    onChange(
      items.map(el => {
        if (el.id !== id) return el;
        const { width: _old, ...rest } = el;
        const width = columnWidth(Number(raw.trim() === '' ? NaN : raw));
        return width === undefined ? rest : { ...rest, width };
      })
    );

  return (
    <div className="pdf-template-editor-11">
      {sorted.map((el, idx) => {
        const isLocked = locked?.has(el.id) ?? false;
        const shown = el.visible || isLocked;
        return (
          <div
            key={el.id}
            draggable
            onDragStart={() => setDraggedId(el.id)}
            onDragOver={e => e.preventDefault()}
            onDrop={e => handleDrop(e, el.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.6rem 0.75rem',
              background:
                draggedId === el.id
                  ? 'var(--color-primary-light, #eff6ff)'
                  : idx % 2 === 0
                    ? 'var(--color-surface, #fff)'
                    : 'var(--color-bg, #f9fafb)',
              borderBottom:
                idx < sorted.length - 1 ? '1px solid var(--color-border, #e5e7eb)' : 'none',
              opacity: draggedId === el.id ? 0.5 : 1,
              cursor: 'grab',
              transition: 'background 0.1s',
            }}
          >
            <span className="pdf-template-editor-12">⠿</span>
            <input
              type="checkbox"
              checked={shown}
              disabled={isLocked}
              onChange={() => toggleVisible(el.id)}
              aria-label={label(el.id)}
              className="pdf-template-editor-13"
            />
            <span
              style={{
                fontSize: '0.85rem',
                color: shown ? 'var(--color-text, #1e293b)' : 'var(--color-muted, #9ca3af)',
                textDecoration: shown ? 'none' : 'line-through',
                flex: 1,
              }}
            >
              {label(el.id)}
            </span>
            {withWidth && PDF_WIDTHLESS_COLUMNS.has(el.id) && (
              <span className="pdf-template-editor-width-none" aria-hidden="true" />
            )}
            {withWidth && !PDF_WIDTHLESS_COLUMNS.has(el.id) && (
              <input
                type="number"
                inputMode="numeric"
                min={PDF_COLUMN_WIDTH_MIN}
                max={PDF_COLUMN_WIDTH_MAX}
                step={1}
                value={el.width ?? ''}
                placeholder={t('pdfTemplate.widthAuto')}
                aria-label={`${t('pdfTemplate.columnWidth')} : ${label(el.id)}`}
                title={t('pdfTemplate.columnWidth')}
                disabled={!shown}
                onChange={e => setWidth(el.id, e.target.value)}
                className="form-input pdf-template-editor-width"
              />
            )}
            <Button
              size="sm"
              variant="ghost"
              icon={<ArrowUp size={14} aria-hidden="true" />}
              aria-label={`${t('pdfTemplate.moveUp')} : ${label(el.id)}`}
              title={t('pdfTemplate.moveUp')}
              disabled={idx === 0}
              onClick={() => swap(el.id, sorted[idx - 1].id)}
            />
            <Button
              size="sm"
              variant="ghost"
              icon={<ArrowDown size={14} aria-hidden="true" />}
              aria-label={`${t('pdfTemplate.moveDown')} : ${label(el.id)}`}
              title={t('pdfTemplate.moveDown')}
              disabled={idx === sorted.length - 1}
              onClick={() => swap(el.id, sorted[idx + 1].id)}
            />
          </div>
        );
      })}
    </div>
  );
};

const PdfTemplateEditor: React.FC<Props> = ({ template, onChange, onReset }) => {
  const { t } = useTranslation();
  const titleId = useId();
  const [importError, setImportError] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(() => localStorage.getItem(LOGO_KEY));
  const fileInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = ev => {
      const dataUrl = ev.target?.result as string;
      localStorage.setItem(LOGO_KEY, dataUrl);
      setLogo(dataUrl);
      window.dispatchEvent(new CustomEvent('bellepoule-logo-change'));
    };
    reader.readAsDataURL(file);
  };

  const handleLogoRemove = () => {
    localStorage.removeItem(LOGO_KEY);
    setLogo(null);
    window.dispatchEvent(new CustomEvent('bellepoule-logo-change'));
  };

  const touch = (patch: Partial<PdfTemplate>) =>
    onChange({ ...template, ...patch, updatedAt: new Date().toISOString() });

  // Colonnes (#2475) : défaut affiché tant que le modèle n'en a pas choisi
  const columnDocType = isPdfColumnDocType(template.docType) ? template.docType : null;
  const columns = columnDocType
    ? template.columns
      ? completeColumns(columnDocType, template.columns)
      : buildDefaultColumns(columnDocType)
    : [];

  const handleColorChange = (key: keyof typeof template.colors, value: string) => {
    onChange({
      ...template,
      colors: { ...template.colors, [key]: value },
      updatedAt: new Date().toISOString(),
    });
  };

  const handleTitleChange = (value: string) => {
    onChange({ ...template, customTitle: value, updatedAt: new Date().toISOString() });
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(template, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = exportFileName(['pdf-template', template.docType], 'json');
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportClick = () => {
    setImportError(null);
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const raw = await file.text();
      const parsed = JSON.parse(raw) as PdfTemplate;
      if (!parsed.docType || !Array.isArray(parsed.elements)) throw new Error('invalid');
      if (parsed.columns !== undefined && !Array.isArray(parsed.columns))
        throw new Error('invalid');
      onChange(parsed);
    } catch {
      setImportError(t('pdfTemplate.importError'));
    }
  };

  return (
    <div className="u-stack-4">
      {/* Titre personnalisé */}
      <div className="form-group pdf-template-editor-1">
        <label className="pdf-template-editor-2" htmlFor={titleId}>
          {t('pdfTemplate.customTitle')}
        </label>
        <input
          id={titleId}
          className="form-input pdf-template-editor-3"
          type="text"
          value={template.customTitle}
          onChange={e => handleTitleChange(e.target.value)}
          placeholder={t('pdfTemplate.customTitlePlaceholder')}
        />
      </div>

      {/* Logo */}
      <div>
        <div style={SUBHEAD}>{t('pdfEditor.logo')}</div>
        <div className="pdf-template-editor-4">
          {logo ? (
            <img src={logo} alt={t('pdfEditor.logo')} className="pdf-template-editor-5" />
          ) : (
            <div className="pdf-template-editor-6">{t('pdfEditor.no_logo')}</div>
          )}
          <Button style={SM} onClick={() => logoInputRef.current?.click()}>
            {logo ? 'Changer' : 'Importer'}
          </Button>
          {logo && (
            <Button
              style={{ fontSize: '0.8rem', color: 'var(--danger, #ef4444)' }}
              onClick={handleLogoRemove}
            >
              {t('actions.delete')}
            </Button>
          )}
          <input
            ref={logoInputRef}
            type="file"
            accept="image/*"
            style={HIDDEN}
            onChange={handleLogoUpload}
          />
        </div>
      </div>

      {/* Couleurs */}
      <div>
        <div style={SUBHEAD}>{t('pdfEditor.colors')}</div>
        {/* Presets */}
        <div className="pdf-template-editor-7">
          {COLOR_PRESETS.map(preset => (
            <Button
              key={preset.label}

              style={{ ...SM, display: 'flex', alignItems: 'center', gap: '0.35rem' }}
              onClick={() =>
                onChange({
                  ...template,
                  colors: { ...preset.colors },
                  updatedAt: new Date().toISOString(),
                })
              }
            >
              {(['navy', 'gold', 'green'] as const).map(k => (
                <span
                  key={k}
                  style={{
                    display: 'inline-block',
                    width: 10,
                    height: 10,
                    borderRadius: 2,
                    background: preset.colors[k],
                    border: '1px solid rgba(0,0,0,0.2)',
                  }}
                />
              ))}
              {preset.label}
            </Button>
          ))}
        </div>
        <div className="pdf-template-editor-8">
          {(['navy', 'gold', 'green'] as const).map(key => (
            <label key={key} className="pdf-template-editor-9">
              <input
                type="color"
                value={template.colors[key]}
                onChange={e => handleColorChange(key, e.target.value)}
                className="pdf-template-editor-10"
              />
              {t(`pdfTemplate.colors.${key}`)}
            </label>
          ))}
        </div>
      </div>

      {/* Ordre et visibilité des sections */}
      <div>
        <div style={SUBHEAD}>{t('pdfEditor.sections')}</div>
        <OrderList
          items={template.elements}
          label={id => t(`pdfTemplate.elements.${id}`)}
          onChange={elements => touch({ elements })}
        />
      </div>

      {/* Choix et ordre des colonnes (#2475) */}
      {columnDocType && (
        <div>
          <div style={SUBHEAD}>{t('pdfTemplate.columnsTitle')}</div>
          <p className="pdf-template-editor-hint">
            {t(`pdfTemplate.columnsHint.${columnDocType}`)}
          </p>
          <OrderList
            items={columns}
            label={id => t(`pdfTemplate.columns.${id}`)}
            onChange={next => touch({ columns: next })}
            locked={PDF_REQUIRED_COLUMNS}
            withWidth
          />
          <p className="pdf-template-editor-hint">{t('pdfTemplate.columnWidthHint')}</p>
        </div>
      )}

      {/* Actions */}
      <div className="pdf-template-editor-14">
        <Button style={SM} onClick={onReset}>
          {t('pdfTemplate.reset')}
        </Button>
        <Button style={SM} onClick={handleExport}>
          {t('pdfTemplate.exportJson')}
        </Button>
        <Button style={SM} onClick={handleImportClick}>
          {t('pdfTemplate.importJson')}
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          style={HIDDEN}
          onChange={handleFileChange}
        />
      </div>

      {importError && <p className="pdf-template-editor-15">{importError}</p>}
    </div>
  );
};

export default React.memo(PdfTemplateEditor);
