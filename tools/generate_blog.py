import argparse
import base64
import binascii
import datetime
import html
import json
import os
import re
import shutil
import subprocess
import sys
import urllib.parse
from pathlib import Path


SITE_ROOT = Path(__file__).resolve().parents[1]
PROJECT_ROOT = SITE_ROOT.parents[1]
CATALOG = SITE_ROOT / "content" / "books.json"
DRAFTS_ROOT = PROJECT_ROOT / "publish" / "blog-drafts"
BLOG_ROOT = SITE_ROOT / "blog"
APPROVED_NOTES_ROOT = PROJECT_ROOT / "manuscript" / "approved-blog-notes"
SLUG_PATTERN = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
MAX_IMAGE_BYTES = 10 * 1024 * 1024
MAX_APPROVED_NOTES_BYTES = 20 * 1024
MAX_ARTICLE_ATTEMPTS = 3
GEMINI_TEXT_MODEL = "gemini-3.5-flash-lite"
GEMINI_IMAGE_MODEL = "gemini-3.1-flash-lite-image"
IMAGE_EXTENSIONS = (".png", ".jpg", ".webp")


def load_catalog():
    with CATALOG.open(encoding="utf-8") as catalog_file:
        catalog = json.load(catalog_file)
    books = catalog.get("books")
    if not isinstance(books, list):
        raise ValueError("Book catalog must contain a books array")
    return books


def find_book(book_slug):
    for book in load_catalog():
        if book.get("slug") == book_slug:
            return book
    raise ValueError("Unknown book slug: {}".format(book_slug))


def validate_site_url(site_url):
    parsed = urllib.parse.urlparse(site_url)
    if (
        parsed.scheme != "https"
        or not parsed.netloc
        or parsed.hostname is None
        or parsed.username is not None
        or parsed.password is not None
        or parsed.path.endswith("/")
        or parsed.query
        or parsed.fragment
    ):
        raise ValueError("Site URL must be an HTTPS origin or base path without a trailing slash")
    return site_url


def load_local_environment():
    try:
        from dotenv import load_dotenv
    except ImportError as error:
        raise RuntimeError("Install publish/book-hub/tools/requirements.txt to load .env") from error
    load_dotenv(dotenv_path=PROJECT_ROOT / ".env", override=False)
    load_dotenv(dotenv_path=Path.home() / ".env", override=False)


def load_approved_source(source_file):
    source_path = Path(source_file)
    if not source_path.is_absolute():
        source_path = PROJECT_ROOT / source_path
    source_path = source_path.resolve()
    approved_root = APPROVED_NOTES_ROOT.resolve()
    try:
        source_path.relative_to(approved_root)
    except ValueError as error:
        raise ValueError(
            "Source files must be specifically curated under manuscript/approved-blog-notes"
        ) from error
    if source_path.suffix.lower() not in (".md", ".txt") or not source_path.is_file():
        raise ValueError("Approved source must be an existing Markdown or text file")
    if source_path.stat().st_size > MAX_APPROVED_NOTES_BYTES:
        raise ValueError("Approved source exceeds the 20 KiB limit")
    return source_path.read_text(encoding="utf-8")


