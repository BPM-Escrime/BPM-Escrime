import type { Page } from '@playwright/test';
import { test, expect, createCompetition } from './app';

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
});
