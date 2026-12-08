#!/usr/bin/env bash
# usage: scripts/upload-dataset.sh <file.csv> <email> [base_url]
# Logs in like the web app does, then uploads the CSV to POST /api/uploads.
set -euo pipefail
FILE=${1:?usage: upload-dataset.sh <file.csv> <email> [base_url]}
EMAIL=${2:?email}
BASE=${3:-http://localhost:8080}
[ -f "$FILE" ] || { echo "No such file: $FILE"; exit 1; }

read -rsp "Password for $EMAIL: " PW; echo
JAR=$(mktemp); trap 'rm -f "$JAR"' EXIT
H='X-Requested-With: hopn-web'   # the CSRF header the API requires

json=$(EMAIL="$EMAIL" PW="$PW" python3 -c 'import json,os;print(json.dumps({"email":os.environ["EMAIL"],"password":os.environ["PW"]}))')
code=$(curl -sS -c "$JAR" -H "$H" -H 'Content-Type: application/json' -d "$json" -o /dev/null -w '%{http_code}' "$BASE/api/auth/login")
[ "$code" = 200 ] || { echo "Login failed (HTTP $code)"; exit 1; }

curl -sS -b "$JAR" -H "$H" -F "file=@$FILE;type=text/csv" "$BASE/api/uploads" \
 | python3 -c 'import json,sys
d=json.load(sys.stdin)
if "upload" in d: print(d["upload"]["fileName"], d["upload"]["counts"])
else: print("Upload failed:", d)'
