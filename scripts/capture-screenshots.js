#!/usr/bin/env node
/**
 * Captures d'écran de la documentation (docs/SCREENSHOTS.md).
 *
 * Lance l'application Electron (dist/ doit être construit : npm run build) avec
 * un profil vierge, crée une compétition de démonstration puis photographie
 * chaque menu dans docs/screenshots/.
 *
 * Usage : npm run docs:screenshots
 * Linux sans écran : xvfb-run -a npm run docs:screenshots
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron, chromium } = require('@playwright/test');
// Appareils de piste simulés (npm run cyrano:sim) : captures des appareils et du pilotage
const { CyranoDevice } = require('./lib/cyranoDevice');
const CYRANO_PORT = 51100;
const DEVICE_PORT = 51101;

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs', 'screenshots');
const VIEWPORT = { width: 1400, height: 860 };

// Tireurs fictifs de la compétition de démonstration
const FENCERS = [
  ['MARTIN', 'Lucas', 'Paris Escrime'],
  ['BERNARD', 'Emma', 'CE Lyon'],
  ['DUBOIS', 'Hugo', 'Bordeaux EC'],
  ['THOMAS', 'Léa', 'Lille Escrime'],
  ['ROBERT', 'Louis', 'Marseille CE'],
  ['RICHARD', 'Chloé', 'Paris Escrime'],
  ['PETIT', 'Jules', 'CE Lyon'],
  ['DURAND', 'Manon', 'Nantes Escrime'],
  ['LEROY', 'Gabriel', 'Bordeaux EC'],
  ['MOREAU', 'Camille', 'Toulouse EC'],
  ['SIMON', 'Arthur', 'Lille Escrime'],
  ['LAURENT', 'Inès', 'Marseille CE'],
  ['LEFEBVRE', 'Raphaël', 'Nantes Escrime'],
  ['MICHEL', 'Sarah', 'Toulouse EC'],
  ['GARCIA', 'Nathan', 'Rennes Escrime'],
  ['DAVID', 'Jade', 'Rennes Escrime'],
  ['BERTRAND', 'Tom', 'Paris Escrime'],
  ['ROUX', 'Lina', 'CE Lyon'],
];

const wait = ms => new Promise(r => setTimeout(r, ms));

/** Navigateur à côté de l'application : pages web servies aux tablettes et aux écrans */
async function launchWebBrowser() {
  try {
    return await chromium.launch({ headless: true });
  } catch {
    // Chromium de Playwright absent ou périmé : Chrome du système
    return chromium.launch({ headless: true, executablePath: '/usr/bin/google-chrome' });
  }
}

async function webShot(page, name) {
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, `${name}.png`) });
  console.log(`✓ ${name}.png`);
}

/**
 * Pages servies par le serveur distant, sur des poules non jouées (piste 1) :
 * tablette d'arbitre (liste puis match), écran d'arène, accueil des écrans.
 */
