#!/bin/zsh
# An empty dotop on this computer, its stand-in model, and the camera: ./film.sh <empty folder for the data>
cd ${0:A:h}; D=${1:?folder}; rm -rf $D/data; mkdir -p $D/data
node model.mjs 4210 > $D/model.log 2>&1 & M=$!
DATA_DIR=$D/data PORT=4266 AI_COMPAT_URL=http://127.0.0.1:4210/v1 AI_COMPAT_KEY=local AI_COMPAT_MODEL=deepseek-chat MAIL_TRANSPORT=console REQUIRE_EMAIL=0 DATABASE_URL= AUTH_LIMIT=500 STEAM_SYNC=0 CLOUD_CUSTOM_BASE_LOCAL=1 CLOUD_VAULT_KEY=local-preview-vault node ../../site/server/index.mjs --port 4266 > $D/server.log 2>&1 & W=$!
sleep 2; node capture.mjs; R=$?; kill $M $W; exit $R
