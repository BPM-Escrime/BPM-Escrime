import { describe, it, expect } from 'vitest';
import {
  readInputModes,
  SIMPLIFIED_INPUT_KEY,
  CHAINED_INPUT_KEY,
  SETTINGS_SECTIONS,
} from './settingsModal.helpers';

const storageOf = (entries: Record<string, string>) => ({
  getItem: (key: string) => (key in entries ? entries[key] : null),
});

describe('readInputModes (saisie simplifiée / enchaînée exclusives)', () => {
  it('défaut : enchaînée active, simplifiée annulée', () => {
    expect(readInputModes(storageOf({}))).toEqual({ simplified: false, chained: true });
  });

  it('simplifiée active → enchaînée désactivée', () => {
    expect(readInputModes(storageOf({ [SIMPLIFIED_INPUT_KEY]: 'true' }))).toEqual({
      simplified: true,
      chained: false,
    });
  });

  it('ne retourne jamais les deux modes actifs, même si les deux clés sont à true', () => {
    const modes = readInputModes(
      storageOf({ [SIMPLIFIED_INPUT_KEY]: 'true', [CHAINED_INPUT_KEY]: 'true' })
    );
    expect(modes.simplified && modes.chained).toBe(false);
  });

  it('exactement un mode actif dans tous les cas', () => {
    for (const s of [undefined, 'true', 'false']) {
      for (const c of [undefined, 'true', 'false']) {
        const entries: Record<string, string> = {};
        if (s !== undefined) entries[SIMPLIFIED_INPUT_KEY] = s;
        if (c !== undefined) entries[CHAINED_INPUT_KEY] = c;
        const modes = readInputModes(storageOf(entries));
        expect(modes.simplified !== modes.chained).toBe(true);
      }
    }
  });
});

describe('réglage formulaPreview (docs/adr/0032)', () => {
  it('rubrique de Paramètres ▸ Système, avec le libellé « Nouvelle interface de formule »', () => {
    const owners = SETTINGS_SECTIONS.filter(s => s.items.some(i => i.id === 'formula_preview'));
    expect(owners.map(s => s.id)).toEqual(['system']);
    const item = owners[0].items.find(i => i.id === 'formula_preview')!;
    expect(item.keys).toContain('settings.formula_preview_title');
  });
});

describe('Mode Client-Serveur (docs/adr/0029)', () => {
  it('section entre « Salles et pistes » et « Système » : mode serveur, puis comptes', () => {
    const ids = SETTINGS_SECTIONS.map(s => s.id);
    expect(ids.slice(ids.indexOf('venues'), ids.indexOf('system') + 1)).toEqual([
      'venues',
      'client_server',
      'system',
    ]);
    const section = SETTINGS_SECTIONS.find(s => s.id === 'client_server')!;
    expect(section.labelKey).toBe('settings.section_client_server');
    expect(section.items.map(i => i.id)).toEqual(['station_server', 'station_accounts']);
  });
});

describe('pastille rouge de l’onglet Salle (docs/adr/0067 §5)', () => {
  it('rubrique de Paramètres ▸ Salles et pistes', () => {
    const owners = SETTINGS_SECTIONS.filter(s => s.items.some(i => i.id === 'day_alert'));
    expect(owners.map(s => s.id)).toEqual(['venues']);
  });
});