async function captureWebPages(web, baseUrl) {
  const ctx = await web.newContext({
    ignoreHTTPSErrors: true,
    viewport: { width: 1180, height: 820 },
    locale: 'fr-FR',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  try {
    const tablet = await ctx.newPage();
    await tablet.goto(`${baseUrl}/arene1/arbitre`);
    await tablet.locator('.next-match-card').first().waitFor({ timeout: 20000 });
    await tablet
      .locator('#notification.show')
      .waitFor({ state: 'hidden', timeout: 15000 })
      .catch(() => {});
    await webShot(tablet, '28-tablette-matchs');

    await tablet.locator('.next-match-card').first().click();
    await tablet.locator('#btn-start').waitFor({ state: 'visible', timeout: 10000 });
    await tablet.locator('#btn-start').click();
    await tablet.waitForTimeout(1500);
    // Épée : le point s'ajoute au toucher de la case score
    for (const id of ['score-a', 'score-a', 'score-a', 'score-b', 'score-b']) {
      await tablet.locator(`#${id}`).click();
      await tablet.waitForTimeout(250);
    }
    await webShot(tablet, '27-tablette-arbitre');
    const arena = await ctx.newPage();
    await arena.setViewportSize({ width: 1920, height: 1080 });
    await arena.goto(`${baseUrl}/arene1`);
    await webShot(arena, '29-ecran-arene');

    // Match terminé (score enregistré dans la poule) : la poule reste jouable par le remplissage auto
    await tablet.locator('#btn-finish').click();
    await tablet.locator('#finish-modal .modal-btn-confirm').click();
    await tablet.waitForTimeout(2000);

    const lobby = await ctx.newPage();
    await lobby.setViewportSize({ width: 1180, height: 820 });
    await lobby.goto(`${baseUrl}/lobby`);
    await webShot(lobby, '30-accueil-ecrans');
  } finally {
    await ctx.close();
  }
}

/** Page publique de résultats de l'épreuve terminée (lue sur un téléphone) */
async function captureResultsPages(web, baseUrl, competitionId) {
  const ctx = await web.newContext({
    ignoreHTTPSErrors: true,
    // Format téléphone : page lue par les spectateurs
    viewport: { width: 430, height: 900 },
    deviceScaleFactor: 2,
    locale: 'fr-FR',
    colorScheme: 'light',
    reducedMotion: 'reduce',
  });
  try {
    const results = await ctx.newPage();
    await results.goto(`${baseUrl}/competition/${competitionId}/results`);
    await results.waitForLoadState('networkidle');
    await webShot(results, '31-resultats-publics');
  } finally {
    await ctx.close();
  }
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'bp-screens-'));
  const app = await electron.launch({
    args: ['.', '--no-sandbox', `--user-data-dir=${userData}`, '--lang=fr'],
    cwd: ROOT,
    env: { ...process.env, NODE_ENV: 'production' },
  });

  /** Appareils Cyrano simulés des pistes 1 à 4 de la salle (127.0.0.31 à .34) */
  const devices = [1, 2, 3, 4].map(
    n =>
      new CyranoDevice({
        piste: String(n),
        port: DEVICE_PORT,
        bind: `127.0.0.${30 + n}`,
        serverPort: CYRANO_PORT,
      })
  );
  let web;
  try {
    // Splash → fenêtre principale
    await app.firstWindow();
    await wait(1500);
    const splash = app.windows().find(w => w.url().includes('splash'));
    if (splash) await splash.click('text=Entrer dans BPM - Escrime').catch(() => {});
    let win;
    for (let i = 0; i < 40 && !win; i++) {
      win = app.windows().find(w => !w.url().includes('splash'));
      if (!win) await wait(500);
    }
    if (!win) throw new Error('Fenêtre principale introuvable');
    await win.setViewportSize(VIEWPORT);
    await win.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await win.waitForTimeout(2500);

    const click = sel => win.locator(sel).first().click({ timeout: 10000 });
    const confirm = () => click('.modal-footer .btn-primary');
    const phase = label => click(`.phase-step:has-text("${label}")`);
    const shotPage = async (page, name) => {
      await page.mouse.move(VIEWPORT.width - 5, VIEWPORT.height - 5);
      await page.waitForTimeout(1200);
      // Masque toasts et confettis ; remplace le dossier personnel par ~
      await page.evaluate(home => {
        document
          .querySelectorAll('[role="status"][aria-live], canvas, [role="tooltip"], .tooltip-arrow')
          .forEach(el => (el.style.display = 'none'));
        // Bulles d'aide ponctuelles (coach marks)
        document
          .querySelectorAll('.coach-dismiss')
          .forEach(el => (el.parentElement.style.display = 'none'));
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (n.nodeValue.includes(home)) n.nodeValue = n.nodeValue.split(home).join('~');
        }
      }, os.homedir());
      await page.screenshot({ path: path.join(OUT, `${name}.png`) });
      console.log(`✓ ${name}.png`);
    };
    const shot = name => shotPage(win, name);

    await shot('01-accueil');

    await click('button:has-text("Nouvelle compétition")');
    await shot('02-nouvelle-competition');
    await click('.btn-close');

    // Compétition de démonstration
    await win.evaluate(async fencers => {
      // Épreuve et tireurs par le contrat d'API (docs/adr/0018)
      const call = async (name, input) => {
        const r = await window.electronAPI.api.invoke(name, input);
        if (!r.ok) throw new Error(`${name} : ${r.error.message}`);
        return r.data;
      };
      const { competitionId } = await call('createCompetition', {
        title: 'Challenge de la Ville — Épée Senior',
        date: '2026-11-14',
        location: 'Gymnase Jean Moulin',
        weapon: 'E',
        gender: 'X',
        category: 'SEN',
        color: '#3b5bdb',
        settings: {
          defaultPoolMaxScore: 5,
          defaultTableMaxScore: 15,
          defaultPoolTimerSeconds: 180,
          defaultTableTimerSeconds: 180,
          poolRounds: 1,
          hasDirectElimination: true,
          thirdPlaceMatch: true,
          manualRanking: false,
          defaultRanking: 9999,
          randomScore: false,
          minTeamSize: 3,
        },
      });
      await call('registerFencers', {
        competitionId,
        fencers: fencers.map(([lastName, firstName, club], i) => ({
          lastName,
          firstName,
          club,
          gender: i % 2 ? 'F' : 'M',
          nationality: 'FRA',
          ranking: i + 1,
          status: 'N',
        })),
      });
    }, FENCERS);
    // Salle par défaut et ses appareils (#2117, docs/adr/0023) : pistes 1 à 4 Cyrano (appareils
    // simulés), 5 et 6 OPP2 ; pilote Cyrano démarré
    await win.evaluate(
      async ({ cyranoPort, devicePort }) => {
        const call = async (name, input) => {
          const r = await window.electronAPI.api.invoke(name, input);
          if (!r.ok) throw new Error(`${name} : ${r.error.message}`);
          return r.data;
        };
        localStorage.setItem('bellepoule-cyrano-port', String(cyranoPort));
        const venue = await call('saveVenue', { name: 'Gymnase Jean Moulin', stripCount: 6 });
        await call('setStripDevices', {
          venueId: venue.id,
          devices: [
            ...[1, 2, 3, 4].map(n => ({
              strip: n,
              ...(n === 1 ? { label: 'Podium' } : {}),
              device: {
                protocol: 'cyrano',
                ip: `127.0.0.${30 + n}`,
                port: devicePort,
                version: 'EFP1.1',
              },
            })),
            { strip: 5, device: { protocol: 'opp2', opp2Id: 'rouge' } },
            { strip: 6, device: { protocol: 'opp2', opp2Id: 'bleue' } },
          ],
        });
        await call('startCyranoServer', { port: cyranoPort });
      },
      { cyranoPort: CYRANO_PORT, devicePort: DEVICE_PORT }
    );
    await Promise.all(devices.map(d => d.start()));
    // Piste 4 : appareil vu puis éteint (hors ligne 40 s plus tard)
    devices[3].sendInfo();
    await wait(1500);
    devices[3].stop();
    await win.reload();
    await win.waitForTimeout(2500);

    await click('text=Ouvrir →');
    await win.waitForTimeout(1500);
    await click('text=✓ Tout pointer');
    await shot('04-appel');

    await click('button:has-text("Préparer les poules")');
    await shot('05-preparation');

    await click('button:has-text("Lancer les poules")');
    await win.waitForTimeout(1500);

    // Piste 1 en saisie manuelle pour la tablette (sinon l'appareil de piste Cyrano simulé reste
    // maître du score) ; remise à la salle après les captures
    const setManualStrips = manualStrips =>
      win.evaluate(async strips => {
        const [comp] = (await window.electronAPI.api.invoke('listCompetitions', {})).data;
        await window.electronAPI.api.invoke('updateCompetitionSettings', {
          competitionId: comp.id,
          settings: { manualStrips: strips },
        });
      }, manualStrips);

    // Saisie distante démarrée sur des poules non jouées : pages web des tablettes et des écrans
    // (HTTPS par défaut, certificat du poste ignoré par le navigateur de capture ; sans mot de passe)
    await click('button:has-text("Saisie distante / Piste")');
    await win.waitForTimeout(1500);
    await click('button:has-text("Démarrer la saisie distante")');
    await win.waitForTimeout(4000);
    // L'adresse du serveur s'affiche en mode Expert
    await click('button:has-text("Expert")');
    await win.waitForTimeout(800);
    const serverUrl = await win
      .locator('strong', { hasText: /^https?:\/\// })
      .first()
      .textContent();
    const baseUrl = serverUrl.trim().replace(/^(https?:\/\/)[^:/]+/, '$1127.0.0.1');
    console.log(`  serveur distant : ${baseUrl}`);
    await click('button:has-text("Basique")');
    // Piste 1 en manuel une fois la saisie démarrée (le serveur relit les pistes manuelles)
    await setManualStrips([1]);
    await win.waitForTimeout(2500);
    web = await launchWebBrowser();
    await captureWebPages(web, baseUrl);
    await setManualStrips([]);
    await phase('Poules');
    await win.waitForTimeout(1500);

    // Mode développeur (#2378) : le remplissage automatique des scores n'est proposé qu'avec ce
    // réglage du poste ; rallumé ou éteint aussi sur l'écran ouvert (événement de fenêtre)
    const setDeveloperMode = on =>
      win.evaluate(async enabled => {
        const r = await window.electronAPI.api.invoke('updateStationSettings', {
          developerMode: enabled,
        });
        if (!r.ok) throw new Error(`updateStationSettings : ${r.error.message}`);
        window.dispatchEvent(new CustomEvent('bpm:developer-mode', { detail: enabled }));
      }, on);

    await setDeveloperMode(true);
    const autofill = win.locator('button.pv-icon-btn.is-amber');
    await autofill.first().waitFor({ timeout: 15000 });
    await win.waitForTimeout(1000);
    // Remplissage de toutes les poules ; relancé sur les poules restées incomplètes (la saisie
    // distante peut rafraîchir l'écran pendant le remplissage)
    for (let pass = 0; pass < 3; pass++) {
      const pools = await autofill.count();
      for (let i = 0; i < pools; i++) {
        await autofill.nth(i).click();
        await confirm();
        await win.waitForTimeout(800);
      }
      const done = await win
        .locator('text=3/3 poules')
        .first()
        .waitFor({ timeout: 8000 })
        .then(() => true)
        .catch(() => false);
      if (done) break;
    }
    await setDeveloperMode(false);
    await win.evaluate(() => window.scrollTo(0, 0));
    await win.locator('.phase-nav').scrollIntoViewIfNeeded();
    await shot('06-poules');

    await phase('Classement');
    await shot('07-classement');

    await click('button:has-text("Passer au tableau")');
    await win.waitForTimeout(1500);
    // Confirmation seulement si une poule reste incomplète (tableau généré directement sinon)
    await win
      .locator('button:has-text("Oui")')
      .first()
      .click({ timeout: 3000 })
      .catch(() => {});
    await win.waitForTimeout(1500);
    await setDeveloperMode(true);
    await click('.tableau-fab-trigger');
    await click('.tableau-fab-item:has-text("Remplir auto")');
    await confirm();
    await setDeveloperMode(false);
    await phase('Tableau');
    await shot('08-tableau');

    await phase('Résultats');
    await shot('09-resultats');
    const competitionId = await win.evaluate(async () => {
      const [comp] = (await window.electronAPI.api.invoke('listCompetitions', {})).data;
      return comp.id;
    });
    await captureResultsPages(web, baseUrl, competitionId);

    // Multi-écrans (ADR-0061) : bouton « Détacher » de l'onglet, puis la compétition seule dans
    // sa fenêtre ; rattachée ensuite pour la suite des captures
    const detachButton = win.locator('.app-tab-detach').first();
    await detachButton.hover();
    await win.waitForTimeout(600);
    await win
      .locator('.tabs-container')
      .screenshot({ path: path.join(OUT, '36-onglet-detacher.png') });
    console.log('✓ 36-onglet-detacher.png');
    const [detached] = await Promise.all([app.waitForEvent('window'), detachButton.click()]);
    await detached.setViewportSize(VIEWPORT);
    await detached.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    await detached.locator('.detached-bar').waitFor();
    await detached.locator('.phase-step:has-text("Résultats")').first().click();
    await detached.waitForTimeout(1500);
    await shotPage(detached, '37-fenetre-detachee');
    await Promise.all([
      detached.waitForEvent('close'),
      detached.locator('button:has-text("Rattacher à la fenêtre principale")').click(),
    ]);
    await win.locator('.tabs-container .tab').first().waitFor();
    await win.waitForTimeout(1000);

    // Saisie distante : bouton du bandeau (plus une phase), puis onglet Expert et appareils Cyrano
    await click('button:has-text("Saisie distante / Piste")');
    await win.waitForTimeout(1500);
    await click('.rsm-fold[data-section="strips"] .rsm-fold-header').catch(() => {});
    await shot('10-saisie-distante');
    // Appareils des pistes de l'épreuve (carte du bloc Pistes, dès qu'un pilote tourne)
    await win.locator('.strip-devices-card').scrollIntoViewIfNeeded();
    await win.locator('.strip-devices-card').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await shot('17-appareils-piste');

    await phase('Historique');
    await shot('11-historique');

    await click('.comp-header-actions-btn');
    await shot('12-menu-actions');
    // Centre d'export (Actions → Exporter)
    await click('.comp-header-dropdown-item:has-text("Exporter")');
    await win.waitForTimeout(1000);
    await shot('33-centre-export');
    await click('.btn-close');
    await win.waitForTimeout(500);
    await click('.comp-header-actions-btn');
    await click('.comp-header-dropdown-item:has-text("Analyse")');
    await win.waitForTimeout(1500);
    await shot('18-analytics');
    await win.keyboard.press('Escape');
    await win.waitForTimeout(500);

    await click('button:has-text("Outils")');
    await shot('13-menu-outils');
    // Générateur de QR code Wi-Fi des tablettes (Outils → QR Code WiFi)
    await click('text=QR Code WiFi');
    await win.fill('#wifi-ssid', 'Salle-Escrime');
    await win.selectOption('#wifi-security', 'WPA');
    await win.fill('#wifi-password', 'escrime-salle-2026');
    await click('button:has-text("Générer le QR Code")');
    await win.locator('img[alt="QR Code WiFi"]').waitFor({ timeout: 10000 });
    await shot('32-qr-wifi');
    await click('.btn-close');
    await win.waitForTimeout(500);
    await win.mouse.click(10, VIEWPORT.height - 10);

    await click('button:has-text("Paramètres")');
    await shot('14-parametres');
    await click('.settings-nav-item:has-text("Salles et pistes")');
    // Salle en édition : pistes et appareils déclarés (libellés génériques Cyrano / OPP2)
    await click('button:has-text("Modifier")');
    await win.locator('.venue-strips-editor').evaluate(el => (el.open = true));
    await shot('19-salles-pistes');
    await click('.venue-form button:has-text("Annuler")');

    // Appareils de la salle : déclaration en masse (ajout en lot préparé, non envoyé)
    await click('button:has-text("Appareils")');
    await win.waitForTimeout(1500);
    await win.locator('.strip-bulk').evaluate(el => (el.open = true));
    await win.locator('.strip-bulk input[type="number"]').nth(0).fill('7');
    await win.locator('.strip-bulk input[type="number"]').nth(1).fill('2');
    await win.locator('.strip-bulk select').nth(1).selectOption('saintgeorge');
    await win.locator('.strip-control-box').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await shot('25-salle-appareils');
    await win.locator('.strip-bulk').evaluate(el => (el.open = false));

    // Pilotage : l'épreuve en cours garde la piste 3 (les autres passées en manuel pour elle)
    await win.evaluate(async () => {
      const [comp] = (await window.electronAPI.api.invoke('listCompetitions', {})).data;
      await window.electronAPI.api.invoke('updateCompetitionSettings', {
        competitionId: comp.id,
        settings: { manualStrips: [1, 2, 4, 5, 6] },
      });
    });
    // Piste 4 hors ligne : 40 s sans trame depuis l'arrêt de son appareil
    await win.waitForTimeout(5000);
    for (const n of [1, 2, 3, 4]) await click(`[aria-label="Sélectionner la piste ${n}"]`);
    await win.locator('.strip-control .strip-control-form select').first().selectOption('S');
    await win.fill('[aria-label="Nom à gauche"]', 'Martin Lucas');
    await win.fill('[aria-label="Nation ou club à gauche"]', 'FRA');
    await win.fill('[aria-label="Nom à droite"]', 'Bernard Emma');
    await win.fill('[aria-label="Nation ou club à droite"]', 'ITA');
    await click('button:has-text("Envoyer à la sélection")');
    await win.locator('.strip-control-table >> text=Reçu').nth(1).waitFor({ timeout: 15000 });
    await win.locator('.strip-control-table').evaluate(el => el.scrollIntoView({ block: 'start' }));
    await shot('26-pilotage-salle');
    // Modifier une ligne (#2570) : champs de la piste dépliés sous la ligne, non enregistrés
    await click('[aria-label="Modifier la piste 2"]');
    await win.locator('.strip-control-edit').waitFor({ timeout: 10000 });
    await win.locator('.strip-control-edit').evaluate(el => el.scrollIntoView({ block: 'center' }));
    await shot('35-salle-piste-modifier');
    await click('.strip-control-edit button:has-text("Annuler")');
    await click('button:has-text("Fermer")');

    // Mode Client-Serveur (docs/adr/0029) : mode serveur activé, un compte assistant,
    // empreinte du certificat en infobulle de l'adresse (adresse de la capture fixée)
    await click('.settings-nav-item:has-text("Mode Client-Serveur")');
    await win.getByLabel('Activer le mode serveur', { exact: true }).click();
    const stationUrl = win.locator('.station-server-url');
    await stationUrl.waitFor({ timeout: 15000 });
    await win.getByLabel('Identifiant').fill('assistant-1');
    await win.getByLabel('Mot de passe · 8 car. min.').fill('mot-de-passe-assistant');
    await click('button:has-text("Créer le compte")');
    await win.locator('text=Toutes les épreuves').first().waitFor({ timeout: 10000 });
    await stationUrl.evaluate(el => {
      el.textContent = 'https://192.168.1.10:8065';
    });
    await stationUrl.focus();
    await shot('34-mode-client-serveur');
    await win.getByLabel('Activer le mode serveur', { exact: true }).click();
    await click('.settings-nav-item:has-text("Système")');
    await win
      .locator('text=Agent IA (MCP)')
      .first()
      .evaluate(el => el.scrollIntoView({ block: 'start' }))
      .catch(() => {});
    await shot('20-parametres-systeme');
    await click('.settings-nav-item:has-text("Affichage")');
    await win.keyboard.press('Escape');

    await click('button:has-text("Entraînement")');
    await shot('15-entrainement');
    await click('.modal-footer .btn-secondary, button:has-text("Annuler")');

    await win.keyboard.press('Control+k');
    await shot('16-palette-commandes');
    await win.keyboard.press('Escape');

    // Liste en fin de parcours : compteurs de tireurs à jour
    await click('button:has-text("Général")');
    await shot('03-competitions');

    // Journées multi-épreuves : 2e épreuve, journée commune, arbitres partagés
    await win.evaluate(async fencers => {
      // Journée : par le contrat d'API (docs/adr/0022)
      const call = async (name, input) => {
        const r = await window.electronAPI.api.invoke(name, input);
        if (!r.ok) throw new Error(`${name} : ${r.error.message}`);
        return r.data;
      };
      const [first] = await call('listCompetitions', {});
      const { competitionId: secondId } = await call('createCompetition', {
        title: 'Challenge de la Ville — Fleuret U17',
        date: '2026-11-14',
        location: 'Gymnase Jean Moulin',
        weapon: 'F',
        gender: 'X',
        category: 'U17',
        color: '#e8590c',
        // Horaires : rappelés sur la carte de l'accueil (#2699)
        settings: { schedule: { checkIn: '13:00', scratch: '13:15', start: '13:30' } },
      });
      const second = { id: secondId };
      await call('registerFencers', {
        competitionId: secondId,
        fencers: fencers.slice(0, 10).map(([lastName, firstName, club], i) => ({
          lastName,
          firstName,
          club,
          ranking: i + 1,
          status: 'N',
        })),
      });
      const day = await call('createEventDay', {
        name: 'Challenge de la Ville',
        date: '2026-11-14',
        stripCount: 12,
      });
      await call('assignCompetitionToDay', { competitionId: first.id, dayId: day.id });
      await call('assignCompetitionToDay', { competitionId: second.id, dayId: day.id });
      const refs = [
        ['FONTAINE', 'Claire', 'Paris Escrime', ['E', 'F']],
        ['GIRARD', 'Paul', 'CE Lyon', ['E']],
        ['MERCIER', 'Anne', 'Nantes Escrime', ['F']],
        ['BONNET', 'Marc', 'Toulouse EC', ['E', 'F']],
      ];
      const created = [];
      for (const [lastName, firstName, club, weapons] of refs) {
        created.push(
          await call('registerEventDayReferee', {
            dayId: day.id,
            details: { lastName, firstName, club, weapons },
          })
        );
      }
      // Présences et fenêtre de piste datées (#2700, docs/adr/0068)
      const at = (h, m) => new Date(2026, 10, 14, h, m).toISOString();
      await call('setDayRefereePresence', {
        dayId: day.id,
        dayRefereeId: created[1].id,
        arrival: at(12, 0),
        departure: null,
      });
      await call('setDayRefereePresence', {
        dayId: day.id,
        dayRefereeId: created[3].id,
        arrival: null,
        departure: at(17, 30),
      });
      await call('addDayUnavailability', {
        dayId: day.id,
        resource: 'strip',
        strip: 12,
        start: at(15, 0),
        end: at(15, 30),
        reason: 'ceremony',
      });
    }, FENCERS);
    await win.reload();
    await win.waitForTimeout(2500);
    await click('button:has-text("Journées")');
    await win.waitForTimeout(800);
    await click('[role="dialog"] >> text=Challenge de la Ville').catch(() => {});
    await win.waitForTimeout(1000);
    await shot('21-journee-multi-epreuves');
    await win.keyboard.press('Escape');
    await win.waitForTimeout(500);

    // Accueil regroupé par journée, tri par heure de début (#2699)
    await win.locator('select[aria-label="Trier les compétitions"]').selectOption('start_asc');
    await click('button:has-text("Regrouper par journée")');
    await shot('38-accueil-journees');
    // Onglet Salle de la journée : vue simple (#2706, docs/adr/0067)
    await click('button:has-text("Onglet Salle")');
    await win.waitForTimeout(1500);
    await shot('39-onglet-salle');
    // Vue Plan de l'onglet Salle (#1958, docs/adr/0069)
    await click('.day-room-view:has-text("Plan")');
    await win.waitForTimeout(1500);
    await shot('40-salle-plan');
    // Heure prévue de chaque match (#2473, docs/adr/0070) : poules du fleuret lancées, ouvertes
    // depuis la vue Plan ; liste des matchs de la poule 1
    await win.evaluate(async () => {
      const call = async (name, input) => {
        const r = await window.electronAPI.api.invoke(name, input);
        if (!r.ok) throw new Error(`${name} : ${r.error.message}`);
        return r.data;
      };
      const list = await call('listCompetitions', {});
      const u17 = list.find(c => c.title.includes('Fleuret U17'));
      const fencers = await call('listFencers', { competitionId: u17.id });
      await call('checkIn', {
        competitionId: u17.id,
        fencers: fencers.map(f => f.id),
        present: true,
      });
      await call('generatePools', { competitionId: u17.id, poolCount: 2 });
    });
    await win.waitForTimeout(6000);
    await click('.day-room-open:has-text("Fleuret U17")');
    await win.waitForTimeout(3000);
    await win.locator('.pv-view-switch').first().click();
    await win.waitForTimeout(1500);
    await win.locator('.planned-time').first().waitFor({ timeout: 35000 });
    await win.locator('.planned-time').first().scrollIntoViewIfNeeded();
    await shot('41-heure-prevue');
    await click('button:has-text("Général")');
    await win.waitForTimeout(800);
    await click('button[aria-label="Fermer l\'onglet Salle"]');
    await win.waitForTimeout(500);
    await click('button:has-text("Regrouper par journée")');
    await win.locator('select[aria-label="Trier les compétitions"]').selectOption('date_desc');

    // Mode Club : club de démonstration, membres et séance, par le contrat d'API (docs/adr/0022)
    await win.evaluate(async fencers => {
      const call = async (name, input) => {
        const r = await window.electronAPI.api.invoke(name, input);
        if (!r.ok) throw new Error(`${name} : ${r.error.message}`);
        return r.data;
      };
      const c = await call('createClub', { name: 'Cercle d’escrime de la Ville', stripCount: 6 });
      for (const [lastName, firstName] of fencers.slice(0, 12)) {
        await call('registerClubMember', {
          clubId: c.id,
          details: { lastName, firstName, weapons: ['E'] },
        });
      }
      await call('planClubSession', {
        clubId: c.id,
        details: {
          date: '2026-11-18',
          label: 'Entraînement épée adultes',
          startTime: '19:30',
          weapon: 'E',
          stripCount: 6,
        },
      });
    }, FENCERS);
    await win.reload();
    await win.waitForTimeout(2500);
    await click('button:has-text("Club")');
    await win.waitForTimeout(1500);
    await click('text=Cercle d’escrime de la Ville');
    await win.waitForTimeout(1500);
    await win.keyboard.press('Escape');
    await shot('22-mode-club');
    await click('button:has-text("Séances")');
    await shot('23-club-seances');
    await click('button:has-text("Statistiques")');
    await shot('24-club-statistiques');
  } finally {
    for (const d of devices) {
      try {
        d.stop();
      } catch {
        // déjà arrêté (piste 4)
      }
    }
    if (web) await web.close();
    await app.close();
    fs.rmSync(userData, { recursive: true, force: true });
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
