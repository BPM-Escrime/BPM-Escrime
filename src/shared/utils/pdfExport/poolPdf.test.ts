import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  generatePoolHTML,
  exportMultiplePoolsToPDF,
  printMultiplePoolsHTML,
  allPoolsFileName,
  matrixCellMm,
} from './poolPdf';
import { buildDefaultTemplate } from '../../types/pdfTemplate.types';
import { applyInkSaving, INK_SAVING_CSS } from '../inkSaving';
import { poolSheetFingerprint } from '../../domain/printing/printFingerprint';
import { MatchStatus, type Pool, type Fencer, type Match } from '../../types';

const fencer = (id: string, lastName: string) =>
  ({ id, lastName, firstName: 'X' }) as unknown as Fencer;

function makePool(): Pool {
  const a = fencer('a', 'Alpha');
  const b = fencer('b', 'Bravo');
  const match = {
    id: 'm1',
    fencerA: a,
    fencerB: b,
    status: MatchStatus.NOT_STARTED,
  } as unknown as Match;
  return { id: 'p1', number: 1, fencers: [a, b], matches: [match] } as unknown as Pool;
}

function finishedPool(): Pool {
  const pool = makePool();
  pool.matches[0] = {
    ...pool.matches[0],
    status: MatchStatus.FINISHED,
    scoreA: { value: 5, isVictory: true },
    scoreB: { value: 2, isVictory: false },
  } as Match;
  return pool;
}

describe('generatePoolHTML – options export (#932)', () => {
  it('feuille vierge sans choix du modèle : tireur, matrice et signature seulement (#2726)', () => {
    for (const html of [
      generatePoolHTML(makePool(), {}),
      generatePoolHTML(makePool(), { visibleColumns: ['victories', 'rank'] }),
    ]) {
      expect(html).not.toContain('>V</th>');
      expect(html).not.toContain('>Rg</th>');
      expect(html).toContain('>Tireur</th>');
      expect(html).toContain('>Signature</th>');
    }
  });

  it('statistiques choisies dans le modèle laissées en blanc sur une feuille vierge (#2726)', () => {
    const t = {
      ...buildDefaultTemplate('pool'),
      columns: [
        { id: 'victories', visible: true, order: 0 },
        { id: 'rank', visible: true, order: 10 },
      ],
    };
    const html = generatePoolHTML(makePool(), {}, t);
    expect(html).toContain('>V</th>');
    expect(html).toContain('>Rg</th>');
    expect(html).toContain('<td class="stat-cell"></td>');
    expect(html).toContain('<td class="rank-cell"></td>');
  });

  it('dès un match fini : statistiques de l’écran, toutes à défaut', () => {
    const pool = finishedPool();
    const html = generatePoolHTML(pool, { visibleColumns: ['victories', 'rank'] });
    expect(html).toContain('<td class="stat-cell">1</td>');
    expect(html).toContain('<td class="rank-cell">1</td>');
    expect(html).not.toContain('>V/M</th>');
    const all = generatePoolHTML(pool, {});
    for (const h of ['V', 'V/M', 'TD', 'TR', 'Ind', 'Rg']) expect(all).toContain(`>${h}</th>`);
    // Club, nation, région : sur choix seulement (#2726)
    for (const h of ['Club', 'Nation', 'Région']) expect(all).not.toContain(`>${h}</th>`);
  });

  it('masque V, V/M, TD, TR, Ind et Rg avec hideStatColumns', () => {
    const html = generatePoolHTML(finishedPool(), { hideStatColumns: true });
    for (const h of ['V', 'V/M', 'TD', 'TR', 'Ind', 'Rg']) {
      expect(html).not.toContain(`>${h}</th>`);
    }
    expect(html).toContain('Signature');
  });

  it('conserve les colonnes non statistiques (club) avec hideStatColumns', () => {
    const html = generatePoolHTML(makePool(), {
      hideStatColumns: true,
      visibleColumns: ['club', 'rank'],
    });
    expect(html).toContain('>Club</th>');
    expect(html).not.toContain('>Rg</th>');
  });

  it('applique le format paysage', () => {
    expect(generatePoolHTML(makePool(), { landscape: true })).toContain('size: A4 landscape');
    expect(generatePoolHTML(makePool(), {})).not.toContain('size: A4 landscape');
  });
});

