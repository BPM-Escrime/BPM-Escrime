/**
 * Image Docker du serveur du poste (ADR-0029 « Serveur headless », ADR-0060 lot 7, #2457) :
 * vérifie dans docker/Dockerfile les choix qui comptent (mode serveur, headless, port,
 * volume des données, utilisateur non root). Ne prouve pas que l'image se construit.
 * Licensed under GPL-3.0
 */
import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

const dockerfile = fs.readFileSync(path.resolve(__dirname, '../../../docker/Dockerfile'), 'utf-8');

describe('docker/Dockerfile : image du serveur du poste', () => {
  it('lance le serveur du poste sans écran sur le port 8065, données dans /data', () => {
    expect(dockerfile).toMatch(/ENTRYPOINT \[[^\]]*"--server"/);
    expect(dockerfile).toContain('"--ozone-platform=headless"');
    expect(dockerfile).toContain('"--server-port=8065"');
    expect(dockerfile).toContain('"--user-data-dir=/data"');
    expect(dockerfile).toContain('VOLUME ["/data"]');
    expect(dockerfile).toContain('EXPOSE 8065');
    expect(dockerfile).toContain('"/app/node_modules/electron/dist/electron"');
    expect(dockerfile).not.toContain('--server-http');
  });

  it('télécharge le binaire Electron pendant la construction et le vérifie', () => {
    expect(dockerfile).toContain('node node_modules/electron/install.js');
    expect(dockerfile).toContain('test -x node_modules/electron/dist/electron');
  });

  it("porte le nom d'image documenté (ADR-0029)", () => {
    expect(dockerfile).toContain('bpm-escrime-server');
  });

  it("s'exécute sous un utilisateur non root", () => {
    expect(dockerfile).toMatch(/^USER bpm$/m);
    expect(dockerfile).toMatch(/useradd --system --uid 10001/);
  });

  it("Compose : réseau de l'hôte (sinon les postes de la salle sont refusés), volume bpm-data", () => {
    const compose = fs.readFileSync(
      path.resolve(__dirname, '../../../docker/docker-compose.yml'),
      'utf-8'
    );
    expect(compose).toMatch(/^ +network_mode: host$/m);
    expect(compose).not.toMatch(/^ +ports:/m);
    expect(compose).toContain('- bpm-data:/data');
  });
});
