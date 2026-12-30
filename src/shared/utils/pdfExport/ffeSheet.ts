/**
 * BPM - Escrime - Feuilles d'escrime artistique au modèle FFE (docs/adr/0027 § 6) : fiche technique
 * de performance (règlement M17 § 5.12) et « Rédaction des combats » : une ligne par action, pour
 * chaque combattant Offensive, Cible, Défensive, Action de jambe, avec une vignette vue de dessus.
 * Mise en page seule : les places viennent de `sceneAt`.
 * Licensed under GPL-3.0
 */
import {
  choreCategoryOf,
  FFE_ATTACK_LABELS,
  FFE_HEIGHT_LABELS,
  fighterColor,
  suitColor,
  isDefensive,
  moveOf,
  type Choreography,
  type ChoreographyFighter,
  type ChoreographyMove,
  type ChoreographySequence,
  type HandMove,
  type WeaponKind,
} from '../../domain/choreography';
import {
  DEFAULT_STAGE,
  keyInstant,
  sceneAt,
  stageSetting,
  timeline,
  quillons,
  WEAPON_STYLES,
  type Vec3,
} from '../../domain/choreography/scene';
import { escHtml as esc } from './bookToc';
import { pdfT, uiT } from './core';

export const FFE_CSS = `
  .ffe-fiche td { border: 0.2mm solid var(--border); height: 9mm; width: 25%; }
  .ffe-fiche b { display: block; color: var(--navy); font-size: 8pt; }
  .ffe-sheet th, .ffe-sheet td { border: 0.2mm solid var(--border); font-size: 8pt; padding: 1mm; }
  .ffe-arrow { text-align: center; font-size: 13pt; width: 7mm; }
  .ffe-thumb { width: 26mm; }
  .ffe-thumb svg { width: 100%; height: 18mm; }
`;

const weaponLabel = (k: WeaponKind): string =>
  ({
    none: '',
    saber: pdfT('choreo_weapon_saber', 'Sabre'),
    staffSaber: pdfT('choreo_weapon_staffSaber', 'Sabre double'),
    sword: pdfT('choreo_weapon_sword', 'Épée'),
    dagger: pdfT('choreo_weapon_dagger', 'Dague'),
    staff: pdfT('choreo_weapon_staff', 'Bâton'),
    other: pdfT('choreo_weapon_other', 'Autre'),
  })[k];

const formatLabel = (doc: Choreography): string => {
  const category = choreCategoryOf(doc.fighters.length, doc.ensemble);
  return {
    none: '',
    kata: pdfT('choreo_format_solo', 'Solo'),
    duel: pdfT('choreo_format_duel', 'Duel'),
    battle: pdfT('choreo_format_battle', 'Bataille'),
    ensemble: pdfT('choreo_format_ensemble', 'Ensemble'),
  }[category];
};

/** Mouvement imposé : marque et référence (forme · brique · passe), pour les deux feuilles */
export function imposedMark(move: ChoreographyMove): string {
  if (!move.imposed) return '';
  const { form, brick, pass } = move.imposed;
  const reference = [form, brick, pass].filter(Boolean).join(' · ');
  return `<div class="choreo-imposed">★ ${esc(pdfT('choreo_imposed', 'Imposé'))}${
    reference ? ` : ${esc(reference)}` : ''
  }</div>`;
}

