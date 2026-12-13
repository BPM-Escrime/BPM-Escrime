import { describe, it, expect } from 'vitest';
import { bookCoverLines } from './bookCover';

describe('bookCoverLines (page de garde du dossier)', () => {
  it('date, lieu, organisateur et horaires de l’épreuve', () => {
    const lines = bookCoverLines({
      date: new Date('2026-12-12T00:00:00.000Z'),
      location: 'Nantes',
      organizer: 'NEC',
      settings: { schedule: { checkIn: '14:00', scratch: '14:15', start: '14:30' } } as never,
    });
    expect(lines).toEqual([
      { label: 'Date', value: 'Samedi 12 décembre 2026' },
      { label: 'Lieu', value: 'Nantes' },
      { label: 'Organisateur', value: 'NEC' },
      { label: "Heure d'appel", value: '14:00' },
      { label: 'Heure de scratch', value: '14:15' },
      { label: 'Heure de début', value: '14:30' },
    ]);
  });

  it('informations absentes omises ; heure héritée lue sur le champ daté', () => {
    const lines = bookCoverLines({
      date: new Date('2026-12-12T00:00:00.000Z'),
      organizer: '  ',
      checkInTime: new Date(2026, 11, 12, 9, 5),
    });
    expect(lines.map(l => l.label)).toEqual(['Date', "Heure d'appel"]);
    expect(lines[1].value).toBe('09:05');
    expect(bookCoverLines(undefined)).toEqual([]);
  });
});
