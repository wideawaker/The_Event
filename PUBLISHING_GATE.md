# GitHub Pages publishing gate

The book pages must be live and verified before any social automation work begins.

## Deployment model

Use the existing public project repository `wideawaker/The_Event`. Put this site's files at the repository root. The included `.github/workflows/pages.yml` deploys that repository to GitHub Pages on pushes to `main` and on manual workflow dispatch. The expected default project-site URL is `https://wideawaker.github.io/The_Event/`.

This same-repository Pages workflow uses the built-in `GITHUB_TOKEN` permissions for Pages deployment; it does not need a cross-repository personal access token. A separate workflow in the X-bot source repository that pushes to the Pages repository would require a separately authorized credential and is not included.

The repository exists but is currently empty. The available GitHub integration can read it but cannot push site files or configure Pages settings. Do not consider the site live until an authorized maintainer pushes these files and enables GitHub Actions as the Pages deployment source.

## Required sequence

1. Push this static site's files to the `main` branch of `wideawaker/The_Event`.
2. In repository settings, enable GitHub Pages with GitHub Actions as its build/deployment source. The included workflow will publish on subsequent pushes or manual dispatch.
3. Record the final HTTPS URLs for the hub, *The Event*, and *Escape Velocity*.
4. Verify that each page loads publicly over HTTPS, displays its correct book title and cover, and links correctly to the hub and the other book page.
5. Check the pages at a narrow mobile viewport and confirm the page titles, descriptions, and images load.
6. Add the verified hub URL to any human-reviewed social drafts.
7. Only after steps 1–6 pass may social automation work be considered. Do not deploy X API code or enable auto-publishing or auto-replies as part of this gate.

## Current status

- Static HTML pages and styles: prepared locally.
- Pages deployment workflow: prepared locally in the dedicated site bundle; not pushed or run.
- Public GitHub Pages deployment: not configured or verified; repository `wideawaker/The_Event` is empty.
- Social automation code: not modified or deployed.
- Required before deployment: an authorized maintainer must push the local site bundle and enable Pages deployment in the repository settings.