/** Fiche technique : les cases que le document ne porte pas restent à remplir à la main */
export function ffeCover(doc: Choreography, name: (f: ChoreographyFighter) => string): string {
  const box = (label: string, value = ''): string => `<td><b>${esc(label)}</b>${esc(value)}</td>`;
  const weapons = [
    ...new Set(
      doc.fighters
        .flatMap(f => (f.weapons ? [f.weapons.right, f.weapons.left] : []))
        .map(weaponLabel)
    ),
  ].filter(Boolean);
  const captain = doc.fighters.find(f => f.captain);
  const rows = [
    [
      box(pdfT('choreo_league', 'Ligue')),
      box(pdfT('choreo_type', 'Type (liste des armes)'), weapons.join(', ')),
      box(uiT('choreo.title', 'Titre'), doc.title),
      box(
        uiT('choreo.fighters', 'Combattants'),
        doc.fighters.map(f => `${name(f)} ${f.license}`.trim()).join(' · ')
      ),
    ],
    [
      box(uiT('choreo.club', 'Club'), doc.club),
      box(pdfT('choreo_format', 'Format de performance'), formatLabel(doc)),
      box(uiT('choreo.captain', 'Capitaine'), captain ? name(captain) : ''),
      box(pdfT('choreo_contact', 'Téléphone, courriel')),
    ],
    [
      box(
        pdfT('choreo_decor', 'Décors, ambiance lumineuse'),
        (doc.decor ?? [])
          .map(d => d.label)
          .filter(Boolean)
          .join(', ')
      ),
      box(pdfT('choreo_music', 'Musique')),
      box(
        uiT('choreo.assistants', 'Assistants plateau'),
        doc.assistants.map(a => `${a.firstName} ${a.lastName}`.trim()).join(' · ')
      ),
      box(pdfT('choreo_presenter', 'Présentateur')),
    ],
  ];
  return `<h2>${esc(pdfT('choreo_sheet_title', 'Fiche technique de performance'))}</h2>
  <table class="ffe-fiche"><tbody>${rows.map(r => `<tr>${r.join('')}</tr>`).join('')}</tbody></table>`;
}

/** Vue de dessus au milieu d'une action */
export function thumb(doc: Choreography, ms: number): string {
  const { widthCm: w, depthCm: d, floor = 'none', backdrop } = doc.stage ?? DEFAULT_STAGE;
  const figures = sceneAt(doc, ms)
    .map(p => {
      const color = suitColor(doc.fighters, p.fighterId)!;
      const head = p.skeleton.head;
      const stroke = (x1: Vec3, x2: Vec3, width: number, color: string) =>
        `<line x1="${x1.x}" y1="${-x1.y}" x2="${x2.x}" y2="${-x2.y}" stroke="${color}" stroke-width="${width}"/>`;
      const blades = p.blades
        .map(b => {
          const { width, guard, quillon } = WEAPON_STYLES[b.kind];
          const ink = (b.hand === 'right' ? p.look?.bladeRight : p.look?.bladeLeft) ?? '#000';
          const blade = stroke(b.base, b.tip, width * 4.5, ink);
          if (b.rear) return blade;
          const bar = quillon ? stroke(...quillons(b.base, b.tip, quillon * 2), 8, ink) : '';
          const cup = guard
            ? `<rect class="guard" x="${b.base.x - guard * 2}" y="${-b.base.y - guard * 2}" width="${guard * 4}" height="${guard * 4}" rx="${guard * 2}" fill="${ink}"/>`
            : '';
          return blade + bar + cup;
        })
        .join('');
      return `${blades}<circle cx="${head.x}" cy="${-head.y}" r="28" fill="${p.look?.mask ?? color}"/>
        <text x="${head.x}" y="${-head.y + 13}" text-anchor="middle" font-size="38" fill="#fff">${p.fighterId}</text>`;
    })
    .join('');
  const { decor, extras } = stageSetting(doc);
  const setting =
    decor
      .map(
        item =>
          `<rect class="decor" x="${item.xCm - item.widthCm / 2}" y="${-item.yCm - item.depthCm / 2}" width="${item.widthCm}" height="${item.depthCm}" fill="#eee" stroke="#666" stroke-width="4"/>`
      )
      .join('') +
    extras
      .map(e => `<circle class="extra" cx="${e.at.xCm}" cy="${-e.at.yCm}" r="22" fill="#888"/>`)
      .join('');
  const mood = backdrop ? ` style="background:${backdrop}"` : '';
  return `<svg viewBox="${-w / 2} ${-d / 2} ${w} ${d}"${mood}><rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" fill="${floor}" stroke="#999" stroke-width="4"/>${setting}${figures}</svg>`;
}

