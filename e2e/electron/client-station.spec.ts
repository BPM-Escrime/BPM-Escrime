import type { Page } from '@playwright/test';
import { test, expect, createCompetition, addFencers, launchApp, readyWindow } from './app';

/**
 * Poste client (#1982, docs/adr/0029, lot 4) : deux applications réelles. Le poste serveur
 * lance les poules, démarre la saisie distante en HTTPS et crée un compte assistant. Le poste
 * client s'y connecte par l'en-tête (empreinte du certificat confirmée), prend le bandeau du
 * mode client, ouvre l'épreuve du serveur et saisit un score de poule ; le poste serveur le voit.
 * Le tirage reste refusé au poste client.
 */
const TITLE = 'E2E Poste client';
const LOGIN = 'assistant-1';
const PASSWORD = 'mot-de-passe-assistant';

type Envelope<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } };

/** Opération du contrat appelée comme le fait l'écran (préload, api:invoke) */
async function call<T>(win: Page, name: string, input: Record<string, unknown>) {
  return (await win.evaluate(({ name, input }) => window.electronAPI.api.invoke(name, input), {
    name,
    input,
  })) as Envelope<T>;
}

async function api<T>(win: Page, name: string, input: Record<string, unknown>): Promise<T> {
  const env = await call<T>(win, name, input);
  if (!env.ok) throw new Error(`${name} : ${env.error.code} ${env.error.message}`);
  return env.data;
}

test('poste client : connexion au poste serveur, bandeau, saisie d’une poule', async ({
  win: server,
}, testInfo) => {
  test.setTimeout(240_000);
  // Port propre au processus de test (le serveur de dev occupe 8066)
  const remotePort = 19500 + (testInfo.workerIndex % 50) * 20;

  // ── Poste serveur : épreuve, poules, saisie distante en HTTPS, compte assistant ──
  await createCompetition(server, TITLE);
  await addFencers(server, 6);
  await server.getByRole('button', { name: /tout pointer/i }).click();
  await server.getByRole('button', { name: /pr[eé]parer les poules/i }).click();
  await server.getByRole('button', { name: /lancer les poules/i }).click();
  await expect(server.getByLabel(/contre .*, saisir le score/)).toHaveCount(30);

  const comps = await api<Array<{ id: string; title: string }>>(server, 'listCompetitions', {});
  const id = comps.find(c => c.title === TITLE)!.id;
  await server.evaluate(
    ({ cid, port }) => localStorage.setItem(`bellepoule-remote-port-${cid}`, String(port)),
    { cid: id, port: remotePort }
  );
  await server
    .getByRole('button', { name: /saisie distante/i })
    .first()
    .click();
  await expect(server.getByLabel(/activer https/i)).toBeChecked();
  await server.getByRole('button', { name: /d[eé]marrer la saisie distante/i }).click();
  await expect(
    server.getByRole('button', { name: /arr[eê]ter la saisie distante/i })
  ).toBeVisible();
  await api(server, 'createStationAccount', { login: LOGIN, password: PASSWORD });
  const fingerprint = await api<string>(server, 'getRemoteCertFingerprint', {});

  // ── Poste client : seconde application, connexion par l'en-tête ──
  const second = await launchApp();
  try {
    const client = await readyWindow(second.app);
    await expect(client.locator('header.header--client')).toHaveCount(0);
    await client.getByTitle('Se connecter à un poste serveur').click();
    // Annonce mDNS du poste serveur (lot 6) : trouvé sans saisir d'adresse. Multicast souvent
    // filtré sur les runners de CI : vérifié sur un poste
    if (!process.env.CI) {
      await client.getByRole('button', { name: 'Rechercher sur le réseau' }).click();
      await expect(
        client.getByRole('button', {
          name: new RegExp(`BPM - Escrime · .* · ${remotePort} — https://`),
        })
      ).toBeVisible();
    }
    await client.getByLabel('Adresse du poste serveur').fill(`https://127.0.0.1:${remotePort}`);
    await client.getByRole('button', { name: 'Vérifier le serveur' }).click();
    // Empreinte montrée au client : celle du poste serveur
    await expect(client.getByText(fingerprint)).toBeVisible();
    await client.getByLabel('L’empreinte est identique à celle du poste serveur').check();
    await client.getByLabel('Identifiant').fill(LOGIN);
    await client.getByLabel('Mot de passe').fill(PASSWORD);
    await client.getByRole('button', { name: 'Se connecter', exact: true }).click();

    // Bandeau du mode client (l'écran s'est rechargé sur les données du serveur)
    await expect(client.locator('header.header--client')).toBeVisible();
    await expect(client.locator('.client-banner')).toContainText(
      `Client · ${LOGIN} @ 127.0.0.1:${remotePort}`
    );

    // Couleur propre du bandeau (jeton --banner-client), en clair puis en sombre
    const bannerColor = () =>
      client.evaluate(() => getComputedStyle(document.querySelector('header')!).backgroundColor);
    expect(await bannerColor()).toBe('rgb(232, 240, 254)');
    await client.evaluate(() => document.body.classList.add('theme-dark'));
    expect(await bannerColor()).toBe('rgb(27, 42, 74)');
    await client.evaluate(() => document.body.classList.remove('theme-dark'));

    // Épreuve du serveur ouverte au poste client, poules comprises
    await client.getByText(TITLE).first().click();
    const cells = client.getByLabel(/contre .*, saisir le score/);
    await expect(cells).toHaveCount(30);

    // Score saisi au poste client
    const cell = cells.first();
    const match = (await cell.getAttribute('aria-label'))!.split(',')[0];
    await cell.click();
    const [a, b] = await client.getByRole('spinbutton').all();
    await a.fill('5');
    await b.fill('3');
    await client.getByRole('button', { name: /^valider$/i }).click();
    await expect(client.getByLabel(`${match} : victoire 5`)).toBeVisible();

    // Le poste serveur le voit (vue des poules), au journal au nom du compte
    await server
      .getByRole('button', { name: /^Poules/ })
      .first()
      .click();
    await expect(server.getByLabel(`${match} : victoire 5`)).toBeVisible();
    const events = await api<{ events: Array<{ type: string; source: string }> }>(
      server,
      'getCompetitionEvents',
      { competitionId: id, since: 0 }
    );
    expect(events.events.filter(e => e.type === 'ScoreRecorded')).toEqual([
      expect.objectContaining({ source: 'station' }),
    ]);

    // Tirage refusé au poste client (orchestration du poste serveur seulement)
    const denied = await call(client, 'generatePools', { competitionId: id });
    expect(denied).toMatchObject({ ok: false, error: { code: 'permission_denied' } });

    // Déconnexion : l'écran se recharge en poste seul, sans l'épreuve du serveur
    // Saisie rapide du match suivant, ouverte d'elle-même après la validation : refermée
    await client.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(client.locator('.modal-overlay')).toHaveCount(0);
    // Avis de mise à jour (coin supérieur droit) : il couvrirait le bandeau
    const update = client.locator('.update-notification');
    if (await update.isVisible()) await update.getByRole('button', { name: 'Fermer' }).click();
    await client.getByLabel('Se déconnecter du serveur').click();
    await expect(client.getByTitle('Se connecter à un poste serveur')).toBeVisible();
    await expect(client.locator('header.header--client')).toHaveCount(0);
    const local = await api<Array<{ title: string }>>(client, 'listCompetitions', {});
    expect(local.map(c => c.title)).not.toContain(TITLE);
  } finally {
    await second.close();
  }
});