def generate_article(book, approved_source=None):
    load_local_environment()
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("Set GEMINI_API_KEY in the project-root .env file before generation")
    try:
        from google import genai
        from google.genai.errors import APIError
        from google.genai import types
    except ImportError as error:
        raise RuntimeError("Install publish/book-hub/tools/requirements.txt to generate articles") from error

    source = {
        "title": book["title"],
        "subtitle": book["subtitle"],
        "description": book["description"],
        "topics": book["topics"],
        "approved_source_notes": book["source_notes"],
    }
    if approved_source:
        source["approved_manuscript_notes"] = approved_source
    prompt = "Write an article using this selected book metadata and approved source notes:\n" + json.dumps(
        source, ensure_ascii=False
    )
    text_model = os.environ.get("GEMINI_TEXT_MODEL", GEMINI_TEXT_MODEL)
    client = genai.Client(api_key=api_key)
    validation_error = None
    for attempt in range(1, MAX_ARTICLE_ATTEMPTS + 1):
        contents = prompt
        if validation_error:
            contents += (
                "\nYour previous response failed validation: {}. Regenerate the complete article "
                "and correct that issue.".format(validation_error)
            )
        try:
            response = client.models.generate_content(
                model=text_model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=(
                        "You are an SEO editor and careful book researcher. Create an original, genuinely "
                        "useful article using only supplied approved notes. Do not invent facts, reproduce "
                        "passages, or closely paraphrase the book description. Choose a distinct editorial "
                        "angle and use fresh language. Avoid keyword stuffing and claims about rankings or "
                        "duplicate-content penalties. Keep scientific findings, political arguments, and "
                        "analogies accurately distinguished. Return a concise search-friendly title, a "
                        "factual meta description, 3-8 relevant keywords, 3-8 article sections, and 1-3 "
                        "concise paragraphs per section. Also create a contextual editorial image prompt "
                        "and literal accessible alt text. The image must not be a book cover or official "
                        "artwork. Return a JSON object with fields title, description, slug, angle, "
                        "keywords, sections (heading and paragraphs), image_prompt, and image_alt."
                    ),
                    response_mime_type="application/json",
                ),
            )
        except APIError as error:
            raise RuntimeError("Gemini API request failed: {}".format(error)) from error
        try:
            if not isinstance(response.text, str) or not response.text.strip():
                raise ValueError("Gemini returned an empty response")
            article = json.loads(response.text)
            validate_article(article)
        except (AttributeError, TypeError, ValueError, json.JSONDecodeError) as error:
            validation_error = str(error)
            if attempt == MAX_ARTICLE_ATTEMPTS:
                raise RuntimeError(
                    "Generated article failed validation after {} attempts: {}".format(
                        MAX_ARTICLE_ATTEMPTS, validation_error
                    )
                ) from error
            continue
        return article


def validate_article(article):
    if not isinstance(article, dict):
        raise ValueError("Generated article must be a JSON object")
    for field in ("title", "description", "slug", "angle", "image_prompt", "image_alt"):
        if not isinstance(article.get(field), str) or not article[field].strip():
            raise ValueError("Generated article is missing a non-empty {}".format(field))
    if not SLUG_PATTERN.fullmatch(article["slug"]):
        raise ValueError("Generated slug must contain lowercase letters, numbers, and hyphens only")
    keywords = article.get("keywords")
    if not isinstance(keywords, list) or not 3 <= len(keywords) <= 8:
        raise ValueError("Generated article must include 3-8 keywords")
    if any(not isinstance(keyword, str) or not keyword.strip() for keyword in keywords):
        raise ValueError("Generated keywords must be non-empty strings")
    sections = article.get("sections")
    if not isinstance(sections, list) or not 3 <= len(sections) <= 8:
        raise ValueError("Generated article must include 3-8 sections")
    for section in sections:
        if not isinstance(section, dict) or not isinstance(section.get("heading"), str):
            raise ValueError("Each article section must have a heading")
        paragraphs = section.get("paragraphs")
        if not isinstance(paragraphs, list) or not paragraphs:
            raise ValueError("Each article section must have at least one paragraph")
        if any(not isinstance(paragraph, str) or not paragraph.strip() for paragraph in paragraphs):
            raise ValueError("Article paragraphs must be non-empty strings")


def image_format_from_data(image_data):
    for extension, signature in (
        (".png", b"\x89PNG\r\n\x1a\n"),
        (".jpg", b"\xff\xd8\xff"),
    ):
        if image_data.startswith(signature):
            return extension
    if image_data.startswith(b"RIFF") and image_data[8:12] == b"WEBP":
        return ".webp"
    return None


