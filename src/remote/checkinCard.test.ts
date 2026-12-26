/**
 * Page d'appel distante : carte de membre du Mode Club (#2383, docs/adr/0051). Chargée dans jsdom,
 * réseau et caméra factices : seul le code de la carte part au serveur.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { JSDOM, VirtualConsole } from 'jsdom';

const tick = () => new Promise(resolve => setTimeout(resolve, 20));

async function loadCheckin() {
  const read = (name: string) => fs.readFileSync(path.join(__dirname, name), 'utf8');
  const prep = new JSDOM(read('checkin.html'));
  for (const s of Array.from(prep.window.document.querySelectorAll('script[src]'))) {
    if (s.getAttribute('src') === '/js/refereeClubCards.js') {
      const inline = prep.window.document.createElement('script');
      inline.textContent = read('js/refereeClubCards.js').split('</script').join('<\\/script');
      s.replaceWith(inline);
    } else s.remove();
  }
  const sent: unknown[] = [];
  const camera = { onText: (_: string) => {}, stopped: 0 };
  const dom = new JSDOM(prep.serialize(), {
    url: 'https://localhost/appel',
    runScripts: 'dangerously',
    virtualConsole: new VirtualConsole(),
    beforeParse(window) {
      const w = window as unknown as Record<string, unknown>;
      w.T = (key: string) => key;
      w.errorText = (body: { error?: string }) => body?.error;
      w.setInterval = () => 1;
      w.fetch = async (url: string, init?: { body?: string }) => {
        const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
        if (url === '/api/checkin/status')
          return reply({ open: true, configured: true, authenticated: true });
        if (url === '/api/checkin/list') return reply({ fencers: [], referees: [] });
        sent.push([url, JSON.parse(init!.body!)]);
        return reply({ success: true, lastName: 'DUPONT', firstName: 'Léa' });
      };
    },
  });
  const w = dom.window as unknown as {
    BPRefereeClubCards: { startCamera: unknown };
  };
  w.BPRefereeClubCards.startCamera = async (
    _: unknown,
    __: unknown,
    onText: (t: string) => void
  ) => {
    camera.onText = onText;
    return { stop: () => camera.stopped++ };
  };
  await tick();
  const $ = (id: string) => dom.window.document.getElementById(id)!;
  return { $, sent, camera };
}

describe('checkin.html : pointage par carte', () => {
  it('QR lu par la caméra : seul le code est envoyé, une fois ; l’onglet Arbitres coupe la caméra', async () => {
    const { $, sent, camera } = await loadCheckin();
    $('scan-toggle').click();
    await tick();
    camera.onText('BPC1:M:0123456789');
    camera.onText('BPC1:M:0123456789');
    await tick();
    expect(sent).toEqual([['/api/checkin/card', { card: '0123456789' }]]);
    expect($('card-result').textContent).toBe('checkin.card_ok');
    (
      $('scan').ownerDocument.querySelector('[data-kind="referees"]') as unknown as HTMLElement
    ).click();
    expect(camera.stopped).toBe(1);
    expect($('scan').classList.contains('hidden')).toBe(true);
  });

  it('QR étranger : rien n’est envoyé', async () => {
    const { $, sent, camera } = await loadCheckin();
    $('scan-toggle').click();
    await tick();
    camera.onText('https://example.org/x');
    await tick();
    expect(sent).toEqual([]);
    expect($('card-result').textContent).toBe('error.member_card_unknown');
  });
});
