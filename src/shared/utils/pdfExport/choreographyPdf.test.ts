// @vitest-environment jsdom
/** PDF d'une chorégraphie (#2164) */
import { describe, expect, it, vi } from 'vitest';
import {
  addAction,
  addFighter,
  addSequence,
  emptyChoreography,
  emptyMove,
  setMove,
} from '../../domain/choreography';
import { exportChoreographyToPDF, generateChoreographyHTML } from './choreographyPdf';

import { setPdfTranslator } from './core';

const output = vi.hoisted(() => ({ savePDF: vi.fn(async () => true) }));
vi.mock('./output', () => output);

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html');

describe('chorégraphie PDF', () => {
  it('suit la langue : libellés repris de ceux de l’écran', () => {
    setPdfTranslator(key => (key === 'choreo.fighters' ? 'Fighters' : key), 'en');
    const page = parse(generateChoreographyHTML(addFighter(emptyChoreography('x'))));
    expect(page.querySelector('h2')!.textContent).toBe('Fighters');
    setPdfTranslator(null);
  });

  it('page de garde puis une page par séquence, textes échappés', () => {
    let doc = addFighter(addFighter(emptyChoreography('<script>x</script>')));
    doc = addSequence(addSequence(doc, 'phrase'), 'salute');
    const move = emptyMove(1);
    const phrase = setMove(addAction(doc.sequences[0]), 0, {
      ...move,
      rightHand: { technique: '<b>Estoc</b>', zone: 'Tête', target: 2 },
    });
    doc = { ...doc, sequences: [phrase, doc.sequences[1]] };

    const page = parse(generateChoreographyHTML(doc));
    expect(page.querySelector('script')).toBeNull();
    expect(page.querySelector('h1')!.textContent).toBe('<script>x</script>');
    expect(page.querySelectorAll('.choreo-page')).toHaveLength(2);
    const cell = page.querySelectorAll('.choreo-page tbody td')[1];
    expect(cell.textContent).toBe('MD <b>Estoc</b> (Tête) → Combattant 2');
  });

  it('nom proposé assaini, sans dossier (ADR-0021)', async () => {
    await exportChoreographyToPDF(emptyChoreography('../Duel: final'));
    const [, name] = output.savePDF.mock.calls[0] as unknown as [string, string];
    expect(name).toMatch(/^[^/\\:]+\.pdf$/);
    expect(name).toContain('Duel');
  });
});
