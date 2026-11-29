/**
 * Motif de championnat cherché aussi dans le titre de l'épreuve (docs/adr/0047, amendée le
 * 2026-11-29, étape G4). En-têtes repris tels quels des fichiers réels anonymisés de l'extranet
 * (`Championnat="FFE"`, niveau dans `TitreLong`), sans les tireurs.
 */
import { describe, expect, it } from 'vitest';
import { parseCompetitionHeader } from '../../utils/fileParser/competitionHeader';
import { providedTemplates } from './presets/bpmTemplates';
import { championshipMatch, suggestTemplates } from './templateSelection';

/** En-tête réel « EH_M17-équipe » (demi-finale des championnats de France par équipes, épée) */
const EH_M17_TEAM = `<?xml version="1.0" encoding="ISO-8859-1"?>
<BaseCompetitionParEquipes Type="E" DateFichierXML="02.07.2026 10:37" DateFin="07.03.2026" DateDebut="07.03.2026" Date="07.03.2026" Annee="2025 - 2026" TitreLong="Epreuve National(e)  Demi-finale des championnats de France par équipe" Categorie="M17" Federation="FFE" Domaine="N" Sexe="M" Arme="E" ID="94131" Championnat="FFE"></BaseCompetitionParEquipes>`;
/** En-tête réel « FH_SEN-indiv » (épreuve du circuit national, fleuret) */
const FH_SEN = `<?xml version="1.0" encoding="ISO-8859-1"?>
<BaseCompetitionIndividuelle Type="I" DateFichierXML="02.07.2026 10:28" DateFin="24.01.2026" DateDebut="24.01.2026" Date="24.01.2026" Annee="2025 - 2026" TitreLong="Epreuve National(e) 3 " Categorie="SENIOR" Federation="FFE" Domaine="N" Sexe="M" Arme="F" ID="94367" Championnat="FFE"></BaseCompetitionIndividuelle>`;

const all = providedTemplates();
const headerOf = (xml: string) => {
  const h = parseCompetitionHeader(xml);
  if (!h) throw new Error('en-tête illisible');
  return h;
};

describe('motif de championnat : champ « Championnat », puis titre de l’épreuve', () => {
  it('championshipMatch lit le titre réel, mot entier, sans casse ni accents', () => {
    const title = headerOf(EH_M17_TEAM).federal.title;
    expect(championshipMatch('½ finale|1/2 finale|demi-finale', title)).toBe('demi-finale');
    expect(championshipMatch('N3|Nationale 3', headerOf(FH_SEN).federal.title)).toBeUndefined();
    // « ½ finale » reste « 1/2 finale » : une finale n'est pas une demi-finale
    expect(championshipMatch('½ finale', 'Finale des championnats de France')).toBeUndefined();
    expect(championshipMatch('½ finale', 'Demi-finale, ½ finale zone Est')).toBe('½ finale');
  });

  it('demi-finale par équipes : le modèle ½ finale passe en tête par le titre (fleuret, même en-tête)', () => {
    const h = headerOf(EH_M17_TEAM.replace('Arme="E"', 'Arme="F"'));
    const [best] = suggestTemplates(all, {
      weapon: h.fields.weapon!,
      category: h.fields.category,
      isTeamEvent: true,
      gender: h.fields.gender,
      federal: h.federal,
    });
    expect(best.template.id).toBe('ffe-2025-2026/fleuret-eq-m17-m20-demi-finale');
    expect(best.reasons[0]).toEqual({ criterion: 'championship', value: 'demi-finale' });
  });

  it('épreuve du circuit national (« Epreuve National(e) 3 ») : aucun championnat N3 reconnu', () => {
    const h = headerOf(FH_SEN);
    const list = suggestTemplates(all, {
      weapon: h.fields.weapon!,
      category: h.fields.category,
      isTeamEvent: false,
      gender: h.fields.gender,
      federal: h.federal,
    });
    expect(list.some(s => s.reasons.some(r => r.criterion === 'championship'))).toBe(false);
  });

  it('titre donné par le contexte (`title`) : prioritaire sur celui de l’en-tête', () => {
    const h = headerOf(FH_SEN);
    const [best] = suggestTemplates(all, {
      weapon: h.fields.weapon!,
      category: h.fields.category,
      isTeamEvent: false,
      gender: h.fields.gender,
      federal: h.federal,
      title: 'Championnat de France Nationale 3',
    });
    expect(best.reasons[0]).toEqual({ criterion: 'championship', value: 'Nationale 3' });
    expect(best.template.applies?.championship).toContain('N3');
  });
});
