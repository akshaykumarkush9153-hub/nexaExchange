#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEST="$ROOT/data/backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
NAME="nexaexchange-$STAMP.db"

mkdir -p "$DEST"
cd "$ROOT"

docker compose exec -T app node --input-type=module -e "
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('/data/nexaexchange.db');
db.exec(\"VACUUM INTO '/data/backups/$NAME'\");
db.close();
"

find "$DEST" -type f -name 'nexaexchange-*.db' -mtime +30 -delete
echo "Backup created: $DEST/$NAME"
