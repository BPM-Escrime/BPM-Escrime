/**
 * BPM - Escrime - Classeur .xlsx de chorégraphie, au gabarit FFE « Rédaction des combats »
 * (docs/adr/0027 § 5) : feuilles Tutorial et listes gardées, une feuille par phrase reprise des
 * exemples Solo, Duo ou Trio ; au-delà de trois tireurs, le bloc du troisième est répété.
 * Licensed under GPL-3.0
 */
import JSZip from 'jszip';
import { FFE_COLUMNS, type FfeSheet } from '../shared/domain/choreography';
import { FFE_TEMPLATE_BASE64 } from './choreographyXlsxTemplate';
import { columnLetters, xlsxToSheets, xmlText } from './xlsxToCsv';

/** Première colonne (base 1) du bloc d'un tireur : B, K, T, AC… ; la feuille Duo place le second en J */
const blockStart = (fighter: number, fighters: number): number =>
  fighters === 2 && fighter === 1 ? 10 : 2 + 9 * fighter;
const TRIO_BLOCK = 20;
const FIRST_ROW = 3;
const TEMPLATE_LAST_ROW = 32;
const HEADER = 'Offensive';

const columnNumber = (letters: string): number =>
  [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const letters = (column: number): string => columnLetters(column - 1);

/** Références du bloc du troisième tireur, décalées de `delta` colonnes */
const shiftBlock = (text: string, delta: number): string =>
  text.replace(/(\$?)\b([A-Z]{1,2})(\$?\d+)\b/g, (ref, abs: string, col: string, row: string) => {
    const n = columnNumber(col);
    return n >= TRIO_BLOCK && n < TRIO_BLOCK + FFE_COLUMNS.length
      ? `${abs}${letters(n + delta)}${row}`
      : ref;
  });

interface Row {
  attributes: string;
  /** Colonne (base 1) → style et contenu de la cellule */
  cells: Map<number, { style: string; type: string; body: string }>;
}

function parseRows(sheetData: string): Map<number, Row> {
  const rows = new Map<number, Row>();
  for (const [, attributes, body] of sheetData.matchAll(/<row ([^>]*)>(.*?)<\/row>/gs)) {
    const cells: Row['cells'] = new Map();
    for (const [, attrs, inner] of body.matchAll(/<c ([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      const ref = /r="([A-Z]+)\d+"/.exec(attrs)![1];
      cells.set(columnNumber(ref), {
        style: /\bs="\d+"/.exec(attrs)?.[0] ?? '',
        type: /\bt="\w+"/.exec(attrs)?.[0] ?? '',
        body: inner ?? '',
      });
    }
    rows.set(Number(/r="(\d+)"/.exec(attributes)![1]), {
      attributes: attributes.replace(/\s*\b(r|spans)="[^"]*"/g, ''),
      cells,
    });
  }
  return rows;
}

const text = (value: string): { type: string; body: string } =>
  value
    ? { type: 't="inlineStr"', body: `<is><t xml:space="preserve">${xmlText(value)}</t></is>` }
    : { type: '', body: '' };

function renderRow(number: number, row: Row): string {
  const cells = [...row.cells]
    .sort(([a], [b]) => a - b)
    .map(([column, c]) => {
      const head = [`r="${letters(column)}${number}"`, c.style, c.type].filter(Boolean).join(' ');
      return c.body ? `<c ${head}>${c.body}</c>` : `<c ${head}/>`;
    })
    .join('');
  return `<row r="${number}" ${row.attributes.trim()}>${cells}</row>`;
}

/** Colonnes, fusions, listes et mises en forme des tireurs au-delà du troisième */
function extendColumns(xml: string, fighters: number): string {
  const widths = [...xml.matchAll(/<col min="(\d+)" max="(\d+)"([^>]*)\/>/g)];
  const widthOf = (column: number): string =>
    widths.find(m => Number(m[1]) <= column && column <= Number(m[2]))?.[3] ?? '';
  const extra = Array.from({ length: fighters - 3 }, (_, i) => 9 * (i + 1));
  const cols = extra
    .flatMap(delta =>
      FFE_COLUMNS.map((_, i) => {
        const attrs = widthOf(TRIO_BLOCK + i);
        const column = TRIO_BLOCK + i + delta;
        return attrs ? `<col min="${column}" max="${column}"${attrs}/>` : '';
      })
    )
    .join('');
  const merges = extra
    .flatMap(delta =>
      [...xml.matchAll(/<mergeCell ref="([^"]+)"\/>/g)]
        .map(m => shiftBlock(m[1], delta))
        .filter(ref => columnNumber(/[A-Z]+/.exec(ref)![0]) > 27)
    )
    .map(ref => `<mergeCell ref="${ref}"/>`);
  const widen = (sqref: string): string =>
    [
      sqref,
      ...extra.flatMap(delta =>
        sqref
          .split(' ')
          .map(range => shiftBlock(range, delta))
          .filter(range => columnNumber(/[A-Z]+/.exec(range)![0]) > 27)
      ),
    ].join(' ');
  return xml
    .replace('</cols>', `${cols}</cols>`)
    .replace('</mergeCells>', `${merges.join('')}</mergeCells>`)
    .replace(/sqref="([^"]+)"/g, (_, sqref: string) => `sqref="${widen(sqref)}"`);
}

function fillSheet(template: string, sheet: FfeSheet): string {
  const fighters = sheet.fighters.length;
  const last = Math.max(TEMPLATE_LAST_ROW, FIRST_ROW + sheet.rows.length - 1);
  const data = /<sheetData>(.*)<\/sheetData>/s.exec(template)![1];
  const rows = parseRows(data);
  const formulas = [...rows.get(FIRST_ROW)!.cells]
    .map(([column, c]) => [column, /<f[^>]*>(.*?)<\/f>/s.exec(c.body)?.[1]] as const)
    .filter((entry): entry is readonly [number, string] => entry[1] !== undefined);

  for (let k = 3; k < fighters; k++) {
    for (const row of rows.values()) {
      FFE_COLUMNS.forEach((_, i) => {
        const source = row.cells.get(TRIO_BLOCK + i);
        if (source) row.cells.set(blockStart(k, fighters) + i, { ...source });
      });
    }
  }
  sheet.fighters.forEach((name, k) => {
    const cell = rows.get(1)!.cells.get(blockStart(k, fighters))!;
    Object.assign(cell, text(name || `Tireur ${k + 1}`));
  });

  for (let number = FIRST_ROW; number <= last; number++) {
    const model = rows.get(number) ?? rows.get(TEMPLATE_LAST_ROW)!;
    const row: Row = {
      attributes: model.attributes,
      cells: new Map([...model.cells].map(([column, c]) => [column, { ...c }])),
    };
    const index = number - FIRST_ROW;
    Object.assign(row.cells.get(1)!, { type: '', body: `<v>${index + 1}</v>` });
    sheet.fighters.forEach((_, k) => {
      FFE_COLUMNS.forEach((key, i) => {
        const value = sheet.rows[index]?.[k]?.[key] ?? '';
        const cell = row.cells.get(blockStart(k, fighters) + i)!;
        Object.assign(
          cell,
          key === 'position' && value ? { type: '', body: `<v>${value}</v>` } : text(value)
        );
      });
    });
    for (const [column, formula] of formulas) {
      const shifted = formula.replace(/\b(\$?[A-Z]{1,2})3\b/g, `$1${number}`);
      Object.assign(row.cells.get(column)!, { type: 't="str"', body: `<f>${shifted}</f>` });
    }
    rows.set(number, row);
  }

  const sheetData = [...rows]
    .sort(([a], [b]) => a - b)
    .map(([number, row]) => renderRow(number, row))
    .join('');
  let xml = template
    .replace(/<dimension [^>]*\/>/, '')
    .replace(/sqref="([^"]+)"/g, (_, sqref: string) => {
      const extended = sqref.replace(/([A-Z])32\b/g, `$1${last}`);
      return `sqref="${extended}"`;
    });
  if (fighters > 3) xml = extendColumns(xml, fighters);
  return xml.replace(/<sheetData>.*<\/sheetData>/s, () => `<sheetData>${sheetData}</sheetData>`);
}

