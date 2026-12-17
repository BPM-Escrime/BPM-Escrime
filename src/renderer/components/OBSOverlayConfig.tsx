/**
 * BPM - Escrime - Configurateur OBS Overlay (inline Electron)
 * Licensed under GPL-3.0
 */

import { Tooltip } from './Tooltip';
import React, { useState, useMemo, useCallback, useId } from 'react';
import { useTranslation } from '../hooks/useTranslation';
import { ArrowUpRight, ClipboardList } from 'lucide-react';
import { Icon } from './common/Icon';

interface OBSOverlayConfigProps {
  serverUrl: string;
  arenaCount: number;
  /** Origine HTTP du port d'affichage public (ADR-0065), absente s'il est désactivé */
  publicDisplayUrl?: string | null;
}

/** Secondes d'affichage du résultat par défaut de l'overlay (`holdresult`) */
const DEFAULT_HOLD_RESULT = 5;

type OverlayTheme = 'transparent' | 'dark' | 'neon' | 'light';

const THEMES: { value: OverlayTheme; label: string }[] = [
  { value: 'transparent', label: 'obsOverlay.th_transparent' },
  { value: 'dark', label: 'obsOverlay.th_dark' },
  { value: 'neon', label: 'obsOverlay.th_neon' },
  { value: 'light', label: 'obsOverlay.th_light' },
];

const HIDE_OPTIONS: { key: string; label: string }[] = [
  { key: 'timer', label: 'obsOverlay.h_timer' },
  { key: 'cards', label: 'obsOverlay.h_cards' },
  { key: 'club', label: 'obsOverlay.h_club' },
  { key: 'phase', label: 'obsOverlay.h_phase' },
];

