/**
 * /api/session : réglage du poste `developerMode` (Paramètres → Système, #2378) transmis à la
 * tablette d'arbitre (bouton « Match précédent »).
 */
import { describe, it, expect } from 'vitest';
import { developerModeEnabled } from './apiRoutes';

type Db = Parameters<typeof developerModeEnabled>[0]['db'];
const dbWith = (getSetting: () => unknown) => ({ settings: { getSetting } }) as unknown as Db;

describe('developerModeEnabled', () => {
  it('suit le réglage du poste', () => {
    expect(developerModeEnabled({ db: dbWith(() => true) })).toBe(true);
    expect(developerModeEnabled({ db: dbWith(() => false) })).toBe(false);
  });

  it('éteint par défaut (réglage absent ou illisible)', () => {
    expect(developerModeEnabled({ db: dbWith(() => undefined) })).toBe(false);
    expect(
      developerModeEnabled({
        db: dbWith(() => {
          throw new Error('base fermée');
        }),
      })
    ).toBe(false);
  });
});