const stripLine = (html: string) =>
  html.match(/<div class="pool-info-big pool-info-strip">(.*?)<\/div>/)?.[1];

const infoValue = (html: string, label: string) => {
  const m = html.match(
    new RegExp(
      `<span class="pool-info-label">${label}</span><span class="pool-info-value">(.*?)</span></div>`
    )
  );
  return m?.[1];
};

describe("generatePoolHTML – piste dans l'en-tête (#1653, #2726)", () => {
  it('affiche le numéro de piste sans saisie distante (pas de QR)', () => {
    const html = generatePoolHTML(makePool(), { stripNumber: 3 });
    expect(stripLine(html)).toBe('Piste 3');
    expect(html).not.toContain('alt="QR"');
  });

  it('piste de la poule à défaut de celle des QR ; sinon ligne à remplir', () => {
    const pool = { ...makePool(), strip: 5 } as Pool;
    expect(stripLine(generatePoolHTML(pool, {}))).toBe('Piste 5');
    expect(stripLine(generatePoolHTML(makePool(), {}))).toBe(
      'Piste <span class="pool-info-blank pool-info-blank-strip"></span>'
    );
  });

  it("place le QR tout à gauche de l'en-tête (#2943)", () => {
    const html = generatePoolHTML(makePool(), {
      stripQrDataUrl: 'data:image/png;base64,QR',
      logoBase64: 'data:image/png;base64,LOGO',
    });
    const header = html.slice(html.indexOf('<div class="doc-header pool-sheet-header">'));
    const qr = header.indexOf('class="pool-info-qr"');
    expect(qr).toBeGreaterThan(-1);
    expect(qr).toBeLessThan(header.indexOf('doc-header-logo'));
    expect(qr).toBeLessThan(header.indexOf('pool-sheet-title'));
  });

  it('affiche le QR avec le numéro quand la saisie distante est active', () => {
    const html = generatePoolHTML(makePool(), {
      stripNumber: 7,
      stripQrDataUrl: 'data:image/png;base64,QR',
    });
    expect(html).toContain('<img class="pool-info-qr" src="data:image/png;base64,QR" alt="QR" />');
    expect(stripLine(html)).toBe('Piste 7');
  });
});

