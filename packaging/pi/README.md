# packaging/pi

Image Raspberry Pi (arm64) : le `.deb` de la release est la seule source ; l'image l'enveloppe.

- Le `.deb` (`build.deb.fpm` de `package.json`) embarque l'assistant et les unités : l'image n'ajoute aucun code.
- `systemd/` : service `bpm-escrime-server` (`--server`, utilisateur `bpm`), unité `path` qui
  surveille `/var/lib/bpm-escrime/update/pending.deb` et service d'installation.
- `bin/bpm-escrime-apply-update` : assistant root. Revérifie le SHA-256, garde le `.deb` précédent,
  copie le dépôt dans `staging/` (root), refuse lien symbolique et absence de `pending.backup`, installe, redémarre, attend `[Headless] Prêt` (120 s), sinon réinstalle le précédent.
- `pi-gen/stage-bpm/` : étage pi-gen ; le `.deb` arm64 de la release est posé par la CI à côté de l'étage (`stage-bpm/bpm-escrime.deb`) ; `BPM_DEB` le remplace explicitement.
- `.github/workflows/pi-image.yml` : workflow « Image Raspberry Pi » (appelé par `build.yml` après la release stable, ou à la main). Vérifie le SHA-256 du `.deb`, épingle pi-gen par `vars.PI_GEN_REF` (SHA complet), joint `*.img.xz` et `.sha256` à la release. Jamais lancé à ce jour.
