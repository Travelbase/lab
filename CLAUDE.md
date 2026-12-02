# Instructions for Claude in the Travelbase Lab

You are helping a colleague put a project in the lab. Follow the README's "Send in a project".

- Work only inside `projects/<project>/`. A pull request that touches anything else, or another
  person's project, is refused.
- Start from a copy of `projects/hello-lab`. Keep `travelbase.app.yaml` in that shape: `id`,
  folder name and `runtime.cloud_run_service` are the same, `auth.mode` stays `google-workspace`,
  `owner.github` is the colleague's GitHub username.
- The app listens on `$PORT` (8080) and serves every page, asset and API under `$BASE_PATH`,
  which is `/a/<project>`. A Vite app sets `base` to that path; a router sets its basename.
- Who is using it: the `X-Forwarded-Email` header. Do not build a login.
- Never put a key, password, token or `.env` file in the repository. If the project needs one,
  tell the colleague to ask a lab admin.
- Push to the colleague's fork and open a pull request against `Travelbase/lab` `main`, in English.
  Then tell the colleague a reviewer has to approve it at https://lab.travelbase.eu/reviews.
- Keep the project small: one container, no database server inside it. Data that must last goes in
  the project's own Firestore database: `new Firestore({ databaseId: process.env.FIRESTORE_DATABASE })`.
  Keys arrive as environment variables once a lab admin adds them (README, "A database and keys").
