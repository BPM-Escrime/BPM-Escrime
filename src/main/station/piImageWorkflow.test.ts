/**
 * Workflow de l'image Raspberry Pi (docs/adr/0095 § 1-2, § 7 et Conséquences) : une seule chaîne de
 * release produit le .deb et l'image ; l'image enveloppe le .deb publié, jamais un autre build.
 * Le workflow ne tourne pas ici : on contrôle ce qu'il promet (texte, sans analyseur YAML déclaré au projet).
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../../..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

const text = read('.github/workflows/pi-image.yml');
const build = read('.github/workflows/build.yml');
/** Étapes du job : bloc de texte de chaque « - name: … » / « - uses: … » */
const steps = text.split(/\n(?=      - (?:name|uses): )/).slice(1);
const step = (re: RegExp) => steps.find(s => re.test(s.split('\n')[0])) ?? '';

describe('workflow « Image Raspberry Pi »', () => {
  it('appelable par la release et lançable à la main, avec un tag en entrée', () => {
    expect(text).toMatch(/^on:\n {2}workflow_call:\n {4}inputs:\n {6}tag:/m);
    expect(text).toMatch(/^ {2}workflow_dispatch:\n {4}inputs:\n {6}tag:/m);
  });

  it('droits minimaux : lecture par défaut, écriture sur le seul job qui joint l’image', () => {
    expect(text).toMatch(/^permissions:\n {2}contents: read\n/m);
    expect(text.match(/contents: write/g)).toHaveLength(1);
    expect(text).toMatch(/^ {4}permissions:\n {6}contents: write\n/m);
  });

  it('tag stable vX.Y.Z seulement : jamais d’image pour dev ou rc (ADR-0095 § 7)', () => {
    expect(step(/tag/i)).toContain("'^v[0-9]+\\.[0-9]+\\.[0-9]+$'");
    // Le tag passe par l'environnement, jamais interpolé dans un script
    expect(text).toContain('TAG: ${{ inputs.tag }}');
    // Hors scripts (env, ref du checkout) : jamais dans un `run`
    expect(text.match(/\$\{\{ inputs\.tag \}\}/g)).toHaveLength(2);
    for (const s of steps) {
      const run = s.split(/\n {8}run: /)[1] ?? '';
      expect(run).not.toContain('inputs.tag');
    }
    expect(text).toContain('ref: refs/tags/${{ inputs.tag }}');
  });

  it('pi-gen épinglé par SHA complet : sans variable, le job s’arrête', () => {
    expect(text).toContain('PI_GEN_REF: ${{ vars.PI_GEN_REF }}');
    expect(step(/tag/i)).toContain("'^[0-9a-f]{40}$'");
    const fetch = step(/Récupérer pi-gen/);
    expect(fetch).toContain(
      'fetch --depth 1 https://github.com/RPi-Distro/pi-gen.git "$PI_GEN_REF"'
    );
    expect(fetch).toContain('rev-parse HEAD)" = "$PI_GEN_REF"');
  });

  it('le .deb vient de la release et sa somme SHA-256 publiée est vérifiée (arm64)', () => {
    const run = step(/Télécharger/);
    expect(run).toContain('gh release download "$TAG"');
    expect(run).toContain('*-linux-arm64.deb');
    expect(run).toContain('.digest');
    expect(run).toContain('sha256sum -c');
    expect(run).toContain('Architecture)" = "arm64"');
  });

  it('l’étage reçoit le .deb là où pi-gen le lit, avec la configuration du dépôt', () => {
    const run = step(/Préparer/);
    expect(run).toContain('packaging/pi/pi-gen/stage-bpm');
    expect(run).toContain('packaging/pi/pi-gen/config');
    // pi-gen n'exporte pas les variables de config vers les scripts d'étage : le .deb est posé à côté
    expect(run).toContain('cp "$DEB_FILE" pi-gen/stage-bpm/bpm-escrime.deb');
    expect(run).not.toContain('BPM_DEB');
    const stage = read('packaging/pi/pi-gen/stage-bpm/00-install/00-run.sh');
    expect(stage).toContain('BPM_DEB="${BPM_DEB:-../bpm-escrime.deb}"');
    // Une seule image : le stage2 n'exporte pas la sienne, la sélection vise l'image BPM
    expect(run).toContain('touch pi-gen/stage2/SKIP_IMAGES');
    expect(step(/joindre/)).toContain('*bpm-escrime-server*.img.xz');
    expect(read('packaging/pi/pi-gen/config')).toContain('IMG_NAME=bpm-escrime-server');
    expect(read('packaging/pi/pi-gen/config')).toContain('stage-bpm');
  });

  it('une seule image, nommée par la version, avec sa somme, jointe à la release', () => {
    const run = step(/joindre/);
    expect(run).toContain('-raspberrypi-arm64.img.xz');
    expect(run).toContain('sha256sum');
    expect(run).toContain('gh release upload "$TAG"');
    expect(run).toContain('"${#imgs[@]}" -eq 1');
  });

  it('refuse un tag dev ou rc : l’expression du workflow, exécutée', () => {
    const re = new RegExp(/grep -Eq '(\^v\[0-9\]\+[^']*)'/.exec(step(/tag/i))![1]);
    for (const ok of ['v3.1.0', 'v10.0.12']) expect(re.test(ok)).toBe(true);
    for (const ko of ['v3.1.0-dev.4', 'v3.1.0-rc.2', 'v3.1', '3.1.0', 'v3.1.0 ; id', 'main'])
      expect(re.test(ko)).toBe(false);
  });

  it('aucun second build du logiciel dans le workflow', () => {
    expect(text).not.toMatch(/npm |npx |electron-builder|webpack/);
  });

  it('jeton limité aux deux étapes qui l’utilisent, pas au code tiers de pi-gen', () => {
    expect(text.match(/GH_TOKEN: \$\{\{ secrets\.GITHUB_TOKEN \}\}/g)).toHaveLength(2);
    expect(step(/Télécharger/)).toContain('GH_TOKEN:');
    expect(step(/joindre/)).toContain('GH_TOKEN:');
    expect(step(/Construire/)).not.toContain('GH_TOKEN');
    expect(text.split('\n    steps:')[0]).not.toContain('GH_TOKEN');
  });

  it('actions épinglées par SHA, aucun secret affiché', () => {
    const uses = [...text.matchAll(/^\s*- uses: (\S+)(.*)$/gm)];
    expect(uses.length).toBeGreaterThan(0);
    for (const [, action, rest] of uses) {
      expect(action).toMatch(/@[0-9a-f]{40}$/);
      expect(rest).toMatch(/# v/);
    }
    expect(text).not.toMatch(/echo[^\n]*(GH_TOKEN|secrets\.)/);
  });
});

describe('build.yml : image après la release stable', () => {
  const call = build.slice(
    build.indexOf('  pi-image:'),
    build.indexOf('# Après une release stable')
  );

  it('appelle le workflow avec le tag de la release, après sa création', () => {
    expect(call).toContain('uses: ./.github/workflows/pi-image.yml');
    expect(call).toContain('needs: [version, create-release]');
    expect(call).toContain('tag: ${{ needs.version.outputs.tag }}');
    expect(call).toMatch(/permissions:\n {6}contents: write/);
  });

  it('un échec de l’image ne retient ni la release ni la montée de version de dev', () => {
    const bump = build.slice(build.indexOf('  bump-dev:'));
    expect(bump).toContain('needs: [version, create-release]');
    expect(bump).not.toMatch(/needs:[^\n]*pi-image/);
  });
});
