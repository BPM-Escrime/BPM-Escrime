#!/bin/bash -e
# Étage pi-gen : installe le .deb arm64 de la même version, active le service. Aucun code propre,
# aucun compte avec mot de passe, aucune clé SSH ; SSH reste désactivé.
: "${BPM_DEB:?chemin du .deb arm64 (artefact de la release)}"
install -m 644 "$BPM_DEB" "${ROOTFS_DIR}/tmp/bpm-escrime.deb"
on_chroot <<'CHROOT'
apt-get install -y /tmp/bpm-escrime.deb unattended-upgrades
rm -f /tmp/bpm-escrime.deb
id bpm >/dev/null 2>&1 || useradd --system --home-dir /var/lib/bpm-escrime --shell /usr/sbin/nologin bpm
install -d -o bpm -g bpm /var/lib/bpm-escrime /var/lib/bpm-escrime/update /var/lib/bpm-escrime/rollback
install -d /usr/lib/bpm-escrime
CHROOT
install -m 755 files/bpm-escrime-apply-update "${ROOTFS_DIR}/usr/lib/bpm-escrime/bpm-escrime-apply-update"
install -m 644 files/bpm-escrime-server.service files/bpm-escrime-update.path files/bpm-escrime-update.service "${ROOTFS_DIR}/etc/systemd/system/"
cp "$BPM_DEB" "${ROOTFS_DIR}/var/lib/bpm-escrime/rollback/current.deb"
on_chroot <<'CHROOT'
chown -R bpm:bpm /var/lib/bpm-escrime
systemctl enable bpm-escrime-server.service bpm-escrime-update.path unattended-upgrades
systemctl disable ssh 2>/dev/null || true
CHROOT