export const OBSOverlayConfig: React.FC<OBSOverlayConfigProps> = ({
  serverUrl,
  arenaCount,
  publicDisplayUrl,
}) => {
  const { t } = useTranslation();
  const fieldId = useId();
  const [arena, setArena] = useState(1);
  const [theme, setTheme] = useState<OverlayTheme>('transparent');
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [width, setWidth] = useState(1280);
  const [height, setHeight] = useState(160);
  const [scoresInner, setScoresInner] = useState(false);
  const [swap, setSwap] = useState(false);
  const [logo, setLogo] = useState('');
  const [holdResult, setHoldResult] = useState(DEFAULT_HOLD_RESULT);
  const [copied, setCopied] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const toggleHide = useCallback((key: string) => {
    setHidden(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  // OBS refuse le certificat auto-signé : l'URL HTTP du port d'affichage prime quand il est actif (#2642)
  const baseUrl = publicDisplayUrl || serverUrl;
  const needsHttpHint = !publicDisplayUrl && serverUrl.startsWith('https:');

  const overlayUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (theme !== 'transparent') params.set('theme', theme);
    if (hidden.size > 0) params.set('hide', [...hidden].join(','));
    params.set('w', String(width));
    params.set('h', String(height));
    if (scoresInner) params.set('scores', 'inner');
    if (swap) params.set('swap', '1');
    if (logo.trim()) params.set('logo', logo.trim());
    if (holdResult !== DEFAULT_HOLD_RESULT) params.set('holdresult', String(holdResult));
    const qs = params.toString();
    return `${baseUrl}/arene${arena}/overlay${qs ? '?' + qs : ''}`;
  }, [baseUrl, arena, theme, hidden, width, height, scoresInner, swap, logo, holdResult]);

  // L'identifiant d'arène de l'API est `arena{N}` (et non `arene{N}`, 404 arena_not_found, #2847)
  // Hors du port d'affichage HTTP, qui ne sert pas cet endpoint (publicDisplay.ts, ADR-0065)
  const jsonUrl = `${serverUrl}/api/arenas/arena${arena}/obs-json`;

  const copyUrl = useCallback(() => {
    navigator.clipboard.writeText(overlayUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }, [overlayUrl]);

  const copyJson = useCallback(() => {
    navigator.clipboard.writeText(jsonUrl).then(() => {
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1500);
    });
  }, [jsonUrl]);

  const S = STYLES;

  return (
    <div style={S.root}>
      {/* Arène */}
      <div style={S.row}>
        <label style={S.labelText} htmlFor={`${fieldId}-strip`}>
          {t('obsOverlay.strip')}
        </label>
        <select
          id={`${fieldId}-strip`}
          style={S.select}
          value={arena}
          onChange={e => setArena(Number(e.target.value))}
        >
          {Array.from({ length: Math.max(arenaCount, 1) }, (_, i) => (
            <option key={i + 1} value={i + 1}>
              {t('obsOverlay.strip_n', { n: i + 1 })}
            </option>
          ))}
        </select>
      </div>

      {/* Thème */}
      <div style={S.row}>
        <label style={S.labelText} htmlFor={`${fieldId}-theme`}>
          {t('obsOverlay.theme')}
        </label>
        <select
          id={`${fieldId}-theme`}
          style={S.select}
          value={theme}
          onChange={e => setTheme(e.target.value as OverlayTheme)}
        >
          {THEMES.map(th => (
            <option key={th.value} value={th.value}>
              {t(th.label)}
            </option>
          ))}
        </select>
      </div>

      {/* Dimensions */}
      <div style={S.row}>
        <label style={S.labelText}>{t('obsOverlay.dims')}</label>
        <div style={S.dimRow}>
          <input
            type="number"
            aria-label={t('a11y.width_px')}
            style={S.dimInput}
            value={width}
            min={200}
            max={3840}
            onChange={e => setWidth(Number(e.target.value))}
          />
          <span style={S.dimSep}>×</span>
          <input
            type="number"
            aria-label={t('a11y.height_px')}
            style={S.dimInput}
            value={height}
            min={60}
            max={2160}
            onChange={e => setHeight(Number(e.target.value))}
          />
          <button
            style={S.presetBtn}
            onClick={() => {
              setWidth(1280);
              setHeight(160);
            }}
            title={t('obsOverlay.banner', { size: '1280×160' })}
          >
            1280×160
          </button>
          <button
            style={S.presetBtn}
            onClick={() => {
              setWidth(1920);
              setHeight(80);
            }}
            title={t('obsOverlay.banner', { size: '1920×80' })}
          >
            1920×80
          </button>
          <button
            style={S.presetBtn}
            onClick={() => {
              setWidth(400);
              setHeight(200);
            }}
            title={t('obsOverlay.corner', { size: '400×200' })}
          >
            400×200
          </button>
        </div>
      </div>

      {/* Masquer éléments */}
      <div style={S.hideSection}>
        <span style={S.labelText}>{t('obsOverlay.hide')}</span>
        <div style={S.checkboxRow}>
          {HIDE_OPTIONS.map(opt => (
            <label key={opt.key} style={S.checkLabel}>
              <input
                type="checkbox"
                checked={hidden.has(opt.key)}
                onChange={() => toggleHide(opt.key)}
              />
              {t(opt.label)}
            </label>
          ))}
        </div>
      </div>

      {/* Position des scores, inversion, logo, délai du résultat */}
      <div style={S.row}>
        <label style={S.labelText} htmlFor={`${fieldId}-scores`}>
          {t('obsOverlay.scores')}
        </label>
        <select
          id={`${fieldId}-scores`}
          style={S.select}
          value={scoresInner ? 'inner' : 'outer'}
          onChange={e => setScoresInner(e.target.value === 'inner')}
        >
          <option value="outer">{t('obsOverlay.scores_outer')}</option>
          <option value="inner">{t('obsOverlay.scores_inner')}</option>
        </select>
      </div>
      <div style={S.hideSection}>
        <label style={S.checkLabel}>
          <input type="checkbox" checked={swap} onChange={e => setSwap(e.target.checked)} />
          {t('obsOverlay.swap')}
        </label>
      </div>
      <div style={S.row}>
        <label style={S.labelText} htmlFor={`${fieldId}-logo`}>
          {t('obsOverlay.logo')}
        </label>
        <input
          id={`${fieldId}-logo`}
          type="url"
          style={S.select}
          value={logo}
          placeholder="http://192.168.1.x/logo.png"
          onChange={e => setLogo(e.target.value)}
        />
      </div>
      <div style={S.row}>
        <label style={S.labelText} htmlFor={`${fieldId}-hold`}>
          {t('obsOverlay.holdresult')}
        </label>
        <input
          id={`${fieldId}-hold`}
          type="number"
          style={S.dimInput}
          value={holdResult}
          min={0}
          max={60}
          onChange={e => {
            const n = Math.round(Number(e.target.value));
            setHoldResult(Number.isFinite(n) ? Math.min(60, Math.max(0, n)) : DEFAULT_HOLD_RESULT);
          }}
        />
      </div>

      {/* URL générée */}
      <div style={S.urlBox}>
        <div style={S.urlLabel}>{t('obsOverlay.url')}</div>
        <div style={S.urlRow}>
          <code style={S.urlCode}>{overlayUrl}</code>
          <button style={S.copyBtn} onClick={copyUrl}>
            {copied ? '✓' : <Icon icon={ClipboardList} />}
          </button>
          <Tooltip content={t('obsOverlay.open')}>
            <button
              style={S.openBtn}
              onClick={() => window.open(overlayUrl, '_blank')}
              aria-label={t('obsOverlay.open')}
            >
              <Icon icon={ArrowUpRight} />
            </button>
          </Tooltip>
        </div>
      </div>

      {/* JSON API */}
      <div style={S.urlBox}>
        <div style={S.urlLabel}>{t('obsOverlay.json')}</div>
        <div style={S.urlRow}>
          <code style={S.urlCode}>{jsonUrl}</code>
          <button style={S.copyBtn} onClick={copyJson}>
            {copiedJson ? '✓' : <Icon icon={ClipboardList} />}
          </button>
        </div>
      </div>

      <div style={S.hint}>{t('obsOverlay.hint', { w: width, h: height })}</div>
      {needsHttpHint && <div style={S.hint}>{t('obsOverlay.https_hint')}</div>}
      {publicDisplayUrl && <div style={S.hint}>{t('obsOverlay.http_note')}</div>}
    </div>
  );
};

// ─── Styles ────────────────────────────────────────────────────────────────────

const STYLES: Record<string, React.CSSProperties> = {
  root: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
    padding: '0.75rem',
    background: '#1e293b',
    borderRadius: '0.5rem',
    border: '1px solid #334155',
    marginTop: '0.5rem',
  },
  row: { display: 'flex', alignItems: 'center', gap: '0.75rem' },
  labelText: { fontSize: '0.8rem', color: '#94a3b8', minWidth: '110px', flexShrink: 0 },
  select: {
    flex: 1,
    padding: '0.3rem 0.5rem',
    borderRadius: '0.3rem',
    border: '1px solid #475569',
    background: '#0f172a',
    color: '#e2e8f0',
    fontSize: '0.85rem',
  },
  dimRow: { display: 'flex', alignItems: 'center', gap: '0.4rem', flex: 1, flexWrap: 'wrap' },
  dimInput: {
    width: '72px',
    padding: '0.3rem 0.4rem',
    borderRadius: '0.3rem',
    border: '1px solid #475569',
    background: '#0f172a',
    color: '#e2e8f0',
    fontSize: '0.85rem',
    textAlign: 'center',
  },
  dimSep: { color: '#64748b', fontSize: '0.9rem' },
  presetBtn: {
    padding: '0.2rem 0.5rem',
    fontSize: '0.75rem',
    borderRadius: '0.3rem',
    border: '1px solid #475569',
    background: 'transparent',
    color: '#94a3b8',
    cursor: 'pointer',
  },
  hideSection: { display: 'flex', gap: '0.75rem', alignItems: 'flex-start' },
  checkboxRow: { display: 'flex', gap: '0.75rem', flexWrap: 'wrap' },
  checkLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.35rem',
    fontSize: '0.82rem',
    color: '#e2e8f0',
    cursor: 'pointer',
  },
  urlBox: {
    background: '#0f172a',
    borderRadius: '0.375rem',
    border: '1px solid #334155',
    padding: '0.5rem 0.75rem',
  },
  urlLabel: {
    fontSize: '0.75rem',
    color: '#64748b',
    marginBottom: '0.3rem',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  urlRow: { display: 'flex', alignItems: 'center', gap: '0.4rem' },
  urlCode: {
    flex: 1,
    fontSize: '0.78rem',
    color: '#4ade80',
    wordBreak: 'break-all',
    fontFamily: 'ui-monospace, monospace',
  },
  copyBtn: {
    padding: '0.2rem 0.4rem',
    fontSize: '0.8rem',
    background: 'transparent',
    border: '1px solid #475569',
    borderRadius: '0.25rem',
    cursor: 'pointer',
    color: '#e2e8f0',
    flexShrink: 0,
  },
  openBtn: {
    padding: '0.2rem 0.4rem',
    fontSize: '0.8rem',
    background: 'transparent',
    border: '1px solid #475569',
    borderRadius: '0.25rem',
    cursor: 'pointer',
    color: '#94a3b8',
    flexShrink: 0,
  },
  hint: { fontSize: '0.75rem', color: '#475569', fontStyle: 'italic' },
};
