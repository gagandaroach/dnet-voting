#!/usr/bin/env bash
# Build the image straight into k3s containerd (no registry), then
# helm upgrade --install onto the dekho.dev cluster.
#
# Deploy model: client → :443 → Traefik (websecure, *.dekho.dev wildcard TLS)
#   → Ingress (host dnet-voting.dekho.dev) → Service → vote pod (port 3000).
# Ballots persist on a zfs-bh-cache RWO PVC pinned to blackhole.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
REPO_ROOT=$(cd "$HERE/.." && pwd)
NS=dnet-voting
RELEASE=dnet-voting
IMAGE=dnet-voting:latest

echo "==> building image $IMAGE into k3s containerd (k8s.io namespace)"
sudo nerdctl --namespace k8s.io build \
  -f "$REPO_ROOT/Dockerfile" \
  -t "$IMAGE" \
  "$REPO_ROOT"

kubectl get ns "$NS" >/dev/null 2>&1 || kubectl create ns "$NS"

helm upgrade --install "$RELEASE" "$HERE" -n "$NS"
kubectl -n "$NS" rollout status "deploy/$RELEASE" --timeout=120s

echo
echo "=== dnet-voting ==="
echo "In-cluster:  http://$RELEASE.$NS.svc.cluster.local"
echo "Public:      https://dnet-voting.dekho.dev"
echo "  vote:      https://dnet-voting.dekho.dev/"
echo "  results:   https://dnet-voting.dekho.dev/results"
