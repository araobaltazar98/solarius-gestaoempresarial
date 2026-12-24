#!/bin/sh
# Backup diário do banco e dos arquivos. Restaurar: ver README.
set -u
while true; do
  export PGPASSWORD="$(cat /secrets/db_password)"
  d=$(date +%Y-%m-%d_%H%M)
  if pg_dump -h solarius-db -U postgres -Fc solarius -f "/backups/db_$d.tmp" && mv "/backups/db_$d.tmp" "/backups/db_$d.dump" \
     && tar czf "/backups/files_$d.tmp" -C /files . && mv "/backups/files_$d.tmp" "/backups/files_$d.tar.gz"; then echo "backup ok: $d"; else echo "ERRO no backup: $d"; fi
  # Só apaga os antigos se existir um backup recente
  [ -n "$(find /backups -name 'db_*.dump' -mtime -2)" ] && find /backups -type f -mtime +"${KEEP_DAYS:-14}" -delete
  sleep 86400
done
