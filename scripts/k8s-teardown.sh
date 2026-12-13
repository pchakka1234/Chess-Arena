#!/usr/bin/env bash
# Removes Chess Arena from the local cluster. Deleting the namespace also deletes the database volume.
set -euo pipefail
CONTEXT="${KUBE_CONTEXT:-docker-desktop}"
read -r -p "Delete namespace chess-arena and all of its data? [y/N] " answer
[[ "$answer" == "y" || "$answer" == "Y" ]] || { echo "Cancelled."; exit 0; }
kubectl --context "$CONTEXT" delete namespace chess-arena
