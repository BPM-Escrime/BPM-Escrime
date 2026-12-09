import type { ElectronApplication, Page } from '@playwright/test';
import { test, expect, createCompetition, addFencers } from './app';

// Multi-écrans (ADR-0061) : une compétition se détache dans sa fenêtre, puis se rattache
test.describe('Fenêtre de compétition détachée (application Electron)', () => {
  const tab = (win: Page, title: string) => win.locator('.tabs-container .tab', { hasText: title });

  test('détacher, rattacher, puis fermer la fenêtre', async ({ app, win }) => {
    await createCompetition(win, 'E2E Détachée');

    // Détacher : nouvelle fenêtre sur l'épreuve seule, onglet retiré de la principale
    const [detached] = await Promise.all([
      app.waitForEvent('window'),
      tab(win, 'E2E Détachée').getByRole('button', { name: 'Détacher dans une fenêtre' }).click(),
    ]);
    expect(detached.url()).toContain('#detached=');
    await expect(detached.getByRole('heading', { name: 'Appel' })).toBeVisible();
    await expect(detached.locator('.detached-bar')).toContainText('E2E Détachée');
    await expect(detached.locator('.tabs-container')).toHaveCount(0);
    // Ni accueil ni en-tête général : la compétition seule
    await expect(detached.locator('.competition-card')).toHaveCount(0);
    await expect(detached.getByRole('button', { name: /nouvelle comp[eé]tition/i })).toHaveCount(0);
    await expect(
      detached.getByRole('button', { name: /revenir à la liste des comp/i })
    ).toHaveCount(0);
    // Ni palette (Ctrl+K) ni création d'épreuve : la fenêtre ne montre jamais une autre épreuve
    await detached.keyboard.press('Control+k');
    await detached.waitForTimeout(300);
    await expect(detached.locator('.command-palette')).toHaveCount(0);
    await expect(tab(win, 'E2E Détachée')).toHaveCount(0);

    // Rattacher : la fenêtre se ferme, l'onglet revient
    await Promise.all([
      detached.waitForEvent('close'),
      detached.getByRole('button', { name: 'Rattacher à la fenêtre principale' }).click(),
    ]);
    await expect(tab(win, 'E2E Détachée')).toHaveCount(1);
    await expect(win.getByRole('heading', { name: 'Appel' })).toBeVisible();

    // Fermer la fenêtre détachée = fermer l'épreuve : pas d'onglet rendu
    const [again] = await Promise.all([
      app.waitForEvent('window'),
      tab(win, 'E2E Détachée').getByRole('button', { name: 'Détacher dans une fenêtre' }).click(),
    ]);
    await expect(again.getByRole('heading', { name: 'Appel' })).toBeVisible();
    await again.close();
    await win.waitForTimeout(1500);
    await expect(tab(win, 'E2E Détachée')).toHaveCount(0);
    await expect(app.windows().filter(w => w.url().includes('#detached='))).toHaveLength(0);
  });

  // Croix de la fenêtre = croix de l'onglet (confirmation si modifiée) ; place rendue (ADR-0061)
  test('épreuve modifiée : confirmation à la croix, puis place de la fenêtre rendue', async ({
    app,
    win,
  }) => {
    await createCompetition(win, 'E2E Modifiée');
    await addFencers(win, 1);
    await expect(tab(win, 'E2E Modifiée').locator('.app-tab-bar-2')).toBeVisible();

    const detach = async () => {
      const [w] = await Promise.all([
        app.waitForEvent('window'),
        tab(win, 'E2E Modifiée').getByRole('button', { name: 'Détacher dans une fenêtre' }).click(),
      ]);
      await expect(w.getByRole('heading', { name: 'E2E Modifiée', level: 1 })).toBeVisible();
      return w;
    };
    const detached = await detach();
    expect(detached.url()).toContain('&dirty=1');

    // Place choisie par l'utilisateur, dans la zone de travail de l'écran
    const wanted = await app.evaluate(({ BrowserWindow, screen }) => {
      const child = BrowserWindow.getAllWindows().find(w =>
        w.webContents.getURL().includes('#detached=')
      )!;
      const wa = screen.getPrimaryDisplay().workArea;
      const bounds = { x: wa.x + 7, y: wa.y + 11, width: wa.width - 20, height: wa.height - 30 };
      child.setBounds(bounds);
      return child.getBounds();
    });

    // Croix de la fenêtre (fermeture par le système) : même question que la croix de l'onglet
    const closeChild = (a: ElectronApplication) =>
      a.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()
          .find(w => w.webContents.getURL().includes('#detached='))
          ?.close()
      );
    const dialog = detached.getByRole('dialog');
    await closeChild(app);
    await expect(dialog).toContainText('Des modifications ne sont pas sauvegardées');
    await dialog.getByRole('button', { name: 'Annuler' }).click();
    await detached.waitForTimeout(300);
    expect(detached.isClosed()).toBe(false);

    await closeChild(app);
    await Promise.all([
      detached.waitForEvent('close'),
      dialog.getByRole('button', { name: 'OK' }).click(),
    ]);
    await win.waitForTimeout(1500);
    await expect(tab(win, 'E2E Modifiée')).toHaveCount(0);

    // Rouverte depuis l'accueil puis détachée : la fenêtre reprend sa place
    await win.locator('.competition-card', { hasText: 'E2E Modifiée' }).first().click();
    await expect(tab(win, 'E2E Modifiée')).toHaveCount(1);
    const again = await detach();
    const bounds = await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()
        .find(w => w.webContents.getURL().includes('#detached='))!
        .getBounds()
    );
    expect(bounds).toEqual(wanted);
    await closeChild(app);
    await Promise.all([
      again.waitForEvent('close'),
      again.getByRole('dialog').getByRole('button', { name: 'OK' }).click(),
    ]);
  });
});
