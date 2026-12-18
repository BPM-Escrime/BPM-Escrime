/**
 * BPM - Escrime - Page du juré dans un navigateur (escrime artistique, docs/adr/0098)
 * Entrée Webpack `jury` (cible web), servie par le serveur distant sous /jury/. Le contrat passe
 * par WsClient (Socket.IO /api), jamais par window.electronAPI.
 * Licensed under GPL-3.0
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import { TranslationProvider } from '../contexts/TranslationContext';
import { PlatformProvider } from '../platform/PlatformContext';
import { BrowserPlatform } from '../../shared/platform/platforms';
import { browserLanguage } from '../dt/dtFormat';
import { JuryApp } from './JuryApp';
import '../styles/tokens.css';
import '../styles/theme.css';
import '../styles/main.css';
import '../styles/design.css';
import '../styles/buttons.css';
import '../styles/artistic.css';
import './jury.css';

// Langue du navigateur au premier passage
try {
  if (!localStorage.getItem('bellepoule-language')) {
    localStorage.setItem('bellepoule-language', browserLanguage(navigator.languages));
  }
} catch {
  // Stockage indisponible (navigation privée) : français par défaut
}

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <PlatformProvider platform={new BrowserPlatform()}>
      <TranslationProvider>
        <JuryApp />
      </TranslationProvider>
    </PlatformProvider>
  );
}
