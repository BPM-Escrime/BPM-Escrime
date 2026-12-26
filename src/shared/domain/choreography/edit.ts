/**
 * BPM - Escrime - Modifications d'un document chorégraphie (docs/adr/0027) : fonctions pures,
 * le document reçu n'est jamais modifié.
 * Licensed under GPL-3.0
 */
import {
  CHOREOGRAPHY_SCHEMA_VERSION,
  type Choreography,
  type ChoreographyDiscipline,
  type ChoreographyMove,
  type ChoreographySequence,
  type SequenceType,
} from './choreography.types';

export function emptyChoreography(
  title: string,
  discipline: ChoreographyDiscipline = 'laserChoreography'
): Choreography {
  return {
    schemaVersion: CHOREOGRAPHY_SCHEMA_VERSION,
    discipline,
    title,
    plot: '',
    club: '',
    duration: '',
    opposition: '',
    ensemble: false,
    fighters: [],
    assistants: [],
    sequences: [],
  };
}

export function emptyMove(fighterId: number): ChoreographyMove {
  return {
    fighterId,
    rightHand: { technique: '', zone: '', target: 0 },
    leftHand: { technique: '', zone: '', target: 0 },
    footwork: '',
    force: '',
    comment: '',
  };
}

export function addFighter(doc: Choreography): Choreography {
  const id = doc.fighters.reduce((max, f) => Math.max(max, f.id), 0) + 1;
  const fighter = {
    id,
    lastName: '',
    firstName: '',
    license: '',
    captain: doc.fighters.length === 0,
  };
  return { ...doc, fighters: [...doc.fighters, fighter] };
}

/** Retire le combattant, ses mouvements et les cibles qui le visaient */
export function removeFighter(doc: Choreography, id: number): Choreography {
  const clean = (m: ChoreographyMove): ChoreographyMove => ({
    ...m,
    rightHand: m.rightHand.target === id ? { ...m.rightHand, target: 0 } : m.rightHand,
    leftHand: m.leftHand.target === id ? { ...m.leftHand, target: 0 } : m.leftHand,
  });
  return {
    ...doc,
    fighters: doc.fighters.filter(f => f.id !== id),
    sequences: doc.sequences.map(s => ({
      ...s,
      actions: s.actions.map(a => ({
        ...a,
        moves: a.moves.filter(m => m.fighterId !== id).map(clean),
      })),
    })),
  };
}

export function addSequence(doc: Choreography, type: SequenceType): Choreography {
  return { ...doc, sequences: [...doc.sequences, { type, description: '', actions: [] }] };
}

export function addAction(sequence: ChoreographySequence): ChoreographySequence {
  return { ...sequence, actions: [...sequence.actions, { moves: [] }] };
}

/** Mouvement d'un combattant dans une action ; vide s'il n'est pas encore saisi */
export function moveOf(
  sequence: ChoreographySequence,
  action: number,
  fighterId: number
): ChoreographyMove {
  return (
    sequence.actions[action]?.moves.find(m => m.fighterId === fighterId) ?? emptyMove(fighterId)
  );
}

export function setMove(
  sequence: ChoreographySequence,
  action: number,
  move: ChoreographyMove
): ChoreographySequence {
  return {
    ...sequence,
    actions: sequence.actions.map((a, i) =>
      i !== action
        ? a
        : { ...a, moves: [...a.moves.filter(m => m.fighterId !== move.fighterId), move] }
    ),
  };
}

/** Échange l'élément `index` avec son voisin ; hors bornes : liste inchangée */
export function shifted<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const to = index + delta;
  const out = [...list];
  if (index < 0 || index >= out.length || to < 0 || to >= out.length) return out;
  [out[index], out[to]] = [out[to], out[index]];
  return out;
}

const MAX_BEAT_MS = 3_600_000;

/**
 * Durées battues à la répétition (docs/adr/0123) : `marks` sont les instants des frappes, la
 * première ouvre la première action, chaque suivante ferme une action. Les actions non battues
 * gardent leur durée.
 */
export function beatDurations(doc: Choreography, marks: readonly number[]): Choreography {
  let index = 0;
  return {
    ...doc,
    sequences: doc.sequences.map(sequence => ({
      ...sequence,
      actions: sequence.actions.map(action => {
        const i = index++;
        if (i + 1 >= marks.length) return action;
        const durationMs = Math.min(MAX_BEAT_MS, Math.max(0, Math.round(marks[i + 1] - marks[i])));
        return { ...action, durationMs };
      }),
    })),
  };
}
