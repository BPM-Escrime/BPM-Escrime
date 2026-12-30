// @vitest-environment jsdom
/** PDF d'une chorégraphie (#2164) */
import { describe, expect, it, vi } from 'vitest';
import {
  addAction,
  addFighter,
  addSequence,
  WEAPON_KINDS,
  type WeaponKind,
  emptyChoreography,
  emptyMove,
  setMove,
} from '../../domain/choreography';
import { sceneAt } from '../../domain/choreography/scene';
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
    const rows = [...page.querySelectorAll('.choreo-sheet tbody tr')].map(r => r.textContent);
    expect(rows).toEqual([
      'Combattant 1 (1)',
      'Main droite<b>Estoc</b>',
      'Zone MDTête',
      'Cible MDCombattant 2',
      'Combattant 2 (2)',
    ]);
    // La case de la cible porte la couleur du combattant visé
    const aimed = page.querySelectorAll('.choreo-sheet tbody td')[2];
    expect(aimed.getAttribute('style')).toContain('#D5F5E3');
  });

  it('nom proposé assaini, sans dossier (ADR-0021)', async () => {
    await exportChoreographyToPDF(emptyChoreography('../Duel: final'));
    const [, name] = output.savePDF.mock.calls[0] as unknown as [string, string];
    expect(name).toMatch(/^[^/\\:]+\.pdf$/);
    expect(name).toContain('Duel');
  });
});

describe('escrime artistique : modèle FFE (docs/adr/0027 § 6)', () => {
  const build = () => {
    let doc = addFighter(addFighter(emptyChoreography('<b>Duel</b>', 'artistic')));
    doc = addSequence(doc, 'phrase');
    let phrase = addAction(addAction(doc.sequences[0]));
    phrase = setMove(phrase, 0, {
      ...emptyMove(1),
      rightHand: { technique: 'Coup de pointe', zone: 'Poitrine', target: 0 },
      footwork: 'Marche',
    });
    phrase = setMove(phrase, 0, {
      ...emptyMove(2),
      rightHand: { technique: 'Parade directe 3', zone: 'Flanc', target: 0 },
      role: 'reaction',
      footwork: 'Retraite',
    });
    phrase = setMove(phrase, 1, {
      ...emptyMove(2),
      rightHand: { technique: 'Tranché', zone: '<i>Tête</i>', target: 0 },
    });
    return parse(generateChoreographyHTML({ ...doc, sequences: [phrase] }));
  };

  it('colonnes Offensive, Cible, Défensive, Action de jambe, sens et vignette', () => {
    const page = build();
    const rows = [...page.querySelectorAll('.ffe-sheet tbody tr')].map(r =>
      [...r.querySelectorAll('td')].map(c => c.textContent!.trim())
    );
    expect(rows[0].slice(2)).toEqual([
      'Coup de pointe',
      'Poitrine',
      '',
      'Marche',
      '→',
      '',
      'Flanc',
      'Parade directe 3',
      'Retraite',
    ]);
    expect(rows[1].slice(6)).toEqual(['←', 'Tranché', '<i>Tête</i>', '', '']);
    expect(page.querySelectorAll('.ffe-thumb svg')).toHaveLength(2);
    expect(page.querySelector('.ffe-sheet i')).toBeNull();
  });

  it.each(['artistic', 'laserChoreography'] as const)(
    'mouvement imposé marqué, référence échappée (%s)',
    discipline => {
      let doc = addFighter(addFighter(emptyChoreography('t', discipline)));
      doc = addSequence(doc, 'phrase');
      const phrase = setMove(addAction(doc.sequences[0]), 0, {
        ...emptyMove(1),
        imposed: { form: '<b>3</b>', brick: '', pass: 'P1' },
      });
      const page = parse(generateChoreographyHTML({ ...doc, sequences: [phrase] }));
      const marks = page.querySelectorAll('div.choreo-imposed');
      expect(marks).toHaveLength(1);
      expect(marks[0].textContent).toContain('<b>3</b> · P1');
    }
  );

  it('vignette : têtes vues de dessus, aux points de la scène au milieu de l’action', () => {
    let doc = addFighter(addFighter(emptyChoreography('t', 'artistic')));
    doc = addSequence(doc, 'phrase');
    const phrase = setMove(addAction(doc.sequences[0]), 0, {
      ...emptyMove(1),
      footwork: 'Passe avant',
    });
    doc = { ...doc, sequences: [phrase] };
    const svg = parse(generateChoreographyHTML(doc)).querySelector('.ffe-thumb svg')!;
    const heads = [...svg.querySelectorAll('circle')].map(c => [
      Number(c.getAttribute('cx')),
      Number(c.getAttribute('cy')),
    ]);
    const expected = sceneAt(doc, 500).map(p => [p.skeleton.head.x, -p.skeleton.head.y || 0]);
    expect(heads).toEqual(expected);
    expect(heads[0][0]).toBeCloseTo(-120);
  });

  it('à trois : la cible est nommée, le commentaire reste, pas de flèche', () => {
    let doc = addFighter(addFighter(addFighter(emptyChoreography('t', 'artistic'))));
    doc = addSequence(doc, 'phrase');
    const phrase = setMove(addAction(doc.sequences[0]), 0, {
      ...emptyMove(1),
      rightHand: { technique: 'Tranché', zone: 'Tête', target: 3 },
      comment: 'au ralenti',
    });
    const page = parse(generateChoreographyHTML({ ...doc, sequences: [phrase] }));
    const row = page.querySelector('.ffe-sheet tbody tr')!.textContent!;
    expect(row).toContain('Tête → Combattant 3');
    expect(row).toContain('au ralenti');
    expect(page.querySelector('.ffe-arrow')).toBeNull();
  });

  it('sabre laser : une vignette de dessus par action', () => {
    let doc = addFighter(addFighter(emptyChoreography('t', 'laserChoreography')));
    doc = addSequence(doc, 'phrase');
    doc = { ...doc, sequences: [addAction(addAction(doc.sequences[0]))] };
    const page = parse(generateChoreographyHTML(doc));
    const rows = page.querySelectorAll('.choreo-sheet .choreo-thumb svg');
    expect(rows.length).toBe(doc.sequences[0].actions.length);
    expect(rows[0].querySelectorAll('circle')).toHaveLength(2);
  });

  it('fiche technique en page de garde, champs absents vides', () => {
    const boxes = [...build().querySelectorAll('.ffe-fiche td')].map(c => c.textContent);
    expect(boxes).toHaveLength(12);
    expect(boxes).toContain('Ligue');
    expect(boxes.some(b => b === 'Format de performanceDuel')).toBe(true);
    expect(boxes.some(b => b === 'Titre<b>Duel</b>')).toBe(true);
  });
});

