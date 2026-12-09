import type { Page } from '@playwright/test';
import { test, expect, createCompetition } from './app';

/**
 * Date de naissance du tireur (champ des fichiers FFF) : préremplie dans la fiche de l'appel,
 * modifiée, puis relue par le contrat au même jour (pas de veille à l'est de Greenwich).
 */
const TITLE = 'E2E Naissance';

type Envelope = { ok: boolean; data?: unknown; error?: { message: string } };

async function api<T>(win: Page, name: string, input: Record<string, unknown>): Promise<T> {
  const env = (await win.evaluate(([n, i]) => window.electronAPI.api.invoke(n, i), [
    name,
    input,
  ] as const)) as Envelope;
  if (!env.ok) throw new Error(`${name} : ${env.error?.message}`);
  return env.data as T;
}

test('date de naissance : préremplie, modifiée dans la fiche, relue au même jour', async ({
  win,
}) => {
  await createCompetition(win, TITLE);
  const comps = await api<Array<{ id: string; title: string }>>(win, 'listCompetitions', {});
  const competitionId = comps.find(c => c.title === TITLE)!.id;
  await api(win, 'registerFencers', {
    competitionId,
    fencers: [
      { lastName: 'DUPONT', firstName: 'Jean', birthDate: '2001-04-05', license: '123456' },
    ],
  });
  await win.getByRole('button', { name: /revenir à la liste des comp/i }).click();
  await win.locator('.competition-card', { hasText: TITLE }).click();

  await win
    .locator('tr', { hasText: 'DUPONT' })
    .getByRole('button', { name: /modifier/i })
    .first()
    .click();
  const birth = win.getByLabel('Date de naissance');
  await expect(birth).toHaveValue('2001-04-05');
  await birth.fill('2002-12-31');
  await expect(birth).toHaveValue('2002-12-31');
  // Capture de la fiche (test-results), jointe au rapport
  const shot = test.info().outputPath('fiche-tireur.png');
  await win.screenshot({ path: shot });
  await test.info().attach('fiche-tireur', { path: shot, contentType: 'image/png' });
  await win.getByRole('button', { name: /enregistrer/i }).click();

  const fencers = await api<Array<{ lastName: string; birthDate: string | null }>>(
    win,
    'listFencers',
    { competitionId }
  );
  expect(fencers.find(f => f.lastName === 'DUPONT')?.birthDate).toMatch(/^2002-12-31/);
});
