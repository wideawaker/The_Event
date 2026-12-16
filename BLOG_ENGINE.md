# Static, headless book-blog engine

## Architecture

- `content/books.json` is the small, local catalog and source-notes database. Its initial notes are adapted from the book pages; no full manuscript is read or sent.
- `tools/generate_blog.py generate` loads `GEMINI_API_KEY` from the project-root `.env`, falling back to the user's home-directory `.env`, and calls Google GenAI with `gemini-3.5-flash-lite` from the author's machine. It sends only the selected book's catalog fields and approved source notes. The LLM proposes an original article, keywords, a distinct angle, and an image prompt.
- Generated text is checked against the required article schema and retries up to three times with validation feedback. This is a structural check, not an automated fact check.
- With `--images`, the pipeline first reuses a valid matching image under `publish/blog-drafts/assets/`. Only if there is no usable asset does it call Google's Gemini image-generation endpoint using Gemini 3.1 Flash Lite Image. Published images are labeled as AI-generated.
- Generated JSON stays in `publish/blog-drafts/`, outside the website root. If image generation fails, the text draft is retained. The `image` command retries only the image step and also reuses an existing valid asset.
- Generation remains private by default. `--deploy` is an explicit opt-in that requires valid text and an image, publishes the static files, then commits and pushes only those blog files. Git deployment requires an installed Git CLI, `publish/book-hub` to be the Git repository root, a synchronized upstream branch, and no staged or conflicting public-blog changes. Mechanical validation does not replace editorial review.
- The publish step safely escapes article text, creates canonical/social metadata and validated `BlogPosting` JSON-LD, and rebuilds the static blog index.
- The public site remains static in `publish/book-hub`. It can continue through the existing GitHub Pages workflow, or be deployed as a static project on Vercel or Netlify's free tier. No hosted database, serverless API, scheduled job, or public API secret is needed.

The local JSON catalog is the current editorial database. To add manuscript-derived source material, add only a short, specifically approved research note to the appropriate `source_notes` field. Do not add a chapter or full manuscript unless you intentionally approve sending that selected text to the configured LLM provider. The image provider receives the generated image prompt, not the manuscript notes.

## Local use

Use Python 3.9 or later. Install the Google GenAI SDK and dotenv loader:

```powershell
python -m pip install -r .\publish\book-hub\tools\requirements.txt
Copy-Item .env.example .env
# Add your GEMINI_API_KEY to the project-root .env file.
python .\publish\book-hub\tools\generate_blog.py generate --book escape-velocity --site-url https://example.com --confirm-external --images
```

The `.env` file is ignored by Git; never commit it. The default text model is `gemini-3.5-flash-lite`; the default image model is `gemini-3.1-flash-lite-image` (Nano Banana 2 Lite). Both can be configured through `GEMINI_TEXT_MODEL` and `GEMINI_IMAGE_MODEL`. Imagen has been shut down for the Gemini API, so this pipeline uses Google's current Gemini image-generation model. Both models use `GEMINI_API_KEY`; image requests time out after three minutes.

For an image-only retry on a saved text draft, run:

```powershell
python .\publish\book-hub\tools\generate_blog.py image --slug mapping-bioelectricity-and-collective-intelligence
```

For extra context, put a curated note (Markdown or plain text, at most 20 KiB) under `manuscript/approved-blog-notes/` and pass its path with `--source-file`. The command rejects source files outside that directory. The selected note is included in the LLM request only when you run generation with `--confirm-external`.

The explicit `--confirm-external` flag is required even if the image option is off. Review the JSON in `publish/blog-drafts/`; only after editorial approval, publish it locally:

```powershell
python .\publish\book-hub\tools\generate_blog.py publish --slug reviewed-article-slug
```

Publishing creates `blog/<slug>/index.html`, updates `blog/index.html`, and copies any selected image into `blog/assets/`. Commit or deploy only reviewed content. A published slug is not overwritten; create a new slug for a replacement or edit the generated page intentionally.

