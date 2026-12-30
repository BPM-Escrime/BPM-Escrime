// @vitest-environment jsdom
/** Vue de dessus (docs/adr/0123, lot 2) */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addAction,
  addFighter,
  addSequence,
  emptyChoreography,
  emptyMove,
  setMove,
  WEAPON_KINDS,
} from '../../../shared/domain/choreography';
import {
  DEFAULT_STAGE,
  eyeCamera,
  fitDistance,
  orbitCamera,
  projectPoint,
  sceneAt,
  sceneWarnings,
} from '../../../shared/domain/choreography/scene';
import { ChoreographyStageView } from './ChoreographyStageView';

vi.mock('../../../shared/domain/choreography/scene', async load => {
  const actual = await load<typeof import('../../../shared/domain/choreography/scene')>();
  return {
    ...actual,
    sceneAt: vi.fn(actual.sceneAt),
    sceneWarnings: vi.fn(actual.sceneWarnings),
  };
});

vi.mock('../../hooks/useTranslation', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));

const base = addSequence(addFighter(addFighter(emptyChoreography('t'))), 'phrase');
const doc = {
  ...base,
  sequences: [
    setMove(addAction(base.sequences[0]), 0, { ...emptyMove(1), footwork: 'Pas de côté maison' }),
  ],
};

