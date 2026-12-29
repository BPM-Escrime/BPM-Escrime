import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fighterColor } from './colors';

describe('couleur d’un combattant', () => {
  const fighters = [{ id: 3 }, { id: 1 }];

  it('au rang de l’identifiant, comme l’éditeur ASL-FFE', () => {
    expect(fighterColor(fighters, 1)!.main).toBe('#2E86C1');
    expect(fighterColor(fighters, 3)!.main).toBe('#1E8449');
  });

  it('aucune pour une cible vide ou inconnue', () => {
    expect(fighterColor(fighters, 0)).toBeUndefined();
  });
});

describe('feuille de style de l’éditeur', () => {
  it('reprend la palette', () => {
    const css = readFileSync('src/renderer/styles/choreography.css', 'utf8');
    const fighters = [1, 2, 3, 4, 5, 6, 7, 8].map(id => ({ id }));
    for (const { id } of fighters) {
      const c = fighterColor(fighters, id)!;
      expect(css.toLowerCase()).toContain(
        `.choreo-color-${c.index} {\n  --fighter: ${c.main};\n  --fighter-soft: ${c.soft};\n  --fighter-text: ${c.text};\n}`.toLowerCase()
      );
    }
  });
});
