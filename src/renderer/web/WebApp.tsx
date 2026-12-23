/**
 * BPM - Escrime - Composition de l'application web du poste (#2578, ADR-0060 lot 5, ADR-0030) :
 * BrowserPlatform (pas de fonctions de bureau), client d'API fourni (WsClient en production),
 * App par-dessus. Testée à part de l'entrée Webpack (index.tsx).
 * Licensed under GPL-3.0
 */
import React from 'react';
import App from '../App';
import { FirstSetupWizard } from '../components/FirstSetupWizard';
import { TranslationProvider } from '../contexts/TranslationContext';
import { BpmClientProvider } from '../api/BpmClientContext';
import { PlatformProvider } from '../platform/PlatformContext';
import { BrowserPlatform } from '../../shared/platform/platforms';
import type { BpmClient } from '../../shared/api/client';

export function WebApp({ client }: { client: BpmClient }) {
  return (
    <PlatformProvider platform={new BrowserPlatform()}>
      <BpmClientProvider client={client}>
        <App />
        {/* Assistant de premier démarrage : au seul admin (docs/adr/0099 § 1) */}
        <TranslationProvider>
          <FirstSetupWizard />
        </TranslationProvider>
      </BpmClientProvider>
    </PlatformProvider>
  );
}