describe('réplique dans le PDF (docs/adr/0123)', () => {
  it.each(['artistic', 'laserChoreography'] as const)(
    'sous les gestes, échappée : %s',
    discipline => {
      let doc = addSequence(addFighter(emptyChoreography('t', discipline)), 'stage');
      const scene = setMove(addAction(doc.sequences[0]), 0, {
        ...emptyMove(1),
        footwork: 'Marche',
        speech: '<b>Halte</b>',
      });
      doc = { ...doc, sequences: [scene] };
      const page = parse(generateChoreographyHTML(doc));
      expect(page.querySelector('.choreo-speech')!.textContent).toBe('« <b>Halte</b> »');
      expect(page.querySelector('.choreo-speech b')).toBeNull();
      // Sous les gestes : même cellule (artistique) ou ligne suivante du bloc (sabre laser)
      const table = page.querySelector('.choreo-speech')!.closest('table')!.textContent!;
      expect(table.indexOf('Marche')).toBeGreaterThan(-1);
      expect(table.indexOf('Marche')).toBeLessThan(table.indexOf('«'));
    }
  );
});

describe('tableau sabre laser au format ASL-FFE', () => {
  it('8 actions par tableau, réplique dans le bloc de son combattant', () => {
    let doc = addSequence(addFighter(addFighter(emptyChoreography('t'))), 'phrase');
    let phrase = doc.sequences[0];
    for (let i = 0; i < 10; i++) phrase = addAction(phrase);
    phrase = setMove(phrase, 9, { ...emptyMove(2), speech: 'Halte' });
    const page = parse(generateChoreographyHTML({ ...doc, sequences: [phrase] }));
    const tables = [...page.querySelectorAll('.choreo-sheet')];
    expect(tables.map(t => t.querySelectorAll('.choreo-thumb').length)).toEqual([8, 2]);
    const blocks = [...tables[1].querySelectorAll('tbody')];
    expect(blocks.map(b => !!b.querySelector('.choreo-speech'))).toEqual([false, true]);
  });
});

