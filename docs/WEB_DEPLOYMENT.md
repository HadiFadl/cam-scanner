# GitHub Pages deployment

No site is published by pushing the development branch. Browser CI builds the static artifact with pinned actions, verifies OCR resources and runs tests against /cam-scanner/. The deployment workflow is manual and accepts only main.

After explicit approval to merge and publish, configure Settings → Pages → GitHub Actions and restrict the github-pages environment to main with a reviewer. Run Deploy approved web edition from main. Verify the reported site URL, service-worker scope and correct worker MIME types. Test direct hash navigation, reload, OCR, offline caching, updates and PDF downloads using synthetic fixtures. Retain the previous tested build for rollback. If rollback is needed, redeploy a reviewed revert on main. Never clear IndexedDB during rollback.
