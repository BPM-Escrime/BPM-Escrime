/**
 * /api/session du serveur d'entraînement : réglage du poste `salveAnimation`
 * (Paramètres → Club / Entraînement) transmis à la tablette et à l'écran d'arène.
 */
import { describe, it, expect } from 'vitest';
import { salveAnimationEnabled } from './apiRoutes';

type Db = Parameters<typeof salveAnimationEnabled>[0]['db'];
const dbWith = (getSetting: () => unknown) => ({ settings: { getSetting } }) as unknown as Db;

describe('salveAnimationEnabled', () => {
  it('suit le réglage du poste', () => {
    expect(salveAnimationEnabled({ db: dbWith(() => true) })).toBe(true);
    expect(salveAnimationEnabled({ db: dbWith(() => false) })).toBe(false);
  });

  it('réglage illisible : animation gardée', () => {
    expect(
      salveAnimationEnabled({
        db: dbWith(() => {
          throw new Error('base fermée');
        }),
      })
    ).toBe(true);
  });
});