describe('figurants et décor sur les vignettes (docs/adr/0123)', () => {
  it.each(['artistic', 'laserChoreography'] as const)('%s', discipline => {
    let doc = addSequence(addFighter(emptyChoreography('t', discipline)), 'phrase');
    doc = {
      ...doc,
      sequences: [addAction(doc.sequences[0])],
      assistants: [
        {
          firstName: 'Ana',
          lastName: '',
          license: '',
          role: '',
          position: { xCm: 100, yCm: 0, facingDeg: 0 },
        },
      ],
      decor: [{ label: '<b>Trône</b>', xCm: 0, yCm: 200, widthCm: 100, depthCm: 50 }],
    };
    const page = parse(generateChoreographyHTML(doc));
    expect(page.querySelectorAll('svg rect.decor')).toHaveLength(1);
    expect(page.querySelectorAll('svg circle.extra')).toHaveLength(1);
    expect(page.querySelector('.ffe-fiche b b')).toBeNull();
    // Fiche technique (artistique) : la case « Décors » reprend les libellés (ADR-0027 § 6)
    const boxes = [...page.querySelectorAll('.ffe-fiche td')].map(c => c.textContent);
    expect(boxes.includes('Décors, ambiance lumineuse<b>Trône</b>')).toBe(
      discipline === 'artistic'
    );
  });
});

describe('apparence sur les vignettes (docs/adr/0123)', () => {
  it('tenue, masque, lames, fond et sol choisis', () => {
    const doc = addSequence(addFighter(addFighter(emptyChoreography('t'))), 'phrase');
    const styled = {
      ...doc,
      fighters: doc.fighters.map(f => ({
        ...f,
        look: { suit: '#123456', bladeRight: '#aa0000' },
      })),
      sequences: [addAction(doc.sequences[0])],
      stage: {
        widthCm: 800,
        depthCm: 600,
        audience: 'front' as const,
        backdrop: '#101010',
        floor: '#202020',
      },
    };
    const svg = parse(generateChoreographyHTML(styled)).querySelector('.choreo-thumb svg')!;
    expect(svg.getAttribute('style')).toBe('background:#101010');
    expect(svg.querySelector('rect')!.getAttribute('fill')).toBe('#202020');
    expect(svg.querySelector('line')!.getAttribute('stroke')).toBe('#aa0000');
    // Sans masque choisi, la tête prend la tenue
    expect(svg.querySelector('circle')!.getAttribute('fill')).toBe('#123456');
    const masked = {
      ...styled,
      fighters: styled.fighters.map(f => ({ ...f, look: { mask: '#654321' } })),
    };
    expect(generateChoreographyHTML(masked)).toContain('fill="#654321"');
  });

  it('lame gauche, et un dessin propre à chaque arme', () => {
    const base = addSequence(addFighter(emptyChoreography('t')), 'phrase');
    const thumb = (left: WeaponKind) => {
      const armed = {
        ...base,
        fighters: base.fighters.map(f => ({
          ...f,
          look: { bladeLeft: '#00bb00' },
          weapons: { right: 'none' as const, left },
        })),
        sequences: [addAction(base.sequences[0])],
      };
      return parse(generateChoreographyHTML(armed)).querySelector('.choreo-thumb svg')!;
    };
    const drawings = WEAPON_KINDS.map(kind => thumb(kind).innerHTML);
    expect(new Set(drawings).size).toBe(WEAPON_KINDS.length);
    expect(thumb('saber').querySelector('line')!.getAttribute('stroke')).toBe('#00bb00');
  });
});
