/**
 * BPM - Escrime - Classeur .xlsx de chorégraphie au modèle FFE (docs/adr/0027 § 5)
 * Licensed under GPL-3.0
 */
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  choreographyFromFfeSheets,
  ffeSheetsOf,
  readChoreography,
  writeChoreFile,
  type Choreography,
} from '../shared/domain/choreography';
import { ChoreographySchema } from '../shared/api/choreographySchema';
import { readChoreographyXlsx, writeChoreographyXlsx } from './choreographyXlsx';
import { FFE_TEMPLATE_BASE64 } from './choreographyXlsxTemplate';

const template = Buffer.from(FFE_TEMPLATE_BASE64, 'base64');
const imported = async (): Promise<Choreography> =>
  choreographyFromFfeSheets(await readChoreographyXlsx(template), 'Exemples');

/** Document à `count` tireurs, `actions` actions, le premier attaque le deuxième */
function document(count: number, actions: number): Choreography {
  const sheet = {
    fighters: Array.from({ length: count }, (_, i) => `Nom${i + 1}, Prénom${i + 1}`),
    rows: Array.from({ length: actions }, () =>
      Array.from({ length: count }, (_, i) => ({
        offensive: i === 0 ? 'Feinte' : '',
        action: i === 0 ? 'Coup de pointe' : '',
        target: i === 0 ? 'Poitrine' : '',
        defensive: i === 1 ? 'Parade cape' : '',
        position: i === 1 ? '3' : '',
        height: i === 1 ? 'Haute' : '',
        footwork: i === count - 1 ? 'Marche' : 'Retraite',
      }))
    ),
  };
  return choreographyFromFfeSheets([sheet], 'Essai');
}

describe('classeur de chorégraphie', () => {
  it('lit les feuilles d’exemple du modèle FFE', async () => {
    const doc = await imported();
    expect(ChoreographySchema.parse(doc)).toEqual(doc);
    expect(doc.fighters).toHaveLength(3);
    expect(doc.sequences).toHaveLength(3);
    const [solo, duo] = doc.sequences;
    expect(solo.actions[0].moves[0]).toMatchObject({
      rightHand: { technique: 'Parade cape' },
      line: 3,
      footwork: 'Retraite',
    });
    expect(solo.actions[3].moves[0]).toMatchObject({
      attack: 'feint',
      rightHand: { technique: 'Coup de pointe', zone: 'Poitrine' },
    });
    expect(duo.actions[0].moves[1]).toMatchObject({
      attack: 'attack',
      rightHand: { technique: 'Coup de pointe', zone: 'Poitrine', target: 1 },
    });
  });

  it.each([1, 2, 3, 4, 6])('fait l’aller-retour à %i tireur(s)', async count => {
    const doc = document(count, 3);
    const back = choreographyFromFfeSheets(
      await readChoreographyXlsx(await writeChoreographyXlsx(ffeSheetsOf(doc))),
      'Essai'
    );
    expect(back).toEqual(doc);
  });

  it('réexporte les exemples sans perte', async () => {
    const doc = await imported();
    const file = await writeChoreographyXlsx(ffeSheetsOf(doc));
    const back = choreographyFromFfeSheets(await readChoreographyXlsx(file), 'Exemples');
    expect(back.sequences.map(s => s.actions.length)).toEqual(
      doc.sequences.map(s => s.actions.length)
    );
    expect(ffeSheetsOf(back)).toEqual(ffeSheetsOf(doc));
  });

  it('garde Tutorial, listes et menus, et prolonge au-delà de 30 actions et 3 tireurs', async () => {
    const zip = await JSZip.loadAsync(await writeChoreographyXlsx(ffeSheetsOf(document(5, 40))));
    const workbook = await zip.file('xl/workbook.xml')!.async('string');
    expect([...workbook.matchAll(/<sheet name="([^"]+)"/g)].map(m => m[1])).toEqual([
      'Tutorial',
      '5 tireurs - Phrase 01',
      'Tech-MB',
    ]);
    const sheet = await zip.file('xl/worksheets/sheet6.xml')!.async('string');
    expect(sheet).toContain('<row r="42"');
    // 4e et 5e tireurs : AC et AL
    expect(sheet).toMatch(/sqref="[^"]*AC3:AC42[^"]*"/);
    expect(sheet).toContain('r="AL42"');
    expect(sheet).not.toContain('r:id="rId1"');
  });

  it('refuse un classeur sans feuille au modèle', async () => {
    const zip = await JSZip.loadAsync(template);
    zip.remove('xl/workbook.xml');
    await expect(
      readChoreographyXlsx(await zip.generateAsync({ type: 'nodebuffer' }))
    ).rejects.toThrow();
  });

  it('garde offensive et position dans le .chore', async () => {
    const doc = document(2, 1);
    expect(readChoreography(writeChoreFile(doc)).sequences).toEqual(doc.sequences);
  });

  it('écrit une feuille par phrase d’armes, même vide, et aucune pour le salut ou le jeu', () => {
    const doc = document(2, 3);
    const [phrase] = doc.sequences;
    doc.sequences = [
      { ...phrase, type: 'salute' },
      { ...phrase, actions: [] },
      phrase,
      { ...phrase, type: 'stage' },
    ];
    expect(ffeSheetsOf(doc).map(s => s.rows.length)).toEqual([0, 3]);
  });

  it('ignore une position hors de 1 à 9, en .xlsx comme en .chore', () => {
    for (const position of ['0', '10']) {
      const cell = {
        offensive: '',
        action: '',
        target: '',
        defensive: 'Parade cape',
        position,
        height: '',
        footwork: '',
      };
      const doc = choreographyFromFfeSheets([{ fighters: [''], rows: [[cell]] }], 'x');
      expect(doc.sequences[0].actions[0].moves[0]).not.toHaveProperty('line');
      const text = writeChoreFile(document(1, 1)).replace(
        '<Commentaire/>',
        `<Commentaire/><BpmLigne>${position}</BpmLigne>`
      );
      expect(readChoreography(text).sequences[0].actions[0].moves[0].line).toBeUndefined();
    }
  });

  it('gabarit sans métadonnée d’auteur ni réglage d’imprimante', async () => {
    const names = Object.keys((await JSZip.loadAsync(template)).files);
    expect(names.filter(n => /docProps|printerSettings/.test(n))).toEqual([]);
  });
});
