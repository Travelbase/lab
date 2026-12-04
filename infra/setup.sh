#!/usr/bin/env bash
# One-time setup of the GCP project travelbase-lab. Safe to run again: every step
# skips what already exists. Run by a lab admin with owner rights; never by CI.
#
#   bash infra/setup.sh
#
# Secrets are created empty here and filled by hand (see the end). Nothing secret
# is in this file.
set -euo pipefail

P=travelbase-lab
PN=745697133415
R=europe-west1
APPS=travelbase-apps                       # where the gateway image and Amigo's Logto secret live
GATEWAY_TAG="${GATEWAY_TAG:-a38a2c1bed24e14bec9db17f5666a8a7bf000111}"   # an apps-gateway build from travelbase-apps main
GATEWAY_SRC="europe-west1-docker.pkg.dev/$APPS/cloud-run-source-deploy/apps-gateway:$GATEWAY_TAG"
GATEWAY_IMAGE="europe-west1-docker.pkg.dev/$P/images/apps-gateway:$GATEWAY_TAG"
DOMAIN=lab.travelbase.eu
BUCKET=travelbase-lab-registry
FIRST_IPS="${FIRST_IPS:-91.183.202.96/32}" # the office

g() { gcloud --project "$P" "$@"; }
# IAM policy writes collide with Google's own service-agent setup on a new project.
retry() { local n; for n in 1 2 3 4 5; do "$@" && return 0; sleep $((n * 5)); done; return 1; }
exists() { "$@" >/dev/null 2>&1; }
sa() { echo "$1@$P.iam.gserviceaccount.com"; }

# Every API the deployer calls. An admin's own gcloud may bill another project's
# quota and never notice one is off; the deployer then fails (iam was, 2026-12-03).
echo "== apis"
g services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com run.googleapis.com artifactregistry.googleapis.com \
  firestore.googleapis.com secretmanager.googleapis.com compute.googleapis.com storage.googleapis.com

echo "== service accounts"
for s in lab-gateway lab-portal lab-deployer; do
  exists g iam service-accounts describe "$(sa $s)" || g iam service-accounts create "$s" --display-name "$s"
done

echo "== image registry and registry bucket"
exists g artifacts repositories describe images --location "$R" ||
  g artifacts repositories create images --location "$R" --repository-format docker --description "Lab images"
exists gcloud storage buckets describe "gs://$BUCKET" ||
  gcloud storage buckets create "gs://$BUCKET" --project "$P" --location "$R" --uniform-bucket-level-access --public-access-prevention

echo "== firestore"
exists g firestore databases describe --database="(default)" ||
  g firestore databases create --location "$R" --type firestore-native

echo "== roles"
bind() { retry g projects add-iam-policy-binding "$P" --member "serviceAccount:$(sa "$1")" --role "$2" --condition None --quiet >/dev/null; }
bind lab-gateway roles/run.invoker                       # the only one that may call projects and the portal
bind lab-portal roles/datastore.user
bind lab-deployer roles/run.developer

# Each project gets its own service account and Firestore database, prj-<id>,
# made by the deploy workflow on its first deploy. For that the deployer may
# create service accounts and databases, run services as those accounts, read
# secret names (never values), and grant one role: datastore.user, which the
# workflow holds to the project's own database with a condition.
bind lab-deployer roles/iam.serviceAccountCreator
bind lab-deployer roles/iam.serviceAccountUser
bind lab-deployer roles/secretmanager.viewer
exists g iam roles describe labDatabaseCreator ||
  g iam roles create labDatabaseCreator --title "Lab database creator" \
    --permissions datastore.databases.create,datastore.databases.get,datastore.databases.getMetadata,datastore.operations.get
bind lab-deployer "projects/$P/roles/labDatabaseCreator"
# From a file: --condition splits on commas, and this expression has one.
cond=$(mktemp)
cat > "$cond" <<'YAML'
title: only datastore.user
expression: api.getAttribute('iam.googleapis.com/modifiedGrantsByRole', []).hasOnly(['roles/datastore.user'])
YAML
retry g projects add-iam-policy-binding "$P" --member "serviceAccount:$(sa lab-deployer)" --role roles/resourcemanager.projectIamAdmin \
  --condition-from-file "$cond" --quiet >/dev/null
rm -f "$cond"

exists g iam roles describe labArmorEditor ||
  g iam roles create labArmorEditor --title "Lab Cloud Armor editor" \
    --permissions compute.securityPolicies.get,compute.securityPolicies.update,compute.globalOperations.get
bind lab-portal "projects/$P/roles/labArmorEditor"

for s in lab-portal lab-gateway; do
  g iam service-accounts add-iam-policy-binding "$(sa $s)" --member "serviceAccount:$(sa lab-deployer)" --role roles/iam.serviceAccountUser --quiet >/dev/null
done
g artifacts repositories add-iam-policy-binding images --location "$R" --member "serviceAccount:$(sa lab-deployer)" --role roles/artifactregistry.writer --quiet >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$(sa lab-deployer)" --role roles/storage.objectAdmin --quiet >/dev/null
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$(sa lab-deployer)" --role roles/storage.legacyBucketReader --quiet >/dev/null  # rsync reads the bucket itself
for s in lab-gateway lab-portal; do
  gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$(sa $s)" --role roles/storage.objectViewer --quiet >/dev/null
done

