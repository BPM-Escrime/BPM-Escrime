/**
 * Cliquet remoteUnnamedButton (#2471, RGAA 11.9) : `<button>` des pages distantes sans nom
 * accessible, détecté par scripts/check-quality-ratchet.js.
 */
import { describe, it, expect } from 'vitest';

/* eslint-disable @typescript-eslint/no-require-imports */
const { remoteUnnamedButtons } = require('../../scripts/check-quality-ratchet.js') as {
  remoteUnnamedButtons: (text: string) => number[];
};

describe('remoteUnnamedButtons (#2471)', () => {
  it('icône seule sans nom : comptée, à sa ligne', () => {
    const html = '<div>\n<button class="x"><span data-icon="close"></span></button>\n</div>';
    expect(remoteUnnamedButtons(html)).toEqual([2]);
  });

  it('icône de gabarit sans nom : comptée', () => {
    expect(remoteUnnamedButtons("`<button>${bpIcon('trash')}</button>`")).toEqual([1]);
  });

  it('nommé par attribut, data-i18n, texte ou expression : ignoré', () => {
    const named = [
      '<button aria-label="Fermer"><span data-icon="close"></span></button>',
      '<button title="Actualiser">↻</button>',
      '<button><span data-icon="undo"></span> <span data-i18n="x.y">Annuler</span></button>',
      '<button>+1</button>',
      '<button>${esc(label)}</button>',
    ];
    for (const html of named) expect(remoteUnnamedButtons(html)).toEqual([]);
  });

  it('symbole seul (×) sans nom : compté', () => {
    expect(remoteUnnamedButtons('<button class="close">&times;</button>')).toEqual([1]);
    expect(remoteUnnamedButtons('<button class="close">×</button>')).toEqual([1]);
  });
});
