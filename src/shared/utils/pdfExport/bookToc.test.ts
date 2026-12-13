import { describe, it, expect } from 'vitest';
import { buildBookFrontHTML, computeStartPages, escHtml, orderBookSections } from './bookToc';

describe('bookToc', () => {
  it('pages de départ après la page de garde (sommaire compris)', () => {
    expect(computeStartPages([1, 3, 2])).toEqual([2, 3, 6]);
    expect(computeStartPages([1, 3], 2)).toEqual([3, 4]);
  });
  it('échappe le HTML', () => {
    expect(escHtml('<a>&"\'')).toBe('&lt;a&gt;&amp;&quot;&#39;');
  });
  it('sommaire avec numéros de page', () => {
    const html = buildBookFrontHTML({
      competitionTitle: 'Open <1>',
      toc: [{ title: 'Poule 1' }, { title: 'Tableau' }],
      pageCounts: [2, 1],
      labels: { contents: 'Sommaire', page: 'Page' },
    });
    expect(html).toContain('Open &lt;1&gt;');
    expect(html).toContain('Page 2');
    expect(html).toContain('Page 4');
  });
  it('page de garde : informations de l’épreuve, sommaire sur la même page', () => {
    const html = buildBookFrontHTML({
      competitionTitle: 'X',
      toc: [{ title: 'Poules' }],
      pageCounts: [1],
      frontPages: 2,
      labels: { contents: 'Sommaire', page: 'Page' },
      cover: [{ label: 'Date', value: 'samedi <12>' }],
    });
    expect(html).toContain('<th>Date</th><td>samedi &lt;12&gt;</td>');
    expect(html).toContain('Page 3');
    expect(html).not.toContain('book-toc-break');
  });
  it('sans comptage : pas de numéros', () => {
    const html = buildBookFrontHTML({
      competitionTitle: 'X',
      toc: [{ title: 'Poule 1' }],
      labels: { contents: 'Sommaire', page: 'Page' },
    });
    expect(html).not.toContain('book-toc-page">');
  });
  it('ordre et inclusion des sections', () => {
    const items = [
      { kind: 'pools' as const, n: 1 },
      { kind: 'pools' as const, n: 2 },
      { kind: 'results' as const, n: 3 },
      { kind: 'ranking' as const, n: 4 },
    ];
    expect(orderBookSections(items)).toBe(items);
    expect(orderBookSections(items, ['results', 'pools']).map(i => i.n)).toEqual([3, 1, 2]);
    expect(orderBookSections(items, [])).toEqual([]);
  });
});
