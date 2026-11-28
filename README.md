# Travelbase Lab

A private place where colleagues run what they build with Claude, before it is ready for
[apps.travelbase.eu](https://apps.travelbase.eu). The lab lives at **https://lab.travelbase.eu**.

- Only the IPs on the lab's allow list reach it. Everyone else gets a 403, not even a sign-in page.
- You sign in with your Travelbase account, the same one as Amigo.
- Every project runs in its own container and cannot see or reach another project.
- This repository is public and holds no keys or secrets. Nothing goes live until a reviewer approves it in the lab.

## Send in a project

You need a GitHub account (a free one is fine) and the **builder** role in the lab. Ask a lab admin for the role.

1. Open https://lab.travelbase.eu/me (Profile) and click **Link GitHub**.
2. Fork this repository.
3. Copy `projects/hello-lab` to `projects/<your-project>`. The name is 3-30 lowercase letters,
   digits and dashes, and must not start with `lab-`.
4. In `travelbase.app.yaml`, set `id`, `name` and `runtime.cloud_run_service` to your project name,
   and `owner.github` to your GitHub username.
5. Your app listens on `$PORT` and serves everything under `/a/<your-project>/`
   (`$BASE_PATH` holds that path). The signed-in colleague's address arrives in the
   `X-Forwarded-Email` header.
6. Open a pull request against `main`. Change only your own folder.
7. A reviewer reads the code and clicks **Approve and go live** on https://lab.travelbase.eu/reviews.
   A few minutes later it runs at `https://lab.travelbase.eu/a/<your-project>/`.

Every later change goes the same way: a pull request, a review, then live.

## What the lab refuses

- Changes outside your own `projects/<name>/` folder, or to someone else's project.
- Anything that looks like a key, password or token (checked with gitleaks).
- A manifest that takes the project out from behind the Travelbase sign-in.
- Symlinks, and files over 5 MB.

Need an API key in your project? Ask a lab admin. Keys go in Google Secret Manager, never in git.

## Roles

| Role | Can |
|------|-----|
| everyone signed in | open lab projects |
| builder | link a GitHub account and send in projects |
| reviewer | approve a builder's pull request, which puts it live |
| admin | edit the allowed IPs and the roles, approve their own work, change the lab itself |

## From lab to app

A project uses the same manifest and the same `/a/<id>/` path as an app on apps.travelbase.eu,
so moving it there is a copy. See [docs/promote.md](docs/promote.md).

## How it is built

See [docs/architecture.md](docs/architecture.md).