describe('generatePoolHTML – en-tête de la feuille arbitre (#2726)', () => {
  it('ni « Grille de poule », ni « Grille des scores », ni décompte des matchs joués', () => {
    const html = generatePoolHTML(makePool(), { competitionName: 'Fleuret' });
    expect(html).not.toContain('Grille de poule');
    expect(html).not.toContain('Grille des scores');
    expect(html).not.toMatch(/matchs joués/);
    expect(html).not.toContain('<strong>Matchs</strong>');
  });

  it('« Poule 1 » en toutes lettres en haut à droite (P = piste, ambigu), même taille que la piste', () => {
    const html = generatePoolHTML(makePool(), { stripNumber: 2 });
    expect(html).toContain('<div class="pool-info-big">Poule 1</div>');
    expect(html).toContain('<div class="pool-info-big pool-info-strip">Piste 2</div>');
  });

  it('épreuve au centre, tour et poule dessous ; pas de bandeau en double', () => {
    const html = generatePoolHTML(makePool(), { competitionName: 'Fleuret <M15>', round: 2 });
    expect(html).toContain('<h1>Fleuret &lt;M15&gt;</h1>');
    expect(html).toContain('<div class="subtitle">Tour 2 — Poule 1</div>');
    expect(html).not.toContain('competition-name-section">');
  });

  it('sans épreuve : poule en titre', () => {
    const html = generatePoolHTML(makePool(), {});
    expect(html).toContain('<h1>Poule 1</h1>');
    expect(html).not.toContain('<div class="subtitle">');
  });

  it('bandeau de l’épreuve si le modèle masque l’en-tête', () => {
    const t = buildDefaultTemplate('pool');
    t.elements = t.elements.map(e => (e.id === 'header' ? { ...e, visible: false } : e));
    const html = generatePoolHTML(makePool(), { competitionName: 'Fleuret' }, t);
    expect(html).toContain('<div class="competition-name-section">Fleuret</div>');
  });

  it('date et heure à remplir, arbitres un par ligne', () => {
    const pool = {
      ...makePool(),
      startTime: new Date(2026, 11, 12, 9, 30),
      referees: [
        { id: 'r1', lastName: 'Durand', firstName: 'Ana' },
        { id: 'r2', lastName: 'Leroy', firstName: 'Max' },
      ],
    } as unknown as Pool;
    const html = generatePoolHTML(pool, {});
    // Date et heure en blanc sans version publiée, même si la poule en porte une (docs/adr/0079 §9)
    expect(infoValue(html, 'Date / Heure')).toBe('<span class="pool-info-blank"></span>');
    expect(html).not.toContain('09:30');
    expect(html).toContain('<span class="pool-info-label">Arbitres</span>');
    expect(html).toContain('<span class="pool-info-ref">DURAND Ana</span>');
    expect(html).toContain('<span class="pool-info-ref">LEROY Max</span>');
  });

  // Heure annoncée par le plan publié (docs/adr/0079 §9, docs/adr/0064) : instant bâti en heure
  // locale, le test ne dépend pas du fuseau
  it('date et heure annoncées : jj/mm/aaaa HH:MM locales, à la minute, sans « ≈ »', () => {
    const announcedStart = new Date(2026, 11, 15, 9, 5, 40).toISOString();
    const html = generatePoolHTML(makePool(), { announcedStart });
    expect(infoValue(html, 'Date / Heure')).toBe('15/12/2026 09:05');
    expect(html).not.toContain('≈');
  });

  it('sans version publiée (null ou absent) : case blanche, comme avant', () => {
    for (const options of [{ announcedStart: null }, {}]) {
      expect(infoValue(generatePoolHTML(makePool(), options), 'Date / Heure')).toBe(
        '<span class="pool-info-blank"></span>'
      );
    }
  });

  it('impression groupée : début annoncé de chaque poule par son identifiant', async () => {
    const { buildCombinedPoolsHTML } = await import('./poolPdf');
    const second = { ...makePool(), id: 'p2', number: 2 } as Pool;
    const html = await buildCombinedPoolsHTML(
      [makePool(), second],
      'Tour 1',
      undefined,
      undefined,
      'Open',
      undefined,
      1,
      { p1: new Date(2026, 11, 15, 9, 0).toISOString() }
    );
    expect(html).toContain('15/12/2026 09:00');
    // La seconde poule n'a pas de bloc annoncé : case blanche
    expect(html.match(/15\/12\/2026 09:00/g)).toHaveLength(1);
    expect(html).toContain('<span class="pool-info-blank"></span>');
  });

  it('sans date ni arbitre : lignes à remplir', () => {
    const html = generatePoolHTML(makePool(), {});
    expect(infoValue(html, 'Date / Heure')).toBe('<span class="pool-info-blank"></span>');
    expect(infoValue(html, 'Arbitre')).toBe(
      '<span class="pool-info-blank pool-info-blank-tall"></span>'
    );
  });
});

