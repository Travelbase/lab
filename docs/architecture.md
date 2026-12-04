# Architecture

```
browser
  -> lab.travelbase.eu: global HTTPS load balancer
       Cloud Armor policy lab-allowlist: allowed IPs pass, everything else 403
  -> lab-gateway (Cloud Run, ingress from the load balancer only)
       the apps-gateway image, unchanged: Logto sign-in on the
       Amigo tenant, @travelbase.eu only, routes /a/<id>/* by the registry
  -> /a/<id>/*  -> Cloud Run service <id> (private, only the gateway may call it)
  -> everything else -> lab-portal (private): projects, reviews, me, settings
```

Everything runs in its own GCP project, `travelbase-lab`, apart from production and from
`travelbase-apps`.

## The gateway

`lab-gateway` runs the same image as `apps-gateway`, pinned by tag in `infra/setup.sh` and copied into the lab's own registry, so the lab never reads travelbase-apps' images. The
lab only sets its environment: `BASE_URL=https://lab.travelbase.eu`, the lab's run.app
suffix, `PORTAL_SERVICE=lab-portal`, no Thing Tracker tab, no page views yet, and
`REGISTRY_DIR` on a read-only mount of the bucket `travelbase-lab-registry`. The deploy
workflow fills that bucket with the manifests of the projects that have a running service and
then rolls the gateway, which reads the registry at start.

The gateway signs in with Amigo's Logto application, which lists
`https://lab.travelbase.eu/callback` as a redirect URI.

## The wall

1. A builder's pull request comes from a fork. Its `checks` job gets no secrets and no cloud
   access; it only gives early feedback.
2. The portal decides. On **Approve and go live** it checks, with main's code and GitHub's own
   record of the pull request: the approver is a reviewer, the author linked this GitHub account
   and is a builder, every file sits in a project the author owns, the manifests are valid, and the
   `checks` job passed on exactly this commit.
3. It then sets the `lab/approval` status on that commit and merges it. Main's ruleset requires
   `checks` and `lab/approval`, so a commit pushed after the approval cannot be merged.
4. The deploy workflow on main signs in through Workload Identity Federation (no key; the
   provider accepts only `Travelbase/lab` on `refs/heads/main`) and builds each project before it
   signs in, so build steps never see a credential.

## Isolation

- One Cloud Run service per project, each in Cloud Run's gVisor sandbox.
- Each project runs as its own service account, `prj-<id>@`. Its only role is `datastore.user`,
  held by an IAM condition to its own Firestore database, `prj-<id>`. It cannot read another
  project's database or the portal's `(default)` one.
- The deploy workflow makes the account and the database on a project's first deploy, and keeps
  them after that. Removing a project deletes only its service; a lab admin deletes the database
  by hand once nobody needs the data (`gcloud firestore databases delete --database prj-<id>`,
  after turning off its delete protection).
- Keys: a lab admin makes the secret `prj-<id>--<name>` and grants `secretAccessor` on it to
  `prj-<id>@` only. The next deploy hands it to the service as the variable `NAME` (dashes become
  underscores). The deployer lists secret names but cannot read a value.

  ```bash
  printf %s "$VALUE" | gcloud secrets create prj-<id>--front-api-token --project travelbase-lab --data-file=-
  gcloud secrets add-iam-policy-binding prj-<id>--front-api-token --project travelbase-lab \
    --member serviceAccount:prj-<id>@travelbase-lab.iam.gserviceaccount.com --role roles/secretmanager.secretAccessor
  ```

- The deployer may grant one role on the project, `datastore.user` (an IAM condition on its
  `projectIamAdmin`), so a change to the workflow cannot hand out anything wider.
- A project name is at most 26 characters with no double dash: `prj-<id>` must fit Google's
  30-character limit on service account names, and one project's secret prefix must never start
  another's.
- Only `lab-gateway@` holds `run.invoker`. Projects keep normal outbound internet.

## The portal

`portal/`, a small Node server. Data in Firestore: `people` (roles and GitHub links),
`settings/access` (allowed IPs), `audit`, and the board's `board_*` collections (see
`portal/src/board/store.mjs`). The board is the portal's home page: every project and idea,
from idea to live, with its team, feedback and notes. Lab admins are its admins. Saving the IP list rewrites the Cloud Armor allow
rules (priorities 1000-1099; new rules first, old ones removed after) and refuses a list that
would lock out the admin saving it. GitHub goes through the "Travelbase Lab" GitHub App, whose
private key and client secret live in Secret Manager.