# The gateway signs in with Amigo's Logto app; its secret stays in travelbase-apps.
gcloud secrets add-iam-policy-binding portal-logto-app-secret --project "$APPS" \
  --member "serviceAccount:$(sa lab-gateway)" --role roles/secretmanager.secretAccessor --quiet >/dev/null

echo "== secrets (values are set by hand)"
for s in lab-gateway-session-secret lab-github-app-private-key lab-github-client-secret; do
  exists g secrets describe "$s" || g secrets create "$s" --replication-policy automatic
done
g secrets add-iam-policy-binding lab-gateway-session-secret --member "serviceAccount:$(sa lab-gateway)" --role roles/secretmanager.secretAccessor --quiet >/dev/null
for s in lab-github-app-private-key lab-github-client-secret; do
  g secrets add-iam-policy-binding "$s" --member "serviceAccount:$(sa lab-portal)" --role roles/secretmanager.secretAccessor --quiet >/dev/null
done
if ! exists g secrets versions describe latest --secret lab-gateway-session-secret; then
  openssl rand -base64 32 | tr -d '\n' | g secrets versions add lab-gateway-session-secret --data-file=-
fi

echo "== github deploys without keys (workload identity federation)"
exists g iam workload-identity-pools describe github --location global ||
  g iam workload-identity-pools create github --location global --display-name "GitHub Actions"
REPO_ID=$(gh api repos/Travelbase/lab --jq .id)
exists g iam workload-identity-pools providers describe lab-main --location global --workload-identity-pool github ||
  g iam workload-identity-pools providers create-oidc lab-main --location global --workload-identity-pool github \
    --issuer-uri https://token.actions.githubusercontent.com \
    --attribute-mapping "google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref" \
    --attribute-condition "assertion.repository_id == '$REPO_ID' && assertion.ref == 'refs/heads/main'"
g iam service-accounts add-iam-policy-binding "$(sa lab-deployer)" --role roles/iam.workloadIdentityUser \
  --member "principalSet://iam.googleapis.com/projects/$PN/locations/global/workloadIdentityPools/github/attribute.repository_id/$REPO_ID" --quiet >/dev/null

echo "== cloud armor: deny everyone, allow the listed IPs"
if ! exists g compute security-policies describe lab-allowlist; then
  g compute security-policies create lab-allowlist --description "Lab allow list; allow rules are managed by the Lab portal"
  g compute security-policies rules update 2147483647 --security-policy lab-allowlist --action deny-403
  g compute security-policies rules create 1000 --security-policy lab-allowlist --action allow \
    --src-ip-ranges "$FIRST_IPS" --description "lab allow list (managed by the Lab portal)"
fi

echo "== gateway"
# The same apps-gateway image, copied into the lab's own registry so the lab never reads travelbase-apps' images.
gcloud container images add-tag "$GATEWAY_SRC" "$GATEWAY_IMAGE" --quiet
g run deploy lab-gateway --region "$R" --image "$GATEWAY_IMAGE" \
  --service-account "$(sa lab-gateway)" \
  --ingress internal-and-cloud-load-balancing --allow-unauthenticated \
  --cpu 1 --memory 512Mi --min-instances 0 --max-instances 3 \
  --add-volume name=registry,type=cloud-storage,bucket="$BUCKET",readonly=true \
  --add-volume-mount volume=registry,mount-path=/registry \
  --set-env-vars "BASE_URL=https://$DOMAIN,LOGTO_ENDPOINT=https://auth.travelbase.eu,LOGTO_APP_ID=kmm6akmjsgf3siyimm768,REGISTRY_DIR=/registry,PORTAL_SERVICE=lab-portal,RUN_URL_SUFFIX=${RUN_URL_SUFFIX:-fk3mbmpf3q-ew},UPSTREAM_AUTH=idtoken,LAUNCHER_SRC=" \
  --set-secrets "LOGTO_APP_SECRET=projects/245645829352/secrets/portal-logto-app-secret:latest,SESSION_SECRET=lab-gateway-session-secret:latest" \
  --labels app=lab-gateway,lab=infra --quiet

echo "== load balancer"
exists g compute addresses describe lab-ip --global || g compute addresses create lab-ip --global --ip-version IPV4
exists g compute network-endpoint-groups describe lab-gateway-neg --region "$R" ||
  g compute network-endpoint-groups create lab-gateway-neg --region "$R" --network-endpoint-type serverless --cloud-run-service lab-gateway
if ! exists g compute backend-services describe lab-backend --global; then
  g compute backend-services create lab-backend --global --load-balancing-scheme EXTERNAL_MANAGED
  g compute backend-services add-backend lab-backend --global --network-endpoint-group lab-gateway-neg --network-endpoint-group-region "$R"
fi
g compute backend-services update lab-backend --global --security-policy lab-allowlist
exists g compute url-maps describe lab --global || g compute url-maps create lab --default-service lab-backend --global
exists g compute ssl-certificates describe lab-cert --global ||
  g compute ssl-certificates create lab-cert --domains "$DOMAIN" --global
exists g compute target-https-proxies describe lab-https --global ||
  g compute target-https-proxies create lab-https --url-map lab --ssl-certificates lab-cert --global
exists g compute forwarding-rules describe lab-https --global ||
  g compute forwarding-rules create lab-https --global --load-balancing-scheme EXTERNAL_MANAGED \
    --address lab-ip --target-https-proxy lab-https --ports 443

echo
echo "DNS: point $DOMAIN (A record) at $(g compute addresses describe lab-ip --global --format='value(address)')"
echo "Then fill lab-github-app-private-key and lab-github-client-secret once the GitHub App exists."