describe('ChoreographyStageView', () => {
  afterEach(cleanup);

  it('dessine la scène, dit l’origine des poses et garde le libellé sans geste', () => {
    const { container } = render(<ChoreographyStageView doc={doc} />);
    fireEvent.change(screen.getByLabelText('choreo.stage_time'), { target: { value: '500' } });
    expect(screen.getByRole('img', { name: 'choreo.stage_title' })).toBeTruthy();
    expect(screen.getByText(/choreo\.origin_unknown/).textContent).toContain('Pas de côté maison');
    expect(screen.getByText(/choreo\.origin_deduced/)).toBeTruthy();
    expect(container.querySelector('g[opacity="0.4"]')).toBeTruthy();
    expect(container.querySelectorAll('polyline[stroke-dasharray]')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'choreo.stage_play' })).toBeTruthy();
  });

  it('dimensions et côté du public écrits ; terme inconnu translucide même avec une place', () => {
    const position = { xCm: 0, yCm: 0, facingDeg: 0 };
    const staged = {
      ...doc,
      stage: { widthCm: 1000, depthCm: 400, audience: 'back' as const },
      sequences: [
        setMove(doc.sequences[0], 0, { ...emptyMove(1), footwork: 'Pas maison', position }),
      ],
    };
    const { container } = render(<ChoreographyStageView doc={staged} />);
    fireEvent.change(screen.getByLabelText('choreo.stage_time'), { target: { value: '500' } });
    const rect = container.querySelector('rect')!;
    expect([rect.getAttribute('width'), rect.getAttribute('height')]).toEqual(['1000', '400']);
    // Fond = haut de l'écran
    const side = container.querySelector('line')!;
    expect([side.getAttribute('y1'), side.getAttribute('y2')]).toEqual(['-200', '-200']);
    expect(container.querySelector('g[opacity="0.4"]')).toBeTruthy();
  });

  it('la trace suit le déplacement du combattant', () => {
    const walking = {
      ...doc,
      sequences: [setMove(doc.sequences[0], 0, { ...emptyMove(1), footwork: 'Grande avancée' })],
    };
    const { container } = render(<ChoreographyStageView doc={walking} />);
    const trail = container.querySelector('polyline[stroke-dasharray]')!;
    const xs = trail
      .getAttribute('points')!
      .split(' ')
      .map(p => Number(p.split(',')[0]));
    expect(xs).toEqual([-150, -112.5, -75, -37.5, 0]);
  });

  it('signale un geste ramené à la portée', () => {
    const [pose] = vi.mocked(sceneAt)(doc, 0);
    vi.mocked(sceneAt).mockReturnValue([{ ...pose, limited: true }]);
    render(<ChoreographyStageView doc={{ ...doc, fighters: [doc.fighters[0]] }} />);
    expect(screen.getByText(/choreo\.stage_limited/)).toBeTruthy();
    vi.mocked(sceneAt).mockReset();
  });

  it('avertit « hors de mesure » et zone non confirmée, et marque le contact', () => {
    const [pose] = vi.mocked(sceneAt)(doc, 0);
    vi.mocked(sceneAt).mockReturnValue([
      { ...pose, outOfMeasure: true, zoneUnconfirmed: true, contact: { x: 10, y: 20, z: 100 } },
    ]);
    const one = { ...doc, fighters: [doc.fighters[0]] };
    const { container } = render(<ChoreographyStageView doc={one} />);
    const text = screen.getByRole('listitem').textContent;
    expect(text).toContain('choreo.stage_out_of_measure');
    expect(text).toContain('choreo.stage_zone_unconfirmed');
    expect(container.querySelector('.choreo-contact')!.getAttribute('cy')).toBe('-20');
    vi.mocked(sceneAt).mockReset();
  });

  it('vue 3D tournante, puis « ma partie » sans ma tête ni curseurs', () => {
    const { container } = render(<ChoreographyStageView doc={doc} />);
    const view = screen.getByLabelText('choreo.stage_view');
    fireEvent.change(view, { target: { value: '3d' } });
    const heads = () => container.querySelectorAll('.choreo-stage-3d [data-part="head"]');
    expect(heads()).toHaveLength(2);
    const x = () => heads()[0].getAttribute('cx');
    const before = x();
    fireEvent.change(screen.getByLabelText('choreo.stage_rotate'), { target: { value: '90' } });
    expect(x()).not.toBe(before);
    fireEvent.change(view, { target: { value: '1' } });
    expect(heads()).toHaveLength(1);
    expect(screen.queryByLabelText('choreo.stage_rotate')).toBeNull();
  });

  it('en 3D, le terme sans geste est translucide, lames et contact dessinés', () => {
    const [one, two] = vi.mocked(sceneAt)(doc, 0);
    vi.mocked(sceneAt).mockReturnValue([
      { ...one, unknownLabel: 'Pas inventé', contact: { x: 0, y: 0, z: 120 } },
      two,
    ]);
    const { container } = render(<ChoreographyStageView doc={doc} />);
    fireEvent.change(screen.getByLabelText('choreo.stage_view'), { target: { value: '3d' } });
    const all = (part: string) => [
      ...container.querySelectorAll(`.choreo-stage-3d [data-part="${part}"]`),
    ];
    expect(
      all('head')
        .map(h => h.getAttribute('opacity'))
        .sort()
    ).toEqual(['0.4', '1']);
    expect(all('blade').length).toBeGreaterThan(0);
    expect(all('contact')).toHaveLength(1);
    expect(all('audience')).toHaveLength(1);
    vi.mocked(sceneAt).mockReset();
  });

  it('en 3D, dessine le sol, puis les ombres en un seul groupe, puis les corps', () => {
    const { container } = render(<ChoreographyStageView doc={doc} />);
    fireEvent.change(screen.getByLabelText('choreo.stage_view'), { target: { value: '3d' } });
    const parts = [...container.querySelectorAll('.choreo-stage-3d [data-part]')].map(e =>
      e.getAttribute('data-part')!
    );
    const first = parts.indexOf('shadow');
    const last = parts.lastIndexOf('shadow');
    expect(first).toBeGreaterThan(parts.lastIndexOf('grid'));
    expect(parts.indexOf('body')).toBeGreaterThan(last);
    expect(parts.slice(first, last + 1).every(p => p === 'shadow')).toBe(true);
    const groups = new Set(
      [...container.querySelectorAll('[data-part="shadow"]')].map(e => e.parentElement)
    );
    expect(groups.size).toBe(1);
  });

  it('couleurs choisies : tenue, masque, lames, fond et sol, en 3D et vue de dessus', () => {
    const look = {
      suit: '#123456',
      mask: '#654321',
      bladeRight: '#aa0000',
      bladeLeft: '#00bb00',
      glow: true,
    };
    const styled = {
      ...doc,
      fighters: doc.fighters.map(f => ({
        ...f,
        look,
        weapons: { right: 'saber' as const, left: 'dagger' as const },
      })),
      stage: { ...DEFAULT_STAGE, backdrop: '#101010', floor: '#202020' },
    };
    const { container } = render(<ChoreographyStageView doc={styled} />);
    const has = (selector: string) => expect(container.querySelector(selector)).not.toBeNull();
    const top = container.querySelector<SVGSVGElement>('svg.choreo-stage')!;
    expect(top.style.background).toBe('rgb(16, 16, 16)');
    expect(top.querySelector('rect')!.getAttribute('fill')).toBe('#202020');
    has('polyline[stroke="#123456"]');
    has('circle[fill="#654321"]');
    has('polyline[stroke="#aa0000"]');
    has('polyline[stroke="#00bb00"]');
    fireEvent.change(screen.getByLabelText('choreo.stage_view'), { target: { value: '3d' } });
    const svg = container.querySelector<SVGSVGElement>('.choreo-stage-3d')!;
    expect(svg.style.background).toBe('rgb(16, 16, 16)');
    // Sol sombre : traits clairs, même sur un thème clair
    expect(svg.style.color).toBe('rgb(226, 232, 240)');
    has('polygon[data-part="floor"][fill="#202020"]');
    has('[data-part="head"][fill="#654321"]');
    has('stop[stop-color="#123456"]');
    has('stop[stop-color="#aa0000"]');
    has('stop[stop-color="#00bb00"]');
    // Halo de la lame lumineuse
    has('line[stroke="#aa0000"][opacity="0.25"]');
  });

  it('vue de dessus : un dessin propre à chaque arme', () => {
    const drawings = WEAPON_KINDS.map(kind => {
      const armed = {
        ...doc,
        fighters: doc.fighters.map(f => ({
          ...f,
          weapons: { right: kind, left: 'none' as const },
        })),
      };
      const { container } = render(<ChoreographyStageView doc={armed} />);
      const html = [...container.querySelectorAll('[data-weapon]')].map(e => e.innerHTML).join('');
      cleanup();
      return html;
    });
    expect(new Set(drawings).size).toBe(WEAPON_KINDS.length);
  });

  it('vues prêtes, molette et suivi déplacent la caméra libre', () => {
    const { container } = render(<ChoreographyStageView doc={doc} />);
    fireEvent.change(screen.getByLabelText('choreo.stage_view'), { target: { value: '3d' } });
    const slider = (name: string) => (screen.getByLabelText(name) as HTMLInputElement).value;
    fireEvent.click(screen.getByRole('button', { name: 'choreo.camera_side' }));
    expect(slider('choreo.stage_rotate')).toBe('90');
    fireEvent.click(screen.getByRole('button', { name: 'choreo.camera_above' }));
    expect(slider('choreo.stage_tilt')).toBe('80');
    const svg = container.querySelector('.choreo-stage-3d')!;
    const before = Number(slider('choreo.stage_zoom'));
    // Retenu : la page ne défile pas pendant le zoom
    expect(fireEvent.wheel(svg, { deltaY: 200 })).toBe(false);
    expect(Number(slider('choreo.stage_zoom'))).toBeGreaterThan(before);
    fireEvent.click(screen.getByLabelText('choreo.camera_follow'));
    expect((screen.getByLabelText('choreo.camera_follow') as HTMLInputElement).checked).toBe(true);
  });

  it('lecture : l’instant avance à chaque image', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    render(<ChoreographyStageView doc={doc} />);
    fireEvent.click(screen.getByRole('button', { name: 'choreo.stage_play' }));
    now.mockReturnValue(1100);
    act(() => frames[0](0));
    expect((screen.getByLabelText('choreo.stage_time') as HTMLInputElement).value).toBe('100');
    now.mockRestore();
    vi.unstubAllGlobals();
  });

  it('ralenti, boucle et plein écran', () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => frames.push(f));
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { container } = render(<ChoreographyStageView doc={doc} />);
    const time = () => (screen.getByLabelText('choreo.stage_time') as HTMLInputElement).value;
    fireEvent.change(screen.getByLabelText('choreo.stage_speed'), { target: { value: '0.5' } });
    fireEvent.click(screen.getByLabelText('choreo.stage_loop'));
    fireEvent.click(screen.getByRole('button', { name: 'choreo.stage_play' }));
    now.mockReturnValue(1200);
    act(() => frames[frames.length - 1](0));
    expect(time()).toBe('100');
    // Arrivée au bout : elle repart du début sans s'arrêter
    now.mockReturnValue(1_000_000);
    act(() => frames[frames.length - 1](0));
    expect(time()).toBe('0');
    expect(screen.getByRole('button', { name: 'choreo.stage_pause' })).toBeTruthy();
    // Agrandi dans la fenêtre, refermé par Échap
    const card = () => container.querySelector('.choreo-stage-card--expanded');
    fireEvent.click(screen.getByRole('button', { name: 'choreo.stage_fullscreen' }));
    expect(card()).not.toBeNull();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(card()).toBeNull();
    now.mockRestore();
    vi.unstubAllGlobals();
  });

  it('en 3D, les segments d’un membre partagent leur dégradé', () => {
    const { container } = render(<ChoreographyStageView doc={doc} />);
    fireEvent.change(screen.getByLabelText('choreo.stage_view'), { target: { value: '3d' } });
    const svg = container.querySelector('.choreo-stage-3d')!;
    const used = [...svg.querySelectorAll('line[stroke^="url("]')];
    const declared = svg.querySelectorAll('linearGradient');
    expect(declared.length).toBeLessThan(used.length / 3);
    for (const line of used) {
      const id = line.getAttribute('stroke')!.slice(5, -1);
      expect([...declared].some(g => g.id === id)).toBe(true);
    }
  });

  it('liste les aides à la relecture et dit que ce n’est pas un contrôle de sécurité', () => {
    vi.mocked(sceneWarnings).mockReturnValue([
      { kind: 'crossing', fighter: 1, other: 2, sequence: 0, action: 0 },
    ]);
    const { container } = render(<ChoreographyStageView doc={doc} />);
    expect(screen.getByText('choreo.stage_review_note')).toBeTruthy();
    expect(container.querySelector('.choreo-warnings')!.textContent).toBe(
      'choreo.stage_warning_crossing'
    );
    vi.mocked(sceneWarnings).mockReset();
  });

  it('rien sans combattant', () => {
    const { container } = render(<ChoreographyStageView doc={emptyChoreography('t')} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('dialogues', () => {
  afterEach(cleanup);

  it('montre la réplique en bulle, vue de dessus et 3D, et dans la liste', () => {
    const spoken = {
      ...base,
      sequences: [
        setMove(addAction(base.sequences[0]), 0, { ...emptyMove(1), speech: 'En garde !' }),
      ],
    };
    const { container } = render(<ChoreographyStageView doc={spoken} />);
    const bubble = () => container.querySelector('.choreo-bubble')?.textContent;
    expect(bubble()).toBe('En garde !');
    expect(screen.getByText(/«/).textContent).toContain('En garde !');
    fireEvent.change(screen.getByLabelText('choreo.stage_view'), { target: { value: '3d' } });
    expect(bubble()).toBe('En garde !');
  });

  const long = 'mot '.repeat(60).trim();
  const talking = {
    ...base,
    sequences: [setMove(addAction(base.sequences[0]), 0, { ...emptyMove(1), speech: long })],
  };

  it('pointe la bulle au-dessus de la tête ; texte entier sous la scène', () => {
    const { container } = render(<ChoreographyStageView doc={talking} />);
    const [pose] = sceneAt(talking, 0);
    const tail = container.querySelector('.choreo-bubble path')!.getAttribute('d')!;
    const [, x, y] = tail.match(/L([-\d.]+),([-\d.]+)/)!;
    expect(Number(x)).toBeCloseTo(pose.skeleton.head.x);
    expect(Number(y)).toBeLessThan(-pose.skeleton.head.y);
    expect(container.querySelectorAll('.choreo-bubble tspan')).toHaveLength(4);
    expect(screen.getByText(/«/).textContent).toContain(long);
  });

  it('« ma partie » : sa réplique sous la scène, sans bulle ; l’autre la voit en bulle', () => {
    const { container } = render(<ChoreographyStageView doc={talking} />);
    const view = screen.getByLabelText('choreo.stage_view');
    fireEvent.change(view, { target: { value: '1' } });
    expect(container.querySelector('.choreo-bubble')).toBeNull();
    expect(screen.getByText(/«/).textContent).toContain(long);
    fireEvent.change(view, { target: { value: '2' } });
    expect(container.querySelector('.choreo-bubble')).toBeTruthy();
  });

  it('3D et « ma partie » : la bulle pointe au-dessus de la tête projetée', () => {
    const { container } = render(<ChoreographyStageView doc={talking} />);
    const [speaker, other] = sceneAt(talking, 0);
    const view = screen.getByLabelText('choreo.stage_view');
    const { x, y, z } = speaker.skeleton.head;
    for (const [value, camera] of [
      ['3d', orbitCamera(0, 12, fitDistance(sceneAt(talking, 0)))],
      ['2', eyeCamera(other)],
    ] as const) {
      fireEvent.change(view, { target: { value } });
      const tail = container.querySelector('.choreo-bubble path')!.getAttribute('d')!;
      const [, tipX, tipY] = tail.match(/L([-\d.]+),([-\d.]+)/)!;
      const head = projectPoint(camera, { x, y, z })!;
      // Perspective : le point est pris un peu plus haut, x s’écarte à peine
      expect(Math.abs(Number(tipX) - head.x)).toBeLessThan(5);
      expect(Number(tipY)).toBeLessThan(head.y);
      // Posée par-dessus la scène : aucune forme dessinée après la bulle
      const drawn = [
        ...container.querySelectorAll('.choreo-stage-3d [data-part], .choreo-bubble'),
      ].map(e => e.classList.contains('choreo-bubble'));
      expect(drawn.indexOf(true)).toBeGreaterThan(0);
      expect(drawn.slice(drawn.indexOf(true))).not.toContain(false);
    }
  });

  it('vue de dessus : marge élargie pour ne pas rogner la bulle', () => {
    render(<ChoreographyStageView doc={talking} />);
    const svg = screen.getByRole('img', { name: 'choreo.stage_title' });
    const { widthCm } = DEFAULT_STAGE;
    expect(svg.getAttribute('viewBox')!.split(' ')[0]).toBe(String(-widthCm / 2 - 190));
  });
});

describe('figurants et décor en vue de dessus (docs/adr/0123)', () => {
  it('dessinés à leur place', () => {
    const extra = {
      firstName: 'Ana',
      lastName: '',
      license: '',
      role: '',
      position: { xCm: 100, yCm: 50, facingDeg: 0 },
    };
    const set = {
      ...doc,
      assistants: [extra],
      decor: [{ label: 'Trône', xCm: 0, yCm: 200, widthCm: 100, depthCm: 50 }],
    };
    const { container } = render(<ChoreographyStageView doc={set} />);
    const circle = container.querySelector('[data-part="extra"] circle')!;
    expect([circle.getAttribute('cx'), circle.getAttribute('cy')]).toEqual(['100', '-50']);
    const rect = container.querySelector('rect[data-part="decor"]')!;
    expect([rect.getAttribute('x'), rect.getAttribute('y')]).toEqual(['-50', '-225']);
    expect(screen.getByText('Trône')).toBeTruthy();
  });

  it('en 3D aussi, et à la même place au fil du temps', () => {
    const extra = {
      firstName: 'Ana',
      lastName: '',
      license: '',
      role: '',
      position: { xCm: 100, yCm: 50, facingDeg: 0 },
    };
    const decor = [{ label: '', xCm: 0, yCm: 200, widthCm: 100, depthCm: 50 }];
    const count = (assistants: (typeof extra)[], pieces: typeof decor) => {
      const { container, unmount } = render(
        <ChoreographyStageView doc={{ ...doc, assistants, decor: pieces }} />
      );
      fireEvent.change(screen.getByLabelText('choreo.stage_view'), { target: { value: '3d' } });
      const shapes = container.querySelectorAll('.choreo-stage-3d [data-part]').length;
      unmount();
      return shapes;
    };
    expect(count([extra], decor)).toBe(count([], []) + 6);

    // Noms affichés en 3D aussi ; un décor sans nom n'en a pas
    const named = render(
      <ChoreographyStageView
        doc={{ ...doc, assistants: [extra], decor: [{ ...decor[0], label: 'Trône' }, decor[0]] }}
      />
    );
    fireEvent.change(screen.getByLabelText('choreo.stage_view'), { target: { value: '3d' } });
    expect(
      [...named.container.querySelectorAll('.choreo-stage-label')].map(e => e.textContent)
    ).toEqual(['Trône', 'Ana']);
    // Par-dessus la scène : après la dernière forme dessinée, sans tri par profondeur
    const drawn = [
      ...named.container.querySelectorAll('.choreo-stage-3d [data-part], .choreo-stage-label'),
    ].map(e => e.classList.contains('choreo-stage-label'));
    expect(drawn.slice(drawn.indexOf(true))).toEqual([true, true]);
    // À leur place (projection du domaine), et fixes au fil du temps
    const spots = () =>
      [...named.container.querySelectorAll('.choreo-stage-label')].map(e => [
        Number(e.getAttribute('x')),
        Number(e.getAttribute('y')),
      ]);
    const camera = orbitCamera(0, 12, fitDistance(sceneAt(doc, 0)));
    const expected = [
      projectPoint(camera, { x: 0, y: 200, z: 0 })!,
      projectPoint(camera, { x: 100, y: 50, z: 190 })!,
    ].map(p => [p.x, p.y]);
    expect(spots()).toEqual(expected);
    fireEvent.change(screen.getByLabelText('choreo.stage_time'), { target: { value: '1000' } });
    expect(spots()).toEqual(expected);
    named.unmount();

    const { container } = render(
      <ChoreographyStageView doc={{ ...doc, assistants: [extra], decor }} />
    );
    const place = () =>
      ['[data-part="extra"] circle', 'rect[data-part="decor"]']
        .map(q => container.querySelector(q)!.outerHTML)
        .join();
    const before = place();
    fireEvent.change(screen.getByLabelText('choreo.stage_time'), { target: { value: '1000' } });
    expect(place()).toBe(before);
  });
});
