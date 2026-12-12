import type { Page } from '@playwright/test';
import { test, expect, createCompetition, addFencers, launchApp, readyWindow } from './app';

/**
 * Poste client (#1982, docs/adr/0029) : deux applications réelles. Le poste serveur lance les
 * poules, puis, dans Paramètres → Mode Client-Serveur, active le mode serveur (HTTPS) et crée un
 * compte assistant. Le poste client s'y connecte par l'en-tête (empreinte du certificat, lue en
 * infobulle de l'adresse sur le poste serveur, confirmée), prend le bandeau du mode client, ouvre
 * l'épreuve du serveur, en change vite d'onglet, et saisit un score de poule : il le voit, le
 * poste serveur aussi (#2727). Le tirage reste refusé au poste client.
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
  app: serverApp,
  win: server,
}, testInfo) => {
  test.setTimeout(240_000);
  // Port propre au processus de test (8065 peut être pris sur le poste de développement)
  const stationPort = 19500 + (testInfo.workerIndex % 50) * 20;

  // ── Poste serveur : épreuve, poules, mode serveur en HTTPS, compte assistant ──
  await createCompetition(server, TITLE);
  await addFencers(server, 6);
  await server.getByRole('button', { name: /tout pointer/i }).click();
  await server.getByRole('button', { name: /pr[eé]parer les poules/i }).click();
  await server.getByRole('button', { name: /lancer les poules/i }).click();
  await expect(server.getByLabel(/contre .*, saisir le score/)).toHaveCount(30);

  const comps = await api<Array<{ id: string; title: string }>>(server, 'listCompetitions', {});
  const id = comps.find(c => c.title === TITLE)!.id;

  // Paramètres → Mode Client-Serveur : désactivé par défaut, port 8065 proposé
  await server.getByRole('button', { name: 'Paramètres' }).first().click();
  await server.locator('.settings-nav-item', { hasText: 'Mode Client-Serveur' }).click();
  const port = server.getByLabel('Port', { exact: true });
  await expect(port).toHaveValue('8065');
  await expect(server.getByText('Arrêté.')).toBeVisible();
  await expect(server.getByLabel('HTTPS (recommandé)')).toBeChecked();
  await port.fill(String(stationPort));
  await port.blur();
  // Case pilotée par l'état du serveur : cochée une fois le serveur démarré
  await server.getByLabel('Activer le mode serveur', { exact: true }).click();
  const address = server.locator('.station-server-url');
  await expect(address).toHaveText(new RegExp(`^https://[\\d.]+:${stationPort}$`));
  // Empreinte du certificat en infobulle de l'adresse
  await address.hover();
  const tooltip = (await address.getAttribute('data-tooltip')) ?? '';
  const fingerprint = tooltip.split(': ').pop()!;
  expect(fingerprint).toBe(await api<string>(server, 'getRemoteCertFingerprint', {}));
  // Compte déclaré une fois, pour toutes les épreuves du poste
  await server.getByLabel('Identifiant').fill(LOGIN);
  await server.getByLabel('Mot de passe · 8 car. min.').fill(PASSWORD);
  await server.getByRole('button', { name: 'Créer le compte' }).click();
  await expect(server.getByText('Toutes les épreuves', { exact: true })).toBeVisible();
  // Réglages appliqués aussitôt : fermer les paramètres ne les annule pas
  await server.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(server.locator('.modal-overlay')).toHaveCount(0);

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
          name: new RegExp(`BPM - Escrime · .* · ${stationPort} — https://`),
        })
      ).toBeVisible();
    }
    await client.getByLabel('Adresse du poste serveur').fill(`https://127.0.0.1:${stationPort}`);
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
      `Client · ${LOGIN} @ 127.0.0.1:${stationPort}`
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
    // Navigation rapide : un écran d'épreuve ouvre une quinzaine d'abonnements et une trentaine de
    // requêtes. Ni abonnement refusé (score saisi jamais relu), ni poste client coupé par le
    // seau à jetons du serveur (#2727)
    for (let i = 0; i < 3; i++) {
      for (const tab of ['Appel', 'Classement', 'Poules']) {
        await client
          .getByRole('button', { name: new RegExp(`^${tab}`) })
          .first()
          .click();
      }
      await client.getByRole('button', { name: /revenir à la liste des comp/i }).click();
      await client.getByText(TITLE).first().click();
    }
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

    // Croix du poste serveur avec un poste client connecté : confirmation listant la session,
    // « Annuler » garde l'application et la connexion (#2483). Boîte native remplacée par une
    // réponse enregistrée (elle bloquerait le test)
    await serverApp.evaluate(({ dialog }) => {
      const asked: unknown[] = [];
      (globalThis as { asked?: unknown[] }).asked = asked;
      dialog.showMessageBox = (async (...args: unknown[]) => {
        asked.push(args[args.length - 1]);
        return { response: 0, checkboxChecked: false };
      }) as typeof dialog.showMessageBox;
    });
    await serverApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()
        .find(w => w.isVisible())
        ?.close();
    });
    const asked = await serverApp.evaluate(
      () => (globalThis as { asked?: Array<Record<string, unknown>> }).asked ?? []
    );
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatchObject({
      message: expect.stringContaining('1 poste(s) client(s)'),
      detail: expect.stringContaining(`${LOGIN} — 127.0.0.1 — connecté à`),
      buttons: ['Annuler', 'Fermer quand même'],
      cancelId: 0,
      defaultId: 0,
    });
    expect(
      await serverApp.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
    ).toBeGreaterThan(0);
    await expect(server.getByRole('button', { name: /^Poules/ }).first()).toBeVisible();
    await expect(client.locator('header.header--client')).toBeVisible();
    // Fin du test : la fermeture du poste serveur ne doit plus attendre de réponse
    await serverApp.evaluate(({ dialog }) => {
      dialog.showMessageBox = (async () => ({
        response: 1,
        checkboxChecked: false,
      })) as typeof dialog.showMessageBox;
    });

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