def draft_asset_path(relative_path):
    if not isinstance(relative_path, str) or not relative_path:
        raise ValueError("Draft image path is invalid")
    path = Path(relative_path)
    if (
        path.is_absolute()
        or len(path.parts) != 2
        or path.parts[0] != "assets"
        or path.suffix.lower() not in IMAGE_EXTENSIONS
    ):
        raise ValueError("Draft image path is invalid")
    asset_path = (DRAFTS_ROOT / path).resolve()
    try:
        asset_path.relative_to((DRAFTS_ROOT / "assets").resolve())
    except ValueError as error:
        raise ValueError("Draft image must be inside the draft assets directory") from error
    return asset_path


def find_existing_image(article, image_metadata=None):
    candidates = []
    if isinstance(image_metadata, dict) and image_metadata.get("draft_file"):
        candidates.append(draft_asset_path(image_metadata["draft_file"]))

    assets_root = DRAFTS_ROOT / "assets"
    for extension in IMAGE_EXTENSIONS:
        candidate = assets_root / (article["slug"] + extension)
        if candidate not in candidates:
            candidates.append(candidate)

    for candidate in candidates:
        if not candidate.is_file() or candidate.stat().st_size > MAX_IMAGE_BYTES:
            continue
        image_data = candidate.read_bytes()
        if image_format_from_data(image_data) != candidate.suffix.lower():
            continue
        metadata = dict(image_metadata) if isinstance(image_metadata, dict) else {}
        relative_path = "assets/" + candidate.name
        metadata.update(
            {
                "draft_file": relative_path,
                "path": relative_path,
                "alt": article["image_alt"],
                "model": metadata.get("model") or os.environ.get("GEMINI_IMAGE_MODEL", GEMINI_IMAGE_MODEL),
                "model_url": metadata.get("model_url")
                or "https://ai.google.dev/gemini-api/docs/image-generation",
                "provider": metadata.get("provider") or "Google Gemini",
            }
        )
        return metadata
    return None


