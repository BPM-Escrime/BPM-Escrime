import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { test, expect, createCompetition, addFencers } from './app';

/**
 * Mode Club, import d'une compétition (#2902, ADR-0100) : un .bpm exporté par le logiciel est
 * choisi dans la fenêtre d'import (fichier de données par le contrat, sans chemin), l'aperçu liste
 * l'épreuve sans rien écrire. Les dialogues natifs sont remplacés dans le process principal.
 */
test('Mode Club : aperçu d’un .bpm de compétition dans la fenêtre d’import', async ({
  app,
  win,
}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-e2e-club-import-'));
  const bpm = path.join(dir, 'epreuve.bpm');
  await app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath: target })) as never;
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [target] })) as never;
  }, bpm);

  await createCompetition(win, 'E2E Import club');
  await addFencers(win, 3);
  await win.getByRole('button', { name: /revenir à la liste des comp/i }).click();
  const card = win.locator('.competition-card', { hasText: 'E2E Import club' }).first();
  await card.getByRole('button', { name: 'Exporter (.bpm)' }).click();
  await expect(win.getByText('Compétition exportée')).toBeVisible();

  await win.getByRole('button', { name: "Ouvrir l'espace Club" }).click();
  await win.getByPlaceholder("Cercle d'escrime").fill('Cercle E2E');
  await win.getByRole('button', { name: 'Créer le club' }).click();
  await win.getByRole('button', { name: 'Statistiques', exact: true }).click();
  await win.getByRole('button', { name: 'Importer une compétition' }).click();
  const dialogBox = win.getByRole('dialog', { name: 'Importer une compétition (.bpm)' });
  await expect(dialogBox).toBeVisible();
  await dialogBox.getByRole('button', { name: 'Choisir un fichier .bpm' }).click();
  await expect(dialogBox.getByText('E2E Import club')).toBeVisible();
  // Aucun combat dans cette épreuve : rien à importer
  await expect(dialogBox.getByRole('button', { name: /^Importer \(/ })).toBeDisabled();
  fs.rmSync(dir, { recursive: true, force: true });
});
