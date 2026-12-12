/**
 * Indisponibilités datées (#2700, docs/adr/0068) : fenêtres [début, fin[, présence des arbitres,
 * créneau d'arbitrage.
 */
import { describe, expect, it } from 'vitest';
import {
  absentReferees,
  intervalOf,
  isAvailable,
  localHhmm,
  localInstant,
  nextAvailableStart,
  presenceError,
  presenceOf,
  presenceWindows,
  slotDurationMs,
  windowError,
} from './availability';

const at = (hhmm: string) => `2026-12-12T${hhmm}:00.000Z`;
const t = (hhmm: string) => Date.parse(at(hhmm));
const MIN = 60_000;

describe('fenêtres [début, fin[', () => {
  it('bords ouverts : depuis l’ouverture, jusqu’à nouvel ordre ; fenêtre vide ou illisible ignorée', () => {
    expect(intervalOf({ start: null, end: at('12:00') })).toEqual({
      start: -Infinity,
      end: t('12:00'),
    });
    expect(intervalOf({ start: at('13:00'), end: null })).toEqual({
      start: t('13:00'),
      end: Infinity,
    });
    expect(intervalOf({ start: at('13:00'), end: at('13:00') })).toBeNull();
    expect(intervalOf({ start: 'demain', end: null })).toBeNull();
  });

  it('disponible sur [t1, t2[ : la fin d’une fenêtre et le début d’une autre ne coupent pas', () => {
    const ws = [{ start: at('15:00'), end: at('15:30') }];
    expect(isAvailable(ws, t('14:00'), t('15:00'))).toBe(true);
    expect(isAvailable(ws, t('15:30'), t('16:00'))).toBe(true);
    expect(isAvailable(ws, t('14:50'), t('15:10'))).toBe(false);
    expect(isAvailable(ws, t('15:10'), t('15:10'))).toBe(false);
    expect(isAvailable([], t('15:10'), t('18:00'))).toBe(true);
  });

  it('premier début libre pendant une durée ; jamais si la fenêtre n’a pas de fin', () => {
    const iv = [
      { start: t('09:00'), end: t('09:30') },
      { start: t('10:00'), end: t('10:15') },
    ];
    expect(nextAvailableStart(iv, t('08:00'), 30 * MIN)).toBe(t('08:00'));
    expect(nextAvailableStart(iv, t('08:45'), 30 * MIN)).toBe(t('09:30'));
    expect(nextAvailableStart(iv, t('09:30'), 45 * MIN)).toBe(t('10:15'));
    expect(nextAvailableStart([{ start: t('12:00'), end: Infinity }], t('11:45'), 30 * MIN)).toBe(
      Infinity
    );
  });
});

describe('contrôle d’une fenêtre', () => {
  const ok = { start: at('15:00'), end: at('15:30') };
  it('motif propre à la ressource', () => {
    expect(windowError({ resource: 'strip', reason: 'ceremony', strip: 2, ...ok }, 8)).toBeNull();
    expect(windowError({ resource: 'strip', reason: 'arrival', strip: 2, ...ok }, 8)).toBe(
      'reason'
    );
    expect(windowError({ resource: 'referee', reason: 'break', ...ok })).toBeNull();
    expect(windowError({ resource: 'referee', reason: 'warmup', ...ok })).toBe('reason');
  });
  it('motif fencing : calculé, jamais écrit (docs/adr/0071 §5, 0068 §1)', () => {
    expect(windowError({ resource: 'referee', reason: 'fencing', ...ok })).toBe('reason');
    expect(windowError({ resource: 'strip', reason: 'fencing', strip: 2, ...ok }, 8)).toBe(
      'reason'
    );
  });
  it('fin après le début, au moins un bord, piste de la salle', () => {
    expect(
      windowError({ resource: 'referee', reason: 'other', start: at('16:00'), end: at('15:00') })
    ).toBe('range');
    expect(windowError({ resource: 'referee', reason: 'other', start: null, end: null })).toBe(
      'unbounded'
    );
    expect(windowError({ resource: 'strip', reason: 'warmup', strip: 9, ...ok }, 8)).toBe('strip');
    expect(windowError({ resource: 'strip', reason: 'warmup', strip: 0, ...ok }, 8)).toBe('strip');
  });
});

describe('présence d’un arbitre', () => {
  it('arrivée et départ deviennent deux fenêtres, relues telles quelles', () => {
    const ws = presenceWindows(at('12:00'), at('17:00'));
    expect(ws).toEqual([
      { reason: 'arrival', start: null, end: at('12:00') },
      { reason: 'departure', start: at('17:00'), end: null },
    ]);
    expect(presenceOf(ws)).toEqual({ arrival: at('12:00'), departure: at('17:00') });
    expect(presenceWindows(null, null)).toEqual([]);
    expect(presenceOf([])).toEqual({ arrival: null, departure: null });
  });
  it('arrivée avant le départ', () => {
    expect(presenceError(at('12:00'), at('17:00'))).toBeNull();
    expect(presenceError(null, at('17:00'))).toBeNull();
    expect(presenceError(at('17:00'), at('17:00'))).toBe('range');
    expect(presenceError('midi', null)).toBe('range');
  });
});

describe('arbitres absents d’un créneau (RG-A04)', () => {
  const byRef = {
    tard: presenceWindows(at('12:00'), null),
    tot: presenceWindows(null, at('13:00')),
    pause: [{ start: at('12:30'), end: at('13:15') }],
    la: [],
  };
  it('pas arrivé au début, parti avant la fin estimée, en pause pendant le créneau', () => {
    expect([...absentReferees(byRef, t('11:00'), t('11:40'))]).toEqual(['tard']);
    expect([...absentReferees(byRef, t('12:20'), t('13:10'))].sort()).toEqual(['pause', 'tot']);
    expect([...absentReferees(byRef, t('13:20'), t('14:00'))]).toEqual(['tot']);
  });
  it('durée du créneau : matchs × durée unitaire', () => {
    expect(slotDurationMs(21, 4 * MIN)).toBe(84 * MIN);
    expect(slotDurationMs(-1, 4 * MIN)).toBe(0);
  });
});

describe('saisie « HH:MM » sur la date de la journée', () => {
  it('aller-retour dans le fuseau du poste ; saisie invalide refusée', () => {
    const iso = localInstant('2026-12-12', '12:05')!;
    expect(new Date(iso).getHours()).toBe(12);
    expect(new Date(iso).getDate()).toBe(12);
    expect(localHhmm(iso)).toBe('12:05');
    expect(localInstant('2026-12-12', '24:00')).toBeNull();
    expect(localInstant('12/12/2026', '10:00')).toBeNull();
    expect(localHhmm(null)).toBeNull();
    expect(localHhmm('midi')).toBeNull();
  });
});