To explicitly run text validation, image reuse/generation, local publication, and the Git commit/push workflow in one command, add `--deploy`:

```powershell
python .\publish\book-hub\tools\generate_blog.py generate --book escape-velocity --site-url https://example.com --confirm-external --images --deploy
```

If image generation fails, the text draft remains available. Retry only its image step, then deploy after the image is verified:

```powershell
python .\publish\book-hub\tools\generate_blog.py image --slug reviewed-article-slug --deploy
```

For an existing complete draft, use `publish --slug reviewed-article-slug --deploy`. Deployment stages only the generated article page, post metadata, blog index, and associated image. It refuses to run if Git is missing, `publish/book-hub` is not the repository root, the upstream is missing or out of sync, staged changes already exist, or target public files have local changes. If push fails after the commit, the local commit remains and the error is reported.

## Search Console text optimization

The optional `optimize` command reads Search Console performance for one exact published page and asks Gemini to improve only its title, meta description, editorial angle, keywords, and article sections. It uses a read-only Search Console scope and a service-account JSON file; grant that service account access to the matching Search Console property and keep its credential file outside `publish/book-hub`. Set `GSC_PROPERTY` to the verified URL-prefix property or `sc-domain:` property, and `GSC_SERVICE_ACCOUNT_FILE` to the credential file path in the project-root `.env`. The API request uses the `query` dimension, exact canonical-page filter, web search type, and a 7–365 day window (default 90); it ends three days before today to avoid incomplete recent data.

Optimization sends the original article text, image metadata, and query metrics to Gemini only when explicitly confirmed. Search terms are treated as untrusted input. The image prompt, alt text, image metadata, and both private and public image bytes are checked and locked; the optimizer does not call the image API. By default, it writes a timestamped candidate under `publish/blog-drafts/` without changing the public site:

```powershell
python .\publish\book-hub\tools\generate_blog.py optimize --slug escape-velocity-bioelectricity-morphogenesis --confirm-external
```

Review the candidate JSON before deploying it. Then deploy the reviewed candidate with no Search Console or Gemini calls:

```powershell
python .\publish\book-hub\tools\generate_blog.py deploy-optimized --file .\publish\blog-drafts\escape-velocity-bioelectricity-morphogenesis-optimized-YYYYMMDDTHHMMSSffffffZ.json
```

This update-only deployment rewrites the post page, its metadata, and the blog index, then stages only those three files. It does not copy, regenerate, or stage the image asset. The explicit `optimize --deploy` option is also available to run the optimization and deployment consecutively without the intermediate review step; it retains the same Git synchronization and image-integrity checks.

## Hosting and operational tradeoffs

- **Vercel or Netlify:** set `publish/book-hub` as the site/project root and deploy the static files. Static hosting avoids function invocation limits and keeps LLM/image keys off the public site. Exact free-tier limits, terms, and availability change; verify current provider pricing before deployment.
- **Existing GitHub Pages:** the checked-in Pages workflow deploys the site bundle from its repository root. Preserve that publishing gate and verify the site URL before using it as `--site-url`.
- **Google AI:** model availability, billing, rate limits, and output terms depend on the configured Google AI account. Check current pricing and usage policies before generation or commercial use. Generation runs only when invoked; publishing and deployment require the explicit `--deploy` flag.
- SEO metadata and structured data help describe pages; they do not guarantee rankings or prevent search engines from classifying similar material in a particular way.

## Validation

Run the dependency-free focused tests:

```powershell
python -m unittest .\publish\book-hub\tools\test_generate_blog.py
```

The tests cover external-call gating, bounded text-validation retries, mocked Search Console filtering and metrics, Gemini prompt constraints, immutable image bytes, text-only deployment staging, image reuse, slug safety, HTML escaping, canonical/social metadata, and JSON-LD serialization. No network request is made by the test suite.
