#!/bin/bash -e
# Étage pi-gen : installe le .deb arm64 de la même version et active le service. Le .deb porte
# l'assistant de mise à jour et les unités systemd : aucun code propre à l'image, aucun compte avec
# mot de passe, aucune clé SSH ; SSH reste désactivé.
# Le .deb est posé par la CI à côté de l'étage (stage-bpm/bpm-escrime.deb) : pi-gen n'exporte pas les
# variables de son fichier config vers les scripts d'étage. BPM_DEB reste un remplacement explicite.
BPM_DEB="${BPM_DEB:-../bpm-escrime.deb}"
[ -f "$BPM_DEB" ] || { echo "image refusée : .deb arm64 introuvable ($BPM_DEB)" >&2; exit 1; }
# Image arm64 : le .deb doit l'être aussi
[ "$(dpkg-deb -f "$BPM_DEB" Architecture)" = "arm64" ] || { echo "image refusée : le .deb n'est pas arm64" >&2; exit 1; }
install -m 644 "$BPM_DEB" "${ROOTFS_DIR}/tmp/bpm-escrime.deb"
install -m 644 files/52bpm-unattended-security-only "${ROOTFS_DIR}/etc/apt/apt.conf.d/52bpm-unattended-security-only"
on_chroot <<'CHROOT'
apt-get install -y /tmp/bpm-escrime.deb unattended-upgrades
rm -f /tmp/bpm-escrime.deb
id bpm >/dev/null 2>&1 || useradd --system --home-dir /var/lib/bpm-escrime --shell /usr/sbin/nologin bpm
# Le dossier parent appartient à root : bpm ne peut ni renommer ni remplacer staging/ et rollback/.
# bpm n'écrit que dans ses sous-dossiers (réglages, base, sauvegardes, boîte de dépôt des mises à jour)
install -d -o root -g root -m 755 /var/lib/bpm-escrime
install -d -o bpm -g bpm /var/lib/bpm-escrime/.config /var/lib/bpm-escrime/.cache /var/lib/bpm-escrime/Documents /var/lib/bpm-escrime/update
install -d -o root -g root -m 700 /var/lib/bpm-escrime/staging /var/lib/bpm-escrime/rollback
CHROOT
# Paquet courant = celui de l'image, pour que le premier retour arrière soit possible
install -o root -g root -m 600 "$BPM_DEB" "${ROOTFS_DIR}/var/lib/bpm-escrime/rollback/current.deb"
on_chroot <<'CHROOT'
systemctl enable bpm-escrime-init.service bpm-escrime-server.service bpm-escrime-update.path unattended-upgrades
systemctl disable ssh 2>/dev/null || true
CHROOT