def generate_image(article):
    load_local_environment()
    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise RuntimeError("Set GEMINI_API_KEY in .env before image generation")
    model = os.environ.get("GEMINI_IMAGE_MODEL", GEMINI_IMAGE_MODEL)
    try:
        from google import genai
        from google.genai.errors import APIError
        from google.genai import types
    except ImportError as error:
        raise RuntimeError("Install publish/book-hub/tools/requirements.txt to generate images") from error
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(timeout=180000),
    )
    try:
        interaction = client.interactions.create(
            model=model,
            input=article["image_prompt"],
        )
    except APIError as error:
        raise RuntimeError("Google image generation request failed: {}".format(error)) from error
    output_image = getattr(interaction, "output_image", None)
    encoded_image = getattr(output_image, "data", None)
    if not isinstance(encoded_image, str) or not encoded_image:
        raise RuntimeError("Google image model returned no image data")
    if len(encoded_image) > (MAX_IMAGE_BYTES * 4 // 3) + 8:
        raise RuntimeError("Generated image exceeded the 10 MiB limit")
    try:
        image_data = base64.b64decode(encoded_image, validate=True)
    except (ValueError, binascii.Error) as error:
        raise RuntimeError("Google image model returned invalid base64 image data") from error
    if len(image_data) > MAX_IMAGE_BYTES:
        raise RuntimeError("Generated image exceeded the 10 MiB limit")
    image_format = image_format_from_data(image_data)
    if image_format is None:
        raise RuntimeError("Google image model returned an unsupported image format")
    image_path = DRAFTS_ROOT / "assets" / (article["slug"] + image_format)
    image_path.parent.mkdir(parents=True, exist_ok=True)
    image_path.write_bytes(image_data)
    return {
        "draft_file": "assets/" + image_path.name,
        "path": "assets/" + image_path.name,
        "alt": article["image_alt"],
        "model": model,
        "model_url": "https://ai.google.dev/gemini-api/docs/image-generation",
        "provider": "Google Gemini",
    }


def make_draft(article, book, site_url):
    validate_article(article)
    date_published = datetime.datetime.now(datetime.timezone.utc).date().isoformat()
    return {
        "slug": article["slug"],
        "book_title": book["title"],
        "title": article["title"],
        "description": article["description"],
        "angle": article["angle"],
        "keywords": article["keywords"],
        "sections": article["sections"],
        "image_prompt": article["image_prompt"],
        "image_alt": article["image_alt"],
        "image": None,
        "author": "Ashton Moses",
        "date_published": date_published,
        "canonical_url": site_url + "/blog/" + article["slug"] + "/",
    }


def html_text(value):
    return html.escape(value, quote=True)


def json_ld(value):
    return json.dumps(value, ensure_ascii=False).replace("<", "\\u003c")


def render_article_page(draft):
    image_html = ""
    image_meta = ""
    image_url = ""
    if draft.get("image"):
        image = draft["image"]
        site_url = draft["canonical_url"].rsplit("/blog/", 1)[0]
        image_url = site_url + "/blog/" + image["path"]
        image_meta = (
            '<meta property="og:image" content="{}">\n'
            '  <meta name="twitter:image" content="{}">'
        ).format(html_text(image_url), html_text(image_url))
        image_html = (
            '<figure><img class="article-image" src="../{}" alt="{}">'
            '<figcaption>AI-generated editorial illustration using Google Gemini '
            '<a href="{}" rel="noopener noreferrer">{}</a>. '
            "Review Google's usage terms before publication.</figcaption></figure>"
        ).format(
            html_text(image["path"]),
            html_text(image["alt"]),
            html_text(image["model_url"]),
            html_text(image["model"]),
        )
    sections_html = []
    for section in draft["sections"]:
        paragraphs = "".join(
            "<p>{}</p>".format(html_text(paragraph)) for paragraph in section["paragraphs"]
        )
        sections_html.append(
            "<section><h2>{}</h2>{}</section>".format(html_text(section["heading"]), paragraphs)
        )
    keywords = ", ".join(draft["keywords"])
    schema = {
        "@context": "https://schema.org",
        "@type": "BlogPosting",
        "headline": draft["title"],
        "description": draft["description"],
        "author": {"@type": "Person", "name": draft["author"]},
        "datePublished": draft["date_published"],
        "mainEntityOfPage": draft["canonical_url"],
        "keywords": draft["keywords"],
        "about": {"@type": "Book", "name": draft["book_title"]},
    }
    if draft.get("image"):
        schema["image"] = image_url
    return """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="{description}">
  <meta name="keywords" content="{keywords}">
  <meta name="author" content="{author}">
  <link rel="canonical" href="{canonical}">
  <meta property="og:type" content="article">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{description}">
  <meta property="og:url" content="{canonical}">
  <meta name="twitter:card" content="summary_large_image">
  {image_meta}
  <title>{title} | Ashton Moses</title>
  <link rel="stylesheet" href="../../style.css">
  <script type="application/ld+json">{schema}</script>
</head>
<body>
  <header class="site-header">
    <a class="wordmark" href="../../" aria-label="Ashton Moses, home">Ashton Moses</a>
    <nav aria-label="Main navigation">
      <a href="../../">Books</a>
      <a href="../">Blog</a>
    </nav>
  </header>
  <main>
    <article class="article-body">
      <a class="back-link" href="../">← All articles</a>
      <p class="eyebrow">BOOK NOTES · {book_title}</p>
      <h1>{title}</h1>
      <p class="lead">{description}</p>
      <p class="article-meta">By {author} · {date_published}</p>
      <p><strong>Editorial angle:</strong> {angle}</p>
      {image}
      {sections}
      <ul class="article-tags" aria-label="Topics">{tags}</ul>
    </article>
  </main>
  <footer class="site-footer">
    <p><a href="../../">Books by Ashton Moses</a></p>
    <p>Original commentary; book claims and analogies are presented in context.</p>
  </footer>
</body>
</html>
""".format(
        description=html_text(draft["description"]),
        keywords=html_text(keywords),
        author=html_text(draft["author"]),
        canonical=html_text(draft["canonical_url"]),
        title=html_text(draft["title"]),
        image_meta=image_meta,
        schema=json_ld(schema),
        book_title=html_text(draft["book_title"]),
        date_published=html_text(draft["date_published"]),
        angle=html_text(draft["angle"]),
        image=image_html,
        sections="\n".join(sections_html),
        tags="".join("<li>{}</li>".format(html_text(tag)) for tag in draft["keywords"]),
    )


def render_blog_index(posts, site_url):
    entries = []
    for post in posts:
        image_html = ""
        if post.get("image"):
            image_html = '<img class="article-image" src="{}" alt="{}">'.format(
                html_text(post["image"]["path"]),
                html_text(post["image"]["alt"]),
            )
        entries.append(
            '<article class="article-card">{image}<p class="eyebrow">{book}</p>'
            '<h2><a href="./{slug}/">{title}</a></h2><p>{description}</p>'
            '<a class="text-link" href="./{slug}/">Read article <span aria-hidden="true">→</span></a>'
            "</article>".format(
                image=image_html,
                book=html_text(post["book_title"]),
                slug=html_text(post["slug"]),
                title=html_text(post["title"]),
                description=html_text(post["description"]),
            )
        )
    content = "\n".join(entries) if entries else (
        '<p class="article-card">No articles have been published yet.</p>'
    )
    canonical = site_url + "/blog/"
    return """<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="Original articles and notes on the ideas explored in Ashton Moses's books.">
  <link rel="canonical" href="{canonical}">
  <title>Blog | Ashton Moses</title>
  <link rel="stylesheet" href="../style.css">
</head>
<body>
  <header class="site-header">
    <a class="wordmark" href="../" aria-label="Ashton Moses, home">Ashton Moses</a>
    <nav aria-label="Main navigation">
      <a href="../">Books</a>
      <a href="./" aria-current="page">Blog</a>
    </nav>
  </header>
  <main>
    <section class="intro">
      <p class="eyebrow">BOOK NOTES &amp; IDEAS</p>
      <h1>Writing beyond the book description.</h1>
      <p class="lead">Original articles explore the questions behind the books, with an emphasis on useful context and careful distinctions.</p>
    </section>
    <section class="article-list" aria-label="Articles">{content}</section>
  </main>
  <footer class="site-footer">
    <p><a href="../">Books by Ashton Moses</a></p>
    <p>Articles are human-reviewed before publication.</p>
  </footer>
</body>
</html>
""".format(canonical=html_text(canonical), content=content)


def publish_draft(slug):
    if not SLUG_PATTERN.fullmatch(slug):
        raise ValueError("Invalid draft slug")
    draft_path = DRAFTS_ROOT / (slug + ".json")
    if not draft_path.is_file():
        raise FileNotFoundError("Draft not found: {}".format(draft_path))
    with draft_path.open(encoding="utf-8") as draft_file:
        draft = json.load(draft_file)
    validate_article(draft)
    if draft.get("slug") != slug:
        raise ValueError("Draft filename and article slug do not match")
    post_dir = BLOG_ROOT / slug
    if post_dir.exists():
        raise FileExistsError("Published article already exists: {}".format(post_dir))
    post_dir.mkdir(parents=True)

    image = draft.get("image")
    if image:
        if not isinstance(image, dict):
            raise ValueError("Draft image metadata must be an object")
        source_image = draft_asset_path(image.get("draft_file", ""))
        if not source_image.is_file():
            raise FileNotFoundError("Draft image not found: {}".format(source_image))
        if source_image.stat().st_size > MAX_IMAGE_BYTES:
            raise ValueError("Draft image exceeded the 10 MiB limit")
        if image_format_from_data(source_image.read_bytes()) != source_image.suffix.lower():
            raise ValueError("Draft image asset is invalid")
        image_dir = BLOG_ROOT / "assets"
        image_dir.mkdir(parents=True, exist_ok=True)
        target_image = image_dir / source_image.name
        if target_image.exists():
            raise FileExistsError("Published image already exists: {}".format(target_image))
        shutil.copyfile(str(source_image), str(target_image))
        image["path"] = "assets/" + target_image.name

    post_path = post_dir / "post.json"
    post_metadata = {
        key: draft[key]
        for key in (
            "slug",
            "book_title",
            "title",
            "description",
            "angle",
            "keywords",
            "date_published",
            "canonical_url",
            "image",
        )
    }
    (post_dir / "index.html").write_text(render_article_page(draft), encoding="utf-8")
    post_path.write_text(json.dumps(post_metadata, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    posts = []
    for metadata_path in BLOG_ROOT.glob("*/post.json"):
        with metadata_path.open(encoding="utf-8") as metadata_file:
            posts.append(json.load(metadata_file))
    posts.sort(key=lambda post: post.get("date_published", ""), reverse=True)
    (BLOG_ROOT / "index.html").write_text(
        render_blog_index(posts, draft["canonical_url"].rsplit("/blog/", 1)[0]),
        encoding="utf-8",
    )


def find_git_executable():
    executable = shutil.which("git")
    if executable:
        return executable
    install_roots = (
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Git" / "cmd",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Git" / "cmd",
        Path(os.environ.get("LOCALAPPDATA", str(Path.home() / "AppData" / "Local")))
        / "Programs"
        / "Git"
        / "cmd",
    )
    for install_root in install_roots:
        candidate = install_root / "git.exe"
        if candidate.is_file():
            return str(candidate)
    return None


def run_git(arguments):
    executable = find_git_executable()
    if not executable:
        raise RuntimeError("Git CLI is required for deployment but is not installed")
    environment = os.environ.copy()
    environment["GIT_TERMINAL_PROMPT"] = "0"
    try:
        result = subprocess.run(
            [executable] + arguments,
            cwd=str(SITE_ROOT),
            capture_output=True,
            text=True,
            timeout=180,
            env=environment,
        )
    except subprocess.TimeoutExpired as error:
        raise RuntimeError("Git command timed out: {}".format(arguments[0])) from error
    except OSError as error:
        raise RuntimeError("Unable to run Git command: {}".format(error)) from error
    if result.returncode:
        error_message = result.stderr.strip()
        error_message = re.sub(r"(https?://)[^/@\s]+@", r"\1[redacted]@", error_message)
        raise RuntimeError(
            "Git command failed ({}): {}".format(
                result.returncode, error_message or arguments[0]
            )
        )
    return result.stdout.strip()


def require_git_repository(public_paths=()):
    repository_root = run_git(["rev-parse", "--show-toplevel"])
    if Path(repository_root).resolve() != SITE_ROOT.resolve():
        raise RuntimeError("The book-hub site root is not the Git repository root")
    upstream = run_git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
    if not upstream:
        raise RuntimeError("Configure an upstream branch before deployment")
    staged_paths = run_git(["diff", "--cached", "--name-only"])
    if staged_paths:
        raise RuntimeError("Commit or unstage existing staged changes before deployment")
    divergence = run_git(["rev-list", "--left-right", "--count", "HEAD...@{u}"])
    try:
        ahead, behind = (int(value) for value in divergence.split())
    except (TypeError, ValueError) as error:
        raise RuntimeError("Unable to determine local branch sync status") from error
    if ahead or behind:
        raise RuntimeError(
            "The local branch and upstream must be synchronized before deployment "
            "(ahead: {}, behind: {})".format(ahead, behind)
        )
    if public_paths:
        changed_paths = run_git(["status", "--porcelain", "--"] + list(public_paths))
        if changed_paths:
            raise RuntimeError(
                "Public blog files already have local changes; resolve them before deployment"
            )


def deployment_paths(slug, image_metadata):
    paths = [
        BLOG_ROOT / slug / "index.html",
        BLOG_ROOT / slug / "post.json",
        BLOG_ROOT / "index.html",
        BLOG_ROOT / image_metadata["path"],
    ]
    return sorted(
        path.resolve().relative_to(SITE_ROOT.resolve()).as_posix()
        for path in paths
    )


def commit_and_push(slug, public_paths):
    run_git(["add", "--"] + list(public_paths))
    staged_paths = run_git(["diff", "--cached", "--name-only"]).splitlines()
    if sorted(staged_paths) != sorted(public_paths):
        raise RuntimeError("Git staged paths did not match the verified blog files")
    run_git(
        [
            "commit",
            "-m",
            "Publish blog post: {}".format(slug),
            "-m",
            "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>",
        ]
    )
    try:
        run_git(["push"])
    except RuntimeError as error:
        raise RuntimeError(
            "The blog files were committed locally, but Git push failed: {}".format(error)
        ) from error
    print("Committed and pushed the verified blog post.")


def publish_and_deploy(slug):
    if not SLUG_PATTERN.fullmatch(slug):
        raise ValueError("Invalid draft slug")
    draft_path = DRAFTS_ROOT / (slug + ".json")
    if not draft_path.is_file():
        raise FileNotFoundError("Draft not found: {}".format(draft_path))
    with draft_path.open(encoding="utf-8") as draft_file:
        draft = json.load(draft_file)
    validate_article(draft)
    if draft.get("slug") != slug:
        raise ValueError("Draft filename and article slug do not match")
    image = find_existing_image(draft, draft.get("image"))
    if not image:
        raise ValueError("A valid image asset is required before deployment")
    draft["image"] = image
    draft_path.write_text(json.dumps(draft, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    public_paths = deployment_paths(slug, image)
    require_git_repository(public_paths)
    publish_draft(slug)
    commit_and_push(slug, public_paths)


def generate_draft(book_slug, site_url, include_image, source_file=None, deploy=False):
    load_local_environment()
    if not os.environ.get("GEMINI_API_KEY"):
        raise RuntimeError("Set GEMINI_API_KEY in .env before generation")
    book = find_book(book_slug)
    approved_source = load_approved_source(source_file) if source_file else None
    article = generate_article(book, approved_source)
    draft = make_draft(article, book, site_url)
    DRAFTS_ROOT.mkdir(parents=True, exist_ok=True)
    draft_path = DRAFTS_ROOT / (article["slug"] + ".json")
    if draft_path.exists():
        raise FileExistsError("Draft already exists: {}".format(draft_path))
    draft_path.write_text(json.dumps(draft, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if include_image:
        existing_image = find_existing_image(article)
        if existing_image:
            draft["image"] = existing_image
            print("Reused existing draft image; skipped image generation.")
        else:
            try:
                draft["image"] = generate_image(article)
            except RuntimeError as error:
                deploy_flag = " --deploy" if deploy else ""
                raise RuntimeError(
                    "Text draft saved for review at {}. Image generation failed: {}. "
                    "Retry only the image step with: python publish/book-hub/tools/generate_blog.py "
                    "image --slug {}{}".format(draft_path, error, article["slug"], deploy_flag)
                ) from error
        draft_path.write_text(
            json.dumps(draft, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
    print("Draft saved for review: {}".format(draft_path))
    return draft_path


def generate_image_for_draft(slug):
    if not SLUG_PATTERN.fullmatch(slug):
        raise ValueError("Invalid draft slug")
    draft_path = DRAFTS_ROOT / (slug + ".json")
    if not draft_path.is_file():
        raise FileNotFoundError("Draft not found: {}".format(draft_path))
    with draft_path.open(encoding="utf-8") as draft_file:
        draft = json.load(draft_file)
    validate_article(draft)
    if draft.get("slug") != slug:
        raise ValueError("Draft filename and article slug do not match")
    existing_image = find_existing_image(draft, draft.get("image"))
    if existing_image:
        draft["image"] = existing_image
        draft_path.write_text(
            json.dumps(draft, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        print("Reused existing draft image; skipped image generation: {}".format(draft_path))
        return
    try:
        draft["image"] = generate_image(draft)
    except RuntimeError as error:
        raise RuntimeError(
            "Text draft remains intact at {}. Image generation failed: {}. Retry only the image "
            "step with this command: python publish/book-hub/tools/generate_blog.py image --slug {}".format(
                draft_path, error, slug
            )
        ) from error
    draft_path.write_text(json.dumps(draft, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("Generated image saved and linked in draft: {}".format(draft_path))


def main(argv=None):
    parser = argparse.ArgumentParser(description="Generate reviewed static book-blog articles.")
    commands = parser.add_subparsers(dest="command", required=True)
    generate_parser = commands.add_parser("generate", help="Generate an external-API-backed draft")
    generate_parser.add_argument("--book", required=True, help="Book slug from content/books.json")
    generate_parser.add_argument("--site-url", required=True, help="Public HTTPS site base URL")
    generate_parser.add_argument(
        "--confirm-external",
        action="store_true",
        help="Confirm that the approved notes will be sent to the configured LLM provider",
    )
    generate_parser.add_argument(
        "--images",
        action="store_true",
        help="Generate and save an image with Gemini Nano Banana using the generated prompt",
    )
    generate_parser.add_argument(
        "--source-file",
        help="Optional curated notes under manuscript/approved-blog-notes (max 20 KiB)",
    )
    generate_parser.add_argument(
        "--deploy",
        action="store_true",
        help="After text and image validation, publish, commit, and push the post",
    )
    publish_parser = commands.add_parser("publish", help="Publish a human-reviewed local draft")
    publish_parser.add_argument("--slug", required=True, help="Reviewed draft slug")
    publish_parser.add_argument(
        "--deploy",
        action="store_true",
        help="Commit and push the published post after verifying its image",
    )
    image_parser = commands.add_parser("image", help="Generate an image for an existing text draft")
    image_parser.add_argument("--slug", required=True, help="Draft slug")
    image_parser.add_argument(
        "--deploy",
        action="store_true",
        help="After image verification, publish, commit, and push the post",
    )
    args = parser.parse_args(argv)

    try:
        if args.command == "generate":
            validate_site_url(args.site_url)
            if not args.confirm_external:
                raise ValueError(
                    "Generation sends approved notes to an external LLM. Re-run with --confirm-external."
                )
            if args.deploy and not args.images:
                raise ValueError("--deploy requires --images so a verified visual asset is available")
            if args.deploy:
                require_git_repository(["blog"])
            draft_path = generate_draft(
                args.book,
                args.site_url.rstrip("/"),
                args.images,
                args.source_file,
                args.deploy,
            )
            if args.deploy:
                publish_and_deploy(draft_path.stem)
        elif args.command == "image":
            if args.deploy:
                require_git_repository(["blog"])
                if (BLOG_ROOT / args.slug).exists():
                    raise FileExistsError(
                        "Published article already exists: {}".format(BLOG_ROOT / args.slug)
                    )
            generate_image_for_draft(args.slug)
            if args.deploy:
                publish_and_deploy(args.slug)
        elif args.deploy:
            publish_and_deploy(args.slug)
        else:
            publish_draft(args.slug)
            print("Published reviewed article: {}".format(BLOG_ROOT / args.slug / "index.html"))
    except (FileNotFoundError, FileExistsError, RuntimeError, ValueError, KeyError) as error:
        print("Error: {}".format(error), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
