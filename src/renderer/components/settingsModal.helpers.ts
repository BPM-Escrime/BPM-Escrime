/**
 * BPM - Escrime - Constantes, types et helpers de SettingsModal (extrait, #1599)
 * Licensed under GPL-3.0
 */
import {
  Bell,
  Dumbbell,
  FileText,
  MapPin,
  Network,
  Palette,
  PenLine,
  Scale,
  Settings as SettingsIcon,
  ShieldCheck,
  Swords,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import { PREFS } from '../services/preferences';

// Organisation des paramètres : sections (onglets) → réglages.
// `keys` = clés de traduction parcourues par la recherche.
export type SettingsSectionId =
  | 'display'
  | 'scoring'
  | 'documents'
  | 'referee'
  | 'notifications'
  | 'privacy'
  | 'club'
  | 'laser'
  | 'rules'
  | 'venues'
  | 'client_server'
  | 'system';

export type SettingsItemId =
  | 'language'
  | 'pseudo'
  | 'theme'
  | 'text_size'
  | 'vision'
  | 'density'
  | 'date_format'
  | 'animations'
  | 'score_author'
  | 'quick_mouse'
  | 'simplified'
  | 'audit'
  | 'logo'
  | 'pdf'
  | 'ink_saving'
  | 'tts'
  | 'webhook'
  | 'updates'
  | 'proxy'
  | 'mcp'
  | 'backup'
  | 'backup_dir'
  | 'tour'
  | 'formula_preview'
  | 'developer_mode'
  | 'privacy_network'
  | 'privacy_retention'
  | 'privacy_person'
  | 'privacy_bpm'
  | 'venues'
  | 'match_durations'
  | 'rules_profiles'
  | 'salve_animation'
  | 'birthday_cake'
  | 'day_alert'
  | 'laser_counter_attack'
  | 'laser_salve'
  | 'laser_counter_attack_competition'
  | 'laser_salve_competition'
  | 'card_correction'
  | 'station_server'
  | 'station_accounts';

export interface SettingsSectionDef {
  id: SettingsSectionId;
  icon: LucideIcon;
  labelKey: string;
  items: { id: SettingsItemId; keys: string[] }[];
}

export const SETTINGS_SECTIONS: SettingsSectionDef[] = [
  {
    id: 'display',
    icon: Palette,
    labelKey: 'settings.section_display',
    items: [
      { id: 'language', keys: ['settings.language'] },
      { id: 'theme', keys: ['settings.theme'] },
      { id: 'text_size', keys: ['settings.text_size'] },
      { id: 'vision', keys: ['settings.color_vision', 'settings.contrast'] },
      { id: 'density', keys: ['settings.density', 'settings.time_format'] },
      { id: 'date_format', keys: ['settings.date_format'] },
      { id: 'score_author', keys: ['settings.score_author_title', 'settings.score_author_hint'] },
      { id: 'animations', keys: ['settings.animations_title', 'settings.animations_hint'] },
      { id: 'pseudo', keys: ['settings.pseudo_locale', 'settings.pseudo_locale_hint'] },
    ],
  },
  {
    id: 'scoring',
    icon: PenLine,
    labelKey: 'settings.section_scoring',
    items: [
      { id: 'quick_mouse', keys: ['settings.quick_mouse_title', 'settings.quick_mouse_hint'] },
      { id: 'simplified', keys: ['settings.simplified_title', 'settings.simplified_hint'] },
      { id: 'audit', keys: ['settings.audit_title', 'settings.audit_hint'] },
    ],
  },
  {
    id: 'documents',
    icon: FileText,
    labelKey: 'settings.section_documents',
    items: [
      { id: 'logo', keys: ['settings.logo_title', 'settings.logo_hint'] },
      {
        id: 'pdf',
        keys: [
          'settings.pdf_title',
          'settings.pdf_hint',
          'settings.print_pending_title',
          'settings.print_pending_enable',
        ],
      },
      {
        id: 'ink_saving',
        keys: [
          'settings.ink_saving_title',
          'settings.ink_saving_hint',
          'settings.ink_saving_enable',
        ],
      },
    ],
  },
  {
    id: 'referee',
    icon: Volume2,
    labelKey: 'settings.section_referee',
    items: [
      {
        id: 'tts',
        keys: [
          'settings.tts_title',
          'settings.tts_hint',
          'settings.tts_voice',
          'settings.tts_milestones',
        ],
      },
      {
        id: 'card_correction',
        keys: [
          'settings.card_correction_title',
          'settings.card_correction_hint',
          'settings.card_correction_enable',
        ],
      },
    ],
  },
  {
    id: 'notifications',
    icon: Bell,
    labelKey: 'settings.section_notifications',
    items: [{ id: 'webhook', keys: ['settings.webhook_title', 'settings.webhook_hint'] }],
  },
  {
    id: 'privacy',
    icon: ShieldCheck,
    labelKey: 'privacy.section',
    items: [
      { id: 'privacy_person', keys: ['privacy.person_title', 'privacy.person_hint'] },
      { id: 'privacy_network', keys: ['privacy.network_title', 'privacy.network_hint'] },
      { id: 'privacy_retention', keys: ['privacy.retention_title', 'privacy.retention_hint'] },
      { id: 'privacy_bpm', keys: ['privacy.bpm_title', 'privacy.bpm_hint'] },
    ],
  },
  {
    id: 'club',
    icon: Dumbbell,
    labelKey: 'settings.section_club',
    items: [
      {
        id: 'salve_animation',
        keys: [
          'settings.salve_animation_title',
          'settings.salve_animation_hint',
          'settings.salve_animation_disable',
        ],
      },
      {
        id: 'birthday_cake',
        keys: [
          'settings.birthday_cake_title',
          'settings.birthday_cake_hint',
          'settings.birthday_cake_disable',
        ],
      },
    ],
  },
  {
    id: 'laser',
    icon: Swords,
    labelKey: 'settings.section_laser',
    items: [
      {
        id: 'laser_counter_attack',
        keys: [
          'settings.laser_counter_attack_title',
          'settings.laser_counter_attack_hint',
          'settings.laser_counter_attack_enable',
        ],
      },
      {
        id: 'laser_counter_attack_competition',
        keys: [
          'settings.laser_counter_attack_competition_title',
          'settings.laser_counter_attack_competition_hint',
          'settings.laser_counter_attack_competition_enable',
        ],
      },
      {
        id: 'laser_salve',
        keys: [
          'settings.laser_salve_title',
          'settings.laser_salve_hint',
          'settings.laser_salve_enable',
        ],
      },
      {
        id: 'laser_salve_competition',
        keys: [
          'settings.laser_salve_competition_title',
          'settings.laser_salve_competition_hint',
          'settings.laser_salve_competition_enable',
        ],
      },
    ],
  },
  {
    id: 'rules',
    icon: Scale,
    labelKey: 'settings.section_rules',
    items: [{ id: 'rules_profiles', keys: ['rulesProfiles.title', 'rulesProfiles.hint'] }],
  },
  {
    id: 'venues',
    icon: MapPin,
    labelKey: 'settings.section_venues',
    items: [
      { id: 'venues', keys: ['venues.title', 'venues.hint'] },
      {
        id: 'match_durations',
        keys: ['settings.durations_title', 'settings.durations_hint'],
      },
      {
        id: 'day_alert',
        keys: [
          'settings.day_alert_title',
          'settings.day_alert_hint',
          'settings.day_alert_enable',
          'settings.day_alert_minutes',
        ],
      },
    ],
  },
  {
    id: 'client_server',
    icon: Network,
    labelKey: 'settings.section_client_server',
    items: [
      {
        id: 'station_server',
        keys: ['clientServer.server_title', 'clientServer.server_hint'],
      },
      {
        id: 'station_accounts',
        keys: ['clientServer.accounts_title', 'clientServer.accounts_hint'],
      },
    ],
  },
  {
    id: 'system',
    icon: SettingsIcon,
    labelKey: 'settings.section_system',
    items: [
      {
        id: 'updates',
        keys: ['settings.updates_title', 'settings.updates_hint', 'settings.updates_channel'],
      },
      { id: 'proxy', keys: ['settings.proxy_title', 'settings.proxy_hint'] },
      { id: 'mcp', keys: ['settings.mcp_title', 'settings.mcp_hint'] },
      {
        id: 'backup_dir',
        keys: ['settings.backup_dir_title', 'settings.backup_dir_hint'],
      },
      { id: 'backup', keys: ['settings.backup_title', 'settings.backup_hint'] },
      { id: 'tour', keys: ['settings.tour_title', 'settings.tour_hint'] },
      {
        id: 'formula_preview',
        keys: ['settings.formula_preview_title', 'settings.formula_preview_hint'],
      },
      {
        id: 'developer_mode',
        keys: [
          'settings.developer_mode_title',
          'settings.developer_mode_hint',
          'settings.developer_mode_enable',
        ],
      },
    ],
  },
];

/** Paramètres de l'application de bureau : absents du navigateur et de la vue DT (ADR-0030) */
const DESKTOP_ONLY_ITEMS: SettingsItemId[] = ['updates'];

export const isSettingsItemAvailable = (id: SettingsItemId, hasDesktop: boolean): boolean =>
  hasDesktop || !DESKTOP_ONLY_ITEMS.includes(id);

export const SECTION_STORAGE_KEY = 'bellepoule-settings-section';

export function loadActiveSection(): SettingsSectionId {
  try {
    const saved = localStorage.getItem(SECTION_STORAGE_KEY);
    if (saved && SETTINGS_SECTIONS.some(s => s.id === saved)) return saved as SettingsSectionId;
  } catch {
    /* stockage indisponible */
  }
  return 'display';
}

/** Mémorise l'onglet à ouvrir (palette de commandes → paramètre, #1651) */
export function saveActiveSection(id: SettingsSectionId): void {
  try {
    localStorage.setItem(SECTION_STORAGE_KEY, id);
  } catch {
    /* stockage indisponible */
  }
}

// Minuscules sans accents : « theme » trouve « Thème »
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function loadTtsConfig(): TtsConfig {
  try {
    const raw = localStorage.getItem(TTS_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        ...DEFAULT_TTS_CONFIG,
        ...parsed,
        announce: { ...DEFAULT_TTS_CONFIG.announce, ...(parsed.announce ?? {}) },
      };
    }
  } catch {
    /* config corrompue → défaut */
  }
  return { ...DEFAULT_TTS_CONFIG, announce: { ...DEFAULT_TTS_CONFIG.announce } };
}