describe('generatePoolHTML – matchs à jouer (#2726)', () => {
  const bouts = (html: string) => html.match(/<div class="bout">/g)?.length ?? 0;
  const marks = (html: string) => html.match(/<span class="touch-mark">/g)?.length ?? 0;

  it('M1 en gros, un tireur par ligne avec son numéro dans la poule', () => {
    const html = generatePoolHTML(makePool(), {});
    expect(bouts(html)).toBe(1);
    expect(html).toContain('<div class="bout-num">M1</div>');
    expect(html).toContain(
      '<span class="bout-fencer-num">1</span><span class="bout-fencer-name">ALPHA X</span>'
    );
    expect(html).toContain(
      '<span class="bout-fencer-num">2</span><span class="bout-fencer-name">BRAVO X</span>'
    );
  });

  it('ordre et numéros M… des matchs selon leur numéro, comme l’empreinte (ADR-0064)', () => {
    const c = fencer('c', 'Charlie');
    const pool = makePool();
    const [a, b] = pool.fencers;
    pool.fencers = [a, b, c];
    // Liste dans le désordre : M2 (B–C) avant M1 (A–B)
    pool.matches = [
      { id: 'm2', number: 2, fencerA: b, fencerB: c, status: MatchStatus.NOT_STARTED },
      { id: 'm1', number: 1, fencerA: a, fencerB: b, status: MatchStatus.NOT_STARTED },
    ] as unknown as Match[];
    const html = generatePoolHTML(pool, {});
    const m1 = html.indexOf('<div class="bout-num">M1</div>');
    const m2 = html.indexOf('<div class="bout-num">M2</div>');
    expect(m1).toBeGreaterThan(-1);
    expect(m2).toBeGreaterThan(m1);
    // M1 = match n° 1 (ALPHA – BRAVO)
    expect(html.slice(m1, m2)).toContain('ALPHA X');
    expect(html.slice(m2)).toContain('CHARLIE X');
    const sheet = { ...pool, matches: [...pool.matches].reverse() } as Pool;
    expect(poolSheetFingerprint(sheet)).toBe(poolSheetFingerprint(pool));
    expect(generatePoolHTML(sheet, {})).toBe(html);
  });

  it('touches à cocher de 1 au score maximum de la poule', () => {
    expect(marks(generatePoolHTML(makePool(), { maxScore: 5 }))).toBe(10);
    expect(marks(generatePoolHTML(makePool(), { maxScore: 3 }))).toBe(6);
    const pool = makePool();
    pool.matches[0] = { ...pool.matches[0], maxScore: 4 } as Match;
    expect(marks(generatePoolHTML(pool, {}))).toBe(8);
    // Score des matchs prioritaire sur l'option : feuille seule = impression groupée (docs/adr/0064)
    expect(marks(generatePoolHTML(pool, { maxScore: 5 }))).toBe(8);
    expect(generatePoolHTML(makePool(), { maxScore: 3 })).toContain(
      '<span class="touch-mark">3</span>'
    );
  });

  it('poule de 7 et plus : feuille resserrée pour tenir sur une page', () => {
    const big = (n: number) => {
      const fencers = Array.from({ length: n }, (_, i) => fencer(`f${i}`, `N${i}`));
      const matches = [] as Match[];
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++)
          matches.push({
            id: `m${i}-${j}`,
            fencerA: fencers[i],
            fencerB: fencers[j],
            status: MatchStatus.NOT_STARTED,
          } as unknown as Match);
      return { id: 'p', number: 1, fencers, matches } as unknown as Pool;
    };
    expect(generatePoolHTML(big(6), {})).toContain('<div class="pool-sheet">');
    // Poule de 8 (28 matchs) et plus : 3 colonnes en portrait
    expect(generatePoolHTML(big(8), {})).toContain('bout-grid bout-grid-dense bout-grid-compact');
    const html = generatePoolHTML(big(7), {});
    expect(html).toContain('<div class="bout-grid bout-grid-dense">');
    expect(html).toContain('<div class="pool-sheet pool-sheet-dense">');
    expect(html).toContain('bout-grid bout-grid-dense');
    expect(html).toContain('score-grid score-grid-dense');
  });

  it('matrice à cases carrées, côté selon la taille de la poule', () => {
    expect(matrixCellMm(5)).toBe(13);
    expect(matrixCellMm(8)).toBe(12);
    expect(matrixCellMm(9)).toBe(8.5);
    expect(matrixCellMm(12)).toBe(8);
    const html = generatePoolHTML(makePool(), {});
    expect(html).toContain('style="--mx: 13mm"');
    expect(html).toContain('<td class="mx diagonal ink-gray"></td>');
    expect(html).toContain('<td class="mx cell-pending"></td>');
    expect(html).toContain('<th class="num-header mx">1</th>');
  });

  it('2 colonnes en portrait, 3 en paysage', () => {
    expect(generatePoolHTML(makePool(), {})).toContain('<div class="bout-grid">');
    expect(generatePoolHTML(makePool(), { landscape: true })).toContain(
      '<div class="bout-grid bout-grid-landscape">'
    );
  });
});

