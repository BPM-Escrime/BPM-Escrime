import { test, expect } from './app';

// Outil autonome (#3033, ADR-0123) : profil vierge, ni épreuve ni club
test.describe('Chorégraphies (application Electron)', () => {
  test('ouvre l’outil depuis l’accueil et crée une chorégraphie', async ({ win }) => {
    await win
      .getByRole('button', { name: /chor[eé]graph|choreograph/i })
      .first()
      .click();
    await win.getByRole('button', { name: /nouvelle chor[eé]graphie|new choreography/i }).click();
    await expect(
      win.getByRole('button', { name: /sauvegarder|enregistrer|save/i }).first()
    ).toBeVisible();
  });

  test('ouvre l’outil depuis le menu natif', async ({ app, win }) => {
    await expect(
      win.getByRole('button', { name: /chor[eé]graph|choreograph/i }).first()
    ).toBeVisible();
    await app.evaluate(({ Menu }) => {
      const items = Menu.getApplicationMenu()!.items.flatMap(m => m.submenu?.items ?? []);
      items.find(i => /^(Chorégraphies|Choreographies)$/.test(i.label))!.click();
    });
    await expect(
      win.getByRole('button', { name: /nouvelle chor[eé]graphie|new choreography/i })
    ).toBeVisible();
  });
});