export const LOGO_MAX_W = 600;

export const LOGO_MAX_H = 200;

export function resizeLogo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        let w = img.width;
        let h = img.height;
        if (w > LOGO_MAX_W || h > LOGO_MAX_H) {
          const ratio = Math.min(LOGO_MAX_W / w, LOGO_MAX_H / h);
          w = Math.round(w * ratio);
          h = Math.round(h * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        canvas.getContext('2d')!.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = reject;
      img.src = e.target!.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export const WEBHOOK_STORAGE_KEY = PREFS.webhookUrl.key;

export const AUDIT_LOG_KEY = PREFS.auditLog.key;

export const TTS_CONFIG_KEY = PREFS.ttsConfig.key;

export const QUICK_MOUSE_KEY = PREFS.quickMouseScoring.key;

export const SIMPLIFIED_INPUT_KEY = PREFS.simplifiedInput.key;

/** Saisie enchaînée : après chaque score, la modale de la case suivante s'ouvre (activée par défaut) */
export const CHAINED_INPUT_KEY = PREFS.chainedInput.key;

/**
 * Saisie des poules : saisie simplifiée OU saisie enchaînée, jamais les deux.
 * Défaut : enchaînée activée, simplifiée annulée. Si la simplifiée est activée (clé stockée),
 * l'enchaînée est désactivée ; sinon l'enchaînée est active.
 */
export function readInputModes(storage: Pick<Storage, 'getItem'>): {
  simplified: boolean;
  chained: boolean;
} {
  const simplified = storage.getItem(SIMPLIFIED_INPUT_KEY) === 'true';
  return { simplified, chained: !simplified };
}

export interface TtsConfig {
  voiceName: string | null;
  rate: number;
  announce: Record<string, boolean>;
}

export const DEFAULT_TTS_CONFIG: TtsConfig = {
  voiceName: null,
  rate: 1.1,
  announce: { '60': true, '30': true, '10': true, '5': true, countdown: true, '0': true },
};

// Paliers annoncés par le minuteur vocal — clé de config + libellé affiché
// Paliers annoncés : clé de config → clé de traduction (settings.*)
export const TTS_THRESHOLDS: { key: string; label: string }[] = [
  { key: '60', label: 'settings.tts_m60' },
  { key: '30', label: 'settings.tts_m30' },
  { key: '10', label: 'settings.tts_m10' },
  { key: '5', label: 'settings.tts_m5' },
  { key: 'countdown', label: 'settings.tts_countdown' },
  { key: '0', label: 'settings.tts_m0' },
];

export interface SettingsModalProps {
  onClose: () => void;
  onSave: (settings: unknown) => void;
}
