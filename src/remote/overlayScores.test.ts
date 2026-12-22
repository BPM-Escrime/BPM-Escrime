/**
 * Overlay OBS : sens des scores et paramètres d'URL (#2847).
 * Le DOM place le score avant le nom : les règles `row` / `row-reverse` en dépendent.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const overlay = readFileSync(join(__dirname, 'overlay.html'), 'utf8');
const config = readFileSync(join(__dirname, 'overlay-config.html'), 'utf8');

describe('overlay.html : position des scores', () => {
  it('chaque panneau place le score avant le nom (hypothèse du CSS)', () => {
    for (const side of ['a', 'b']) {
      const block = overlay.slice(overlay.indexOf(`id="panel-${side}"`));
      expect(block.indexOf('class="score-box"')).toBeGreaterThan(-1);
      expect(block.indexOf('class="score-box"')).toBeLessThan(block.indexOf('class="fencer-info"'));
    }
  });

  it('défaut = extérieur : A en row (score à gauche), B en row-reverse (score à droite)', () => {
    expect(overlay).toMatch(/\.fencer-panel\.side-a \.fencer-row \{ flex-direction: row; \}/);
    expect(overlay).toMatch(
      /\.fencer-panel\.side-b \.fencer-row \{ flex-direction: row-reverse; \}/
    );
  });

  it('?scores=inner inverse les deux côtés ; plus de classe scores-outer', () => {
    expect(overlay).toMatch(
      /\.scores-inner \.fencer-panel\.side-a \.fencer-row \{ flex-direction: row-reverse; \}/
    );
    expect(overlay).toMatch(
      /\.scores-inner \.fencer-panel\.side-b \.fencer-row\s+\{ flex-direction: row; \}/
    );
    expect(overlay).toContain("params.get('scores') === 'inner'");
    expect(overlay).not.toContain('scores-outer');
  });

  it('commentaire d’en-tête : tous les paramètres sont documentés', () => {
    const header = overlay.slice(0, overlay.indexOf('-->'));
    for (const p of [
      'scores=outer',
      'scores=inner',
      'swap=1',
      'logo=',
      'holdresult=',
      'scale=',
      'arena=N',
    ]) {
      expect(header, p).toContain(p);
    }
  });
});

describe('overlay.html : libellé sous le chrono (#2846)', () => {
  it('la phase vient du serveur (round, poolNumber), plus de phaseName / poolName', () => {
    expect(overlay).toContain('m.round > 0');
    expect(overlay).toContain('m.poolNumber > 0');
    expect(overlay).not.toMatch(/phaseName|poolName/);
  });

  it('un match sans phase revient à « Piste N » (pas de libellé résiduel)', () => {
    expect(overlay).not.toContain('phaseLabel');
    expect(overlay).toMatch(/if \(!phase\) return stripLabel;/);
  });

  it('les tours du tableau réutilisent les libellés traduits des résultats', () => {
    for (const key of ['final', 'third', 'semis', 'quarters', 'n']) {
      expect(overlay).toContain(`results.round_${key}`);
    }
    expect(overlay).toContain('kiosk.pool_n');
  });

  it('info (phase, strip, both) et label sont lus et documentés', () => {
    for (const p of ['?info=phase', '?info=strip', '?info=both', '?label=']) {
      expect(overlay.slice(0, overlay.indexOf('-->'))).toContain(p);
    }
    expect(overlay).toContain("params.get('label')");
  });
});

describe('overlay-config.html', () => {
  it('ne produit que scores=inner (l’extérieur est le défaut)', () => {
    expect(config).toContain("params.set('scores', 'inner')");
    expect(config).not.toContain("params.set('scores', 'outer')");
  });

  it('la puce active par défaut est « extérieur »', () => {
    expect(config).toMatch(/class="chip active"\s+id="chip-scores-outer"/);
  });
});

describe('overlay.html : cartons (#2845)', () => {
  it('une lettre et un style pour chaque type de carton', () => {
    for (const [c, l] of [
      ['white', 'B'],
      ['yellow', 'J'],
      ['red', 'R'],
      ['black', 'N'],
      ['p-yellow', 'P'],
      ['p-red', 'P'],
      ['p-black', 'P'],
    ]) {
      expect(overlay).toContain(`${c.includes('-') ? `'${c}'` : c}: '${l}'`);
      expect(overlay).toMatch(new RegExp(`\\.card-badge\\.${c}\\s*\\{`));
    }
  });

  it('cartons sur la ligne du club (bandeau fin), taille indépendante de la hauteur', () => {
    expect(overlay).toContain('class="fencer-sub"');
    expect(overlay).not.toMatch(/min\(1\.5vw, 3vh\)/);
  });
});

describe('overlay.html : changement de combat (#2844)', () => {
  it('remet cartons et mort subite à zéro quand l’identifiant du combat change', () => {
    const body = overlay.slice(overlay.indexOf('function applyMatchData'));
    const reset = body.indexOf('data.match.id !== shownMatchId) {\n');
    const assign = body.indexOf('shownMatchId = data.match.id');
    expect(reset).toBeGreaterThan(-1);
    expect(reset).toBeLessThan(assign);
    const block = body.slice(reset, assign);
    expect(block).toContain('cardsA = []');
    expect(block).toContain('cardsB = []');
    expect(block).toContain('isSuddenDeath = false');
    expect(block).toContain("elSDBadge.classList.remove('visible')");
  });
});

describe('overlay.html : gel du résultat et chrono du combat suivant (#2932)', () => {
  type Msg = { status?: string; match?: { id: string } | null; time?: number };

  /** applyUpdate réel, rendu remplacé par un journal */
  function load() {
    const src = overlay.slice(
      overlay.indexOf('function applyUpdate'),
      overlay.indexOf('/* ── Initialisation')
    );
    const applied: Msg[] = [];
    const run = new Function(
      'applied',
      `let matchStatus = 'finished', shownMatchId = 'm1';
       let pendingMatchData = null, pendingMatchTimer = null;
       const holdResultSec = 5;
       function applyMatchData(d) {
         applied.push(d);
         if (d.status) matchStatus = d.status;
         if (d.match) shownMatchId = d.match.id;
       }
       ${src}
       return applyUpdate;`
    )(applied) as (d: Msg) => void;
    return { run, applied };
  }

  const tick = (time: number): Msg => ({ status: 'in_progress', match: { id: 'm2' }, time });

  afterEach(() => vi.useRealTimers());

  it('un chrono diffusé chaque seconde ne repousse pas la fin du gel', () => {
    vi.useFakeTimers();
    const { run, applied } = load();
    run({ status: 'ready', match: { id: 'm2' } });
    for (let t = 179; t >= 170; t--) {
      vi.advanceTimersByTime(1000);
      run(tick(t));
    }
    expect(applied[0]).toMatchObject({ match: { id: 'm2' } });
    expect(applied.at(-1)?.time).toBe(170);
  });

  it('le résultat reste affiché pendant le gel, puis l’état le plus récent s’applique', () => {
    vi.useFakeTimers();
    const { run, applied } = load();
    run({ status: 'ready', match: { id: 'm2' } });
    run(tick(179));
    vi.advanceTimersByTime(4999);
    expect(applied).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(applied).toEqual([tick(179)]);
  });

  it('une mise à jour du combat affiché s’applique aussitôt', () => {
    const { run, applied } = load();
    run({ status: 'finished', match: { id: 'm1' } });
    expect(applied).toHaveLength(1);
  });

  it('retour à l’attente : le combat en attente est abandonné', () => {
    vi.useFakeTimers();
    const { run, applied } = load();
    run({ status: 'ready', match: { id: 'm2' } });
    run({ status: 'idle', match: null });
    vi.advanceTimersByTime(10_000);
    expect(applied).toEqual([{ status: 'idle', match: null }]);
  });
});

describe('overlay.html : vainqueur (#2907)', () => {
  it('seulement sur un combat terminé, à partir du champ transmis, jamais du score', () => {
    expect(overlay).toContain("const shown = matchStatus === 'finished' ? winner : null;");
    expect(overlay).toContain('winner = data.match.winner || null;');
    expect(overlay).not.toMatch(/winner\s*=.*score[AB]/);
  });
});
