#!/usr/bin/env bash
# Run from the repository root after building backend/Dockerfile as fromistargram-api:ci.
set -euo pipefail
api_image=${API_IMAGE:-fromistargram-api:ci}
nginx_image=${NGINX_IMAGE:-nginx:alpine}
temp_dir=$(mktemp -d)
network=thumb-test-$$
cleanup() {
  docker rm -f "$network-cache" "$network-origin" "$network-api" >/dev/null 2>&1 || true
  docker network rm "$network" >/dev/null 2>&1 || true
  rm -rf "$temp_dir"
}
trap cleanup EXIT
docker network create "$network" >/dev/null
mkdir -p "$temp_dir/data/uploaded/20261202"
# The origin represents a stored transform that remains available after the original is gone.
echo 'server { listen 8000; location / { return 200 "stored thumbnail"; } }' > "$temp_dir/origin.conf"
docker run -d --name "$network-origin" --network "$network" --network-alias imagor --network-alias imagorvideo \
  -v "$temp_dir/origin.conf:/etc/nginx/conf.d/default.conf:ro" "$nginx_image" >/dev/null
docker run -d --name "$network-api" --network "$network" --network-alias api \
  -v "$temp_dir/data:/data:ro" -e DATA_ROOT=/data "$api_image" \
  node --input-type=module -e "import Fastify from 'fastify'; import {registerImageProxyRoutes} from './dist/routes/imageProxy.js';
    const app=Fastify(); await registerImageProxyRoutes(app); await app.listen({port:4000,host:'0.0.0.0'});" >/dev/null
docker run -d --name "$network-cache" --network "$network" -p 127.0.0.1::80 \
  -v "$PWD/nginx/default.conf:/etc/nginx/conf.d/default.conf:ro" "$nginx_image" >/dev/null
host=$(docker port "$network-cache" 80/tcp)
for kind in images videos; do
  ext=jpg
  if [[ "$kind" == videos ]]; then ext=mp4; fi
  source_path="uploaded/20261202/file.$ext"
  touch "$temp_dir/data/$source_path"
  encoded=$(printf %s "$source_path" | base64 | tr '+/' '-_' | tr -d '=\n')
  url="http://$host/thumb/$kind/unsafe/fit-in/240x240/filters:format(jpeg)/b64:$encoded"
  curl -fsS --retry 15 --retry-all-errors --retry-delay 1 "$url" >/dev/null
  curl -fsS -D "$temp_dir/headers" -o "$temp_dir/body" "$url"
  grep -qi 'x-cache-status: HIT' "$temp_dir/headers"
  grep -qi 'cache-control: private, no-store' "$temp_dir/headers"
  grep -q 'stored thumbnail' "$temp_dir/body"
  rm "$temp_dir/data/$source_path"
  code=$(curl -sS -o "$temp_dir/body" -w '%{http_code}' "$url")
  [[ "$code" == 404 ]]
  ! grep -q 'stored thumbnail' "$temp_dir/body" || exit 1
done
echo 'Previously cached image and video URLs return 404 after original removal.'