/** Réplique en bulle sous les gestes du combattant */
export function speechBox(m: ChoreographyMove): string {
  return m.speech ? `<div class="choreo-speech">« ${esc(m.speech)} »</div>` : '';
}

export function ffeSequenceTable(
  doc: Choreography,
  sequence: ChoreographySequence,
  index: number,
  name: (f: ChoreographyFighter) => string
): string {
  const duel = doc.fighters.length === 2;
  const steps = timeline(doc).filter(s => s.sequence === index);
  const columns = [
    pdfT('choreo_offensive', 'Offensive'),
    pdfT('choreo_target', 'Cible'),
    pdfT('choreo_defensive', 'Défensive'),
    pdfT('choreo_footwork', 'Action de jambe'),
  ];
  const gap = '<th class="ffe-arrow"></th>';
  const head = doc.fighters
    .map(
      f =>
        `<th colspan="4" style="background:${fighterColor(doc.fighters, f.id)!.main}">${esc(name(f))}</th>`
    )
    .join(duel ? gap : '');
  const sub = doc.fighters
    .map(() => columns.map(c => `<th>${esc(c)}</th>`).join(''))
    .join(duel ? gap : '');

  const rows = sequence.actions.map((_, a) => {
    const moves = doc.fighters.map(f => moveOf(sequence, a, f.id));
    const cells = moves.map(m => {
      const hands: HandMove[] = [m.rightHand, m.leftHand].filter(h => h.technique || h.zone);
      const text = (list: HandMove[], pick: (h: HandMove) => string): string =>
        list.map(pick).filter(Boolean).map(esc).join(' + ');
      const defence = hands.filter(h => isDefensive(h.technique));
      const offence = hands.filter(h => !defence.includes(h));
      return {
        offensive: offence.length > 0,
        html: [
          [m.attack && esc(FFE_ATTACK_LABELS[m.attack]), text(offence, h => h.technique)]
            .filter(Boolean)
            .join(' · '),
          // À plus de deux, qui est visé n'est pas évident
          text(hands, h => {
            const target = duel ? undefined : doc.fighters.find(f => f.id === h.target);
            return [h.zone, target && `→ ${name(target)}`].filter(Boolean).join(' ');
          }),
          [
            text(defence, h => h.technique),
            m.line,
            m.lineHeight && esc(FFE_HEIGHT_LABELS[m.lineHeight]),
          ]
            .filter(Boolean)
            .join(' · '),
          esc(m.footwork),
        ]
          .map((v, i) => {
            const note =
              i !== 3
                ? ''
                : `${m.comment ? `<div><i>${esc(m.comment)}</i></div>` : ''}${speechBox(m)}`;
            // La case d'une cible porte la couleur du combattant visé
            const aimed = i === 1 && !duel ? hands.find(h => h.target)?.target : undefined;
            const c = aimed ? fighterColor(doc.fighters, aimed) : undefined;
            const style = c ? ` style="background:${c.soft};color:${c.text}"` : '';
            return `<td${style}>${i === 0 ? imposedMark(m) : ''}${v}${note}</td>`;
          })
          .join(''),
      };
    });
    let line = cells.map(c => c.html).join('');
    if (duel) {
      const [one, two] = cells.map(c => c.offensive);
      const arrow = one === two ? '' : one ? '→' : '←';
      line = `${cells[0].html}<td class="ffe-arrow">${arrow}</td>${cells[1].html}`;
    }
    const step = steps[a];
    return `<tr><td class="choreo-num">${a + 1}</td><td class="ffe-thumb">${thumb(
      doc,
      keyInstant(doc, step)
    )}</td>${line}</tr>`;
  });

  return `<table class="ffe-sheet"><thead><tr><th rowspan="2">#</th><th rowspan="2"></th>${head}</tr>
  <tr>${sub}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}
