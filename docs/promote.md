# From lab to app

A lab project already has what an app on apps.travelbase.eu needs: the manifest, a container
that serves under `/a/<id>/`, and no login of its own. Moving it:

1. Make the app's own repository with the project's history:
   `scripts/promote.sh <id>` creates `Travelbase/app-<id>` (private) from `projects/<id>`.
2. In `travelbase-apps`, copy `projects/<id>/travelbase.app.yaml` to `registry/<id>.yaml`, set
   `runtime.gcp_project: travelbase-apps`, drop `owner.github`, add the logo, and open a pull
   request there.
3. Give the new repository the deploy workflow from `travelbase-apps/templates/`.
4. Once it runs on apps.travelbase.eu, remove `projects/<id>` from the lab with a pull request.