describe("generatePoolHTML – économie d'encre (#2726)", () => {
  it('diagonale grise et repères OCR noirs gardés ; numéro du tireur sans fond', () => {
    const html = applyInkSaving(
      generatePoolHTML(makePool(), { qrDataUrl: 'data:image/png;base64,AAAA' })
    );
    expect(html).toContain('<td class="mx diagonal ink-gray"></td>');
    expect(html).toContain('class="ocr-corner ocr-tl ink-black"');
    // Sélecteur de poids identifiant : l'emporte sur `.score-grid .num-cell { … !important }`
    expect(INK_SAVING_CSS).toContain('*:not(#ink-saving)');
  });
});

describe('generatePoolHTML – repères OCR (#1712)', () => {
  it('pas de cadre OCR bas-droit sans QR (export complet)', () => {
    expect(generatePoolHTML(makePool(), {})).not.toContain('class="ocr-corner');
  });

  it('cadre OCR et QR présents sur une feuille avec QR', () => {
    const html = generatePoolHTML(makePool(), { qrDataUrl: 'data:image/png;base64,AAAA' });
    expect(html).toContain('class="ocr-corner ocr-br"');
    expect(html).toContain('data:image/png;base64,AAAA');
  });
});

describe('exportMultiplePoolsToPDF – un seul PDF (#1413)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('nom explicite « Poules_Tour-N_<épreuve>.pdf », caractères interdits retirés (#2601)', () => {
    expect(allPoolsFileName('Open de Paris')).toBe('Poules_Open-de-Paris.pdf');
    expect(allPoolsFileName('A/B:C', 2)).toBe('Poules_Tour-2_A-B-C.pdf');
    expect(allPoolsFileName(undefined, 1, [{ number: 3 }])).toBe('Poule-3_Tour-1_Épreuve.pdf');
    // Une partie des poules du tour : numéros dans le nom (#2603)
    expect(allPoolsFileName('Open', 1, [{ number: 4 }, { number: 1 }, { number: 2 }], 6)).toBe(
      'Poules-1-2-4_Tour-1_Open.pdf'
    );
    expect(allPoolsFileName('Open', 1, [{ number: 1 }, { number: 2 }], 2)).toBe(
      'Poules_Tour-1_Open.pdf'
    );
  });

  it('toutes les poules dans un seul fichier, une seule boîte de dialogue', async () => {
    const saveFile = vi.fn().mockResolvedValue({ filePath: '/tmp/x.pdf' });
    const printHtmlToPDF = vi.fn().mockResolvedValue({ success: true });
    vi.stubGlobal('window', { electronAPI: { dialog: { saveFile }, file: { printHtmlToPDF } } });
    const p1 = makePool();
    const p2 = { ...makePool(), id: 'p2', number: 2 } as Pool;
    await exportMultiplePoolsToPDF([p1, p2], 'T', undefined, undefined, 'Open');
    expect(saveFile).toHaveBeenCalledTimes(1);
    expect(saveFile.mock.calls[0][0].defaultPath).toBe('Poules_Open.pdf');
    expect(printHtmlToPDF).toHaveBeenCalledTimes(1);
    const html = printHtmlToPDF.mock.calls[0][0] as string;
    expect(html).toContain('pools-export-break');
    expect(html.match(/<!DOCTYPE html>/g)).toHaveLength(1);
  });
});

describe('printMultiplePoolsHTML – une seule fenêtre (#1413)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("toutes les feuilles dans un seul appel d'impression", async () => {
    const printHtml = vi.fn().mockResolvedValue({ success: true });
    vi.stubGlobal('window', { electronAPI: { file: { printHtml } } });
    const p1 = makePool();
    const p2 = { ...makePool(), id: 'p2', number: 2 } as Pool;
    await printMultiplePoolsHTML([p1, p2], 'T', undefined, undefined, 'Open');
    expect(printHtml).toHaveBeenCalledTimes(1);
    const html = printHtml.mock.calls[0][0] as string;
    expect(html).toContain('pools-export-break');
    expect(html.match(/<!DOCTYPE html>/g)).toHaveLength(1);
  });
});

