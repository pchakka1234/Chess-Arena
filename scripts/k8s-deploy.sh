#!/usr/bin/env bash
# Builds the Chess Arena images and deploys them to the local Docker Desktop Kubernetes cluster.
#   ./scripts/k8s-deploy.sh            build images and deploy
#   ./scripts/k8s-deploy.sh --no-build deploy existing images
# Afterwards open http://localhost:30300.
set -euo pipefail
cd "$(dirname "$0")/.."

CONTEXT="${KUBE_CONTEXT:-docker-desktop}"
NS=chess-arena
kc() { kubectl --context "$CONTEXT" "$@"; }

if [[ "${1:-}" != "--no-build" ]]; then
  echo "==> Building images"
  docker build -t chess-arena-backend:local backend
  docker build -t chess-arena-frontend:local frontend
fi

echo "==> Applying namespace and config"
kc apply -f k8s/00-namespace.yaml
kc apply -f k8s/10-config.yaml

# Create the database Secret once with a random password; keep it on later deploys so the
# password stays in step with the data already on the volume.
if ! kc -n "$NS" get secret chess-arena-db >/dev/null 2>&1; then
  echo "==> Creating database secret"
  kc -n "$NS" create secret generic chess-arena-db \
    --from-literal=username=chess_arena \
    --from-literal=password="$(openssl rand -hex 24)"
  kc -n "$NS" label secret chess-arena-db app.kubernetes.io/part-of=chess-arena
fi

echo "==> Deploying PostgreSQL, backend and frontend"
kc apply -f k8s/20-postgres.yaml
kc apply -f k8s/30-backend.yaml
kc apply -f k8s/40-frontend.yaml

# Pick up freshly built images that reuse the :local tag.
if [[ "${1:-}" != "--no-build" ]]; then
  kc -n "$NS" rollout restart deployment/backend deployment/frontend
fi

echo "==> Waiting for rollouts"
kc -n "$NS" rollout status statefulset/postgres --timeout=180s
kc -n "$NS" rollout status deployment/backend --timeout=300s
kc -n "$NS" rollout status deployment/frontend --timeout=120s

kc -n "$NS" get pods,svc,pvc
echo
echo "Chess Arena is running at http://localhost:30300"
