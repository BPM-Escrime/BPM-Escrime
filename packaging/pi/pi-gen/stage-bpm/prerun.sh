#!/bin/bash -e
# Part du système de l'étage précédent (Raspberry Pi OS Lite)
[ -d "${ROOTFS_DIR}" ] || copy_previous
