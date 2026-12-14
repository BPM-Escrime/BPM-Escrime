/**
 * BPM - Escrime - Application web du poste en --server (#2578, ADR-0060 lot 5)
 * Entrée Webpack `web` (cible web), servie par le serveur du poste sous `/` après connexion.
 * Le contrat passe par WsClient (Socket.IO `/api`, cookie HttpOnly de la même origine) ;
 * pas de fonctions de bureau (BrowserPlatform, ADR-0030).
 * Licensed under GPL-3.0
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { BpmClientProvider } from '../api/BpmClientContext';
import { createWsClient } from '../api/WsClient';
import { PlatformProvider } from '../platform/PlatformContext';
import { BrowserPlatform } from '../../shared/platform/platforms';
import { applyUiScale, loadUiScale } from '../services/uiScale';
import { applyUiDensity, loadUiDensity } from '../services/uiDensity';
import { installResizeGuard } from '../services/resizeGuard';
import '../styles/main.css';
import '../styles/formula.css';
import '../styles/design.css';
import '../styles/phase-stepper.css';
import '../styles/comp-header-actions.css';
import '../styles/operation-progress.css';
import '../styles/firewallCheck.css';
import '../styles/buttons.css';
import '../styles/rank-medal.css';
import '../styles/competition-list.css';
import '../styles/tokens.css';
import '../styles/clientMode.css';
import '../styles/theme.css';
import '../styles/pool.css';
import '../styles/ranking-criteria.css';
import '../styles/tableau.css';
import '../styles/print-button.css';
import '../styles/strips.css';
import '../styles/training.css';
import '../styles/remote-mode.css';
import '../styles/book.css';
import '../styles/utilities.css';
import '../styles/components.css';
import '../styles/app-shell.css';
import '../styles/agentSettings.css';
import '../styles/stripControl.css';
import '../styles/event-day.css';
import '../styles/day-room.css';
import '../styles/club.css';
import '../styles/cyrano.css';
import '../styles/privacy.css';
import '../styles/analytics.css';
import '../styles/extracted.css';
import '../styles/extracted-2.css';
import '../styles/resize-guard.css';
import '../styles/screens.css';

applyUiScale(loadUiScale());
applyUiDensity(loadUiDensity());
installResizeGuard();

// Même origine : le cookie HttpOnly part avec le handshake, aucun jeton dans la page
const client = createWsClient();

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(
    <React.StrictMode>
      <ErrorBoundary>
        <PlatformProvider platform={new BrowserPlatform()}>
          <BpmClientProvider client={client}>
            <App />
          </BpmClientProvider>
        </PlatformProvider>
      </ErrorBoundary>
    </React.StrictMode>
  );
}
