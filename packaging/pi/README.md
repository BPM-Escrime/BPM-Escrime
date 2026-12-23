# packaging/pi

Image Raspberry Pi (arm64) : le `.deb` de la release est la seule source ; l'image l'enveloppe.

- `systemd/` : service `bpm-escrime-server` (`--server`, utilisateur `bpm`), unité `path` qui
  surveille `/var/lib/bpm-escrime/update/pending.deb` et service d'installation.
- `bin/bpm-escrime-apply-update` : assistant root. Revérifie le SHA-256, garde le `.deb` précédent,
  installe, redémarre, attend `[Headless] Prêt` (120 s), sinon réinstalle le précédent.
- `pi-gen/stage-bpm/` : étage pi-gen ; `BPM_DEB` désigne le `.deb` arm64 de la release.