describe('generatePoolHTML – couleurs du modèle (#992)', () => {
  it('la surcharge de couleurs suit le CSS de base (sinon écrasée)', () => {
    const tpl = buildDefaultTemplate('pool');
    tpl.colors = { navy: '#ff0000', gold: '#00ff00', green: '#0000ff' };
    const html = generatePoolHTML(makePool(), {}, tpl);
    const override = html.indexOf('--navy: #ff0000');
    expect(override).toBeGreaterThan(-1);
    expect(override).toBeGreaterThan(html.lastIndexOf('--navy:        #1a2e4a'));
  });

  it('couleur invalide ignorée (injection CSS)', () => {
    const tpl = buildDefaultTemplate('pool');
    tpl.colors = { navy: 'red;} body{display:none', gold: '#00ff00', green: '#0000ff' };
    const html = generatePoolHTML(makePool(), {}, tpl);
    expect(html).not.toContain('display:none');
  });
});

describe('generatePoolHTML – cartons (#1829, t.124.3.e)', () => {
  const withCards = (cards: Array<{ fencerId: string; type: string }>): Pool => {
    const pool = makePool();
    pool.matches[0] = {
      ...pool.matches[0],
      status: MatchStatus.FINISHED,
      cards: cards.map((c, i) => ({ id: `c${i}`, matchId: 'm1', ...c })),
    } as unknown as Match;
    return pool;
  };

  it('sans carton : pas de section', () => {
    expect(generatePoolHTML(makePool(), {})).not.toContain('<table class="pool-cards-table"');
  });

  it('cartons P inscrits à part des cartons de faute', () => {
    const html = generatePoolHTML(
      withCards([
        { fencerId: 'a', type: 'yellow' },
        { fencerId: 'a', type: 'p-red' },
        { fencerId: 'b', type: 'p-red' },
        { fencerId: 'b', type: 'red' },
        { fencerId: 'b', type: 'red' },
      ]),
      {}
    );
    expect(html).toContain('<table class="pool-cards-table"');
    expect(html).toMatch(/ALPHA X<\/td><td>Jaune<\/td><td>Rouge P<\/td>/);
    expect(html).toMatch(/BRAVO X<\/td><td>Rouge ×2<\/td><td>Rouge P<\/td>/);
  });

  it('modèle personnalisé sans la section : cartons quand même imprimés', () => {
    const html = generatePoolHTML(
      withCards([{ fencerId: 'a', type: 'p-black' }]),
      {},
      buildDefaultTemplate('pool')
    );
    expect(html).toContain('Noir P');
  });
});

describe('generatePoolHTML – poule dédoublée (docs/adr/0074 §7)', () => {
  const split = (): Pool => {
    const p = makePool();
    return {
      ...p,
      strip: 4,
      strips: [4, 5],
      matches: p.matches.map(m => ({ ...m, strip: 5 })),
    } as Pool;
  };

  it('un bloc par piste en tête, QR de chacune, piste de chaque match', () => {
    const html = generatePoolHTML(split(), {
      stripNumber: 4,
      stripQrList: [
        { strip: 4, dataUrl: 'data:image/png;base64,Q4' },
        { strip: 5, dataUrl: 'data:image/png;base64,Q5' },
      ],
    });
    expect(html).toContain('title="Pistes 4-5"');
    // Libellé imprimé, pas seulement en infobulle (docs/adr/0074 §7)
    expect(html).toContain('<div class="pool-info-big pool-info-strip">Pistes 4-5</div>');
    expect(html).toContain('<img class="pool-info-qr" src="data:image/png;base64,Q4" alt="QR" />');
    expect(html).toContain('<img class="pool-info-qr" src="data:image/png;base64,Q5" alt="QR" />');
    expect(html).toContain('<span>Piste 5</span>');
    expect(html).toContain('<span class="match-strip">Piste 5</span>');
  });

  it('feuille papier sans saisie distante : « Pistes 4-5 » en tête, sans QR', () => {
    const html = generatePoolHTML(split(), { stripNumber: 4 });
    expect(html).toContain('<div class="pool-info-big pool-info-strip">Pistes 4-5</div>');
    expect(html).not.toContain('alt="QR"');
    expect(html).toContain('<span class="match-strip">Piste 5</span>');
  });

  it('poule ordinaire : pas de piste par match', () => {
    expect(generatePoolHTML(makePool(), { stripNumber: 3 })).not.toContain(
      '<span class="match-strip">'
    );
  });
});
