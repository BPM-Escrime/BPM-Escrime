/**
 * Pages sources de l'application web du poste (#2578, ADR-0060 lot 5) : aucun script en ligne
 * (CSP du serveur), et chaque élément lu par login.ts existe dans login.html.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, rel), 'utf8');

describe('pages sources de l’application web (ADR-0060 lot 5)', () => {
  it('index.html et login.html : aucun <script> en ligne', () => {
    for (const rel of ['index.html', 'login/login.html']) {
      const html = read(rel);
      expect(html, rel).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    }
  });

  it('login.ts ne lit que des éléments présents dans login.html', () => {
    const html = read('login/login.html');
    const script = read('login/login.ts');
    const ids = [...script.matchAll(/\$(?:<[^>]+>)?\('([^']+)'\)/g)].map(m => m[1]);
    expect(ids.length).toBeGreaterThan(5);
    for (const id of ids) expect(html, id).toContain(`id="${id}"`);
  });
});
