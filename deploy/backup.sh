#!/bin/sh
# Sauvegarde logique de la base + objets (documents). À planifier (cron) et à copier HORS du serveur.
# Usage : ./deploy/backup.sh [dossier_destination]
set -eu
DEST="${1:-./backups}"; STAMP="$(date +%Y%m%d-%H%M%S)"; mkdir -p "$DEST"
docker compose exec -T db pg_dump -U postgres -Fc sangocertchain > "$DEST/db-$STAMP.dump"
docker compose exec -T minio sh -c 'cd /data && tar -cf - .' > "$DEST/objects-$STAMP.tar"
echo "Sauvegarde écrite dans $DEST (db-$STAMP.dump, objects-$STAMP.tar)"
# Restauration base : docker compose exec -T db pg_restore -U postgres -d sangocertchain --clean --if-exists < db-XXXX.dump