const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml';
const DRAWING_TYPE = 'application/vnd.openxmlformats-officedocument.drawing+xml';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** Classeur à remettre : gabarit FFE rempli, feuilles d'exemple remplacées par les phrases */
export async function writeChoreographyXlsx(sheets: readonly FfeSheet[]): Promise<Buffer> {
  const zip = await JSZip.loadAsync(Buffer.from(FFE_TEMPLATE_BASE64, 'base64'));
  const read = (path: string): Promise<string> => zip.file(path)!.async('string');
  // Gabarit : feuille 2 = Solo, 3 = Duo, 4 = Trio, chacune avec son dessin (logo)
  const models = await Promise.all(
    [2, 3, 4].map(async n => ({
      sheet: await read(`xl/worksheets/sheet${n}.xml`),
      drawing: await read(`xl/drawings/drawing${n}.xml`),
      drawingRels: await read(`xl/drawings/_rels/drawing${n}.xml.rels`),
    }))
  );
  for (const n of [2, 3, 4]) {
    zip.remove(`xl/worksheets/sheet${n}.xml`);
    zip.remove(`xl/worksheets/_rels/sheet${n}.xml.rels`);
    zip.remove(`xl/drawings/drawing${n}.xml`);
    zip.remove(`xl/drawings/_rels/drawing${n}.xml.rels`);
  }

  const entries = sheets.map((sheet, i) => {
    const fighters = sheet.fighters.length;
    const model = models[Math.min(fighters, 3) - 1];
    // 1 = Tutorial, 5 = listes : les phrases commencent après
    const id = i + 6;
    const format = ['Solo', 'Duo', 'Trio'][fighters - 1] ?? `${fighters} tireurs`;
    const name = `${format} - Phrase ${String(i + 1).padStart(2, '0')}`;
    zip.file(`xl/worksheets/sheet${id}.xml`, fillSheet(model.sheet, sheet));
    zip.file(
      `xl/worksheets/_rels/sheet${id}.xml.rels`,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId2" Type="${RELS}/drawing" Target="../drawings/drawing${id}.xml"/></Relationships>`
    );
    zip.file(`xl/drawings/drawing${id}.xml`, model.drawing);
    zip.file(`xl/drawings/_rels/drawing${id}.xml.rels`, model.drawingRels);
    return { id, name };
  });

  const workbook = await read('xl/workbook.xml');
  zip.file(
    'xl/workbook.xml',
    workbook.replace(/<sheet name="ex - .*(?=<sheet name="Tech-MB")/s, () =>
      entries
        .map(e => `<sheet name="${e.name}" sheetId="${100 + e.id}" r:id="rIdP${e.id}"/>`)
        .join('')
    )
  );
  const rels = await read('xl/_rels/workbook.xml.rels');
  zip.file(
    'xl/_rels/workbook.xml.rels',
    rels
      .replace(/<Relationship [^>]*Target="worksheets\/sheet[234]\.xml"\/>/g, '')
      .replace(
        '</Relationships>',
        `${entries.map(e => `<Relationship Id="rIdP${e.id}" Type="${RELS}/worksheet" Target="worksheets/sheet${e.id}.xml"/>`).join('')}</Relationships>`
      )
  );
  const types = await read('[Content_Types].xml');
  const override = (part: string, type: string): string =>
    `<Override PartName="${part}" ContentType="${type}"/>`;
  zip.file(
    '[Content_Types].xml',
    types
      .replace(
        /<Override PartName="\/xl\/(worksheets\/sheet|drawings\/drawing)[234]\.xml"[^>]*\/>/g,
        ''
      )
      .replace(
        '</Types>',
        `${entries
          .map(
            e =>
              override(`/xl/worksheets/sheet${e.id}.xml`, SHEET_TYPE) +
              override(`/xl/drawings/drawing${e.id}.xml`, DRAWING_TYPE)
          )
          .join('')}</Types>`
      )
  );
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

/**
 * Feuilles de phrase d'un classeur au modèle FFE : ligne 2, « Offensive » en tête de chaque bloc.
 * Les feuilles d'exemple (« ex - … ») ne sont lues que s'il n'y en a pas d'autre.
 */
export async function readChoreographyXlsx(buffer: Buffer): Promise<FfeSheet[]> {
  const found = (await xlsxToSheets(buffer)).flatMap(({ name, rows }) => {
    const starts = (rows[1] ?? []).flatMap((v, column) => (v.trim() === HEADER ? [column] : []));
    if (starts.length === 0) return [];
    const sheet: FfeSheet = {
      fighters: starts.map(column => rows[0]?.[column] ?? ''),
      rows: Array.from(rows.slice(FIRST_ROW - 1), row =>
        starts.map(
          column =>
            Object.fromEntries(
              FFE_COLUMNS.map((key, i) => [key, row?.[column + i] ?? ''])
            ) as unknown as FfeSheet['rows'][number][number]
        )
      ),
    };
    return [{ name, sheet }];
  });
  if (found.length === 0) throw new Error('Aucune feuille au modèle FFE « Rédaction des combats »');
  const own = found.filter(f => !/^ex\s*-/i.test(f.name));
  return (own.length ? own : found).map(f => f.sheet);
}
