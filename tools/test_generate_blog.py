import contextlib
import base64
import importlib.util
import io
import json
import os
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import Mock, call, patch


SPEC = importlib.util.spec_from_file_location(
    "generate_blog",
    str(Path(__file__).with_name("generate_blog.py")),
)
generate_blog = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(generate_blog)


class BlogGeneratorTests(unittest.TestCase):
    def setUp(self):
        self.article = {
            "title": "A Useful Article",
            "description": "A concise and accurate description.",
            "slug": "a-useful-article",
            "angle": "A distinct editorial perspective.",
            "keywords": ["systems thinking", "book notes", "ideas"],
            "sections": [
                {"heading": "First", "paragraphs": ["First paragraph."]},
                {"heading": "Second", "paragraphs": ["Second paragraph."]},
                {"heading": "Third", "paragraphs": ["Third paragraph."]},
            ],
            "image_prompt": "An abstract editorial illustration of connected systems.",
            "image_alt": "Connected abstract lines forming a network.",
        }
        self.book = {
            "title": "Example Book",
            "source_notes": "Approved short notes only.",
            "subtitle": "A subtitle",
            "description": "Description",
            "topics": ["topic"],
        }

    def test_requires_confirmation_before_external_generation(self):
        with contextlib.redirect_stderr(io.StringIO()):
            result = generate_blog.main(
                ["generate", "--book", "escape-velocity", "--site-url", "https://example.com"]
            )
        self.assertEqual(result, 1)

    def test_optimize_requires_confirmation_before_external_calls(self):
        error_output = io.StringIO()
        with patch.object(generate_blog, "fetch_search_console_queries") as fetch_queries, contextlib.redirect_stderr(
            error_output
        ):
            result = generate_blog.main(
                ["optimize", "--slug", "a-useful-article"]
            )

        self.assertEqual(result, 1)
        self.assertIn("--confirm-external", error_output.getvalue())
        fetch_queries.assert_not_called()

    def test_only_reads_curated_notes_files(self):
        with self.assertRaises(ValueError):
            generate_blog.load_approved_source("manuscript/master_document.md")

    def test_article_generation_loads_dotenv_and_uses_gemini_sdk(self):
        client = Mock()
        client.models.generate_content.return_value.text = json.dumps(self.article)
        google_module = types.ModuleType("google")
        google_module.__path__ = []
        genai_module = types.ModuleType("google.genai")
        genai_module.Client = Mock(return_value=client)
        google_module.genai = genai_module
        genai_types_module = types.ModuleType("google.genai.types")
        genai_types_module.GenerateContentConfig = Mock(return_value="json-config")
        genai_module.types = genai_types_module
        genai_errors_module = types.ModuleType("google.genai.errors")
        genai_errors_module.APIError = RuntimeError
        dotenv_module = types.ModuleType("dotenv")
        dotenv_module.load_dotenv = Mock()

        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-gemini-key"}, clear=False), patch.dict(
            sys.modules,
            {
                "dotenv": dotenv_module,
                "google": google_module,
                "google.genai": genai_module,
                "google.genai.types": genai_types_module,
                "google.genai.errors": genai_errors_module,
            },
        ):
            article = generate_blog.generate_article(self.book)

        dotenv_module.load_dotenv.assert_has_calls(
            [
                call(dotenv_path=generate_blog.PROJECT_ROOT / ".env", override=False),
                call(dotenv_path=Path.home() / ".env", override=False),
            ]
        )
        self.assertEqual(dotenv_module.load_dotenv.call_count, 2)
        genai_module.Client.assert_called_once_with(api_key="test-gemini-key")
        self.assertEqual(
            genai_types_module.GenerateContentConfig.call_args.kwargs["response_mime_type"],
            "application/json",
        )
        self.assertEqual(
            client.models.generate_content.call_args.kwargs["model"],
            "gemini-3.5-flash-lite",
        )
        self.assertIn(
            "SEO editor",
            genai_types_module.GenerateContentConfig.call_args.kwargs["system_instruction"],
        )
        self.assertEqual(article["slug"], self.article["slug"])

    def test_article_generation_retries_invalid_content_before_returning(self):
        client = Mock()
        client.models.generate_content.side_effect = [
            types.SimpleNamespace(text=json.dumps({"title": "Incomplete"})),
            types.SimpleNamespace(text=json.dumps(self.article)),
        ]
        google_module = types.ModuleType("google")
        google_module.__path__ = []
        genai_module = types.ModuleType("google.genai")
        genai_module.Client = Mock(return_value=client)
        google_module.genai = genai_module
        genai_types_module = types.ModuleType("google.genai.types")
        genai_types_module.GenerateContentConfig = Mock(return_value="json-config")
        genai_module.types = genai_types_module
        genai_errors_module = types.ModuleType("google.genai.errors")
        genai_errors_module.APIError = RuntimeError
        with patch.dict(
            os.environ, {"GEMINI_API_KEY": "test-key"}, clear=False
        ), patch.object(
            generate_blog, "load_local_environment"
        ), patch.dict(
            sys.modules,
            {
                "google": google_module,
                "google.genai": genai_module,
                "google.genai.types": genai_types_module,
                "google.genai.errors": genai_errors_module,
            },
        ):
            article = generate_blog.generate_article(self.book)

        self.assertEqual(client.models.generate_content.call_count, 2)
        retry_prompt = client.models.generate_content.call_args_list[1].kwargs["contents"]
        self.assertIn("previous response failed validation", retry_prompt)
        self.assertEqual(article["slug"], self.article["slug"])

    def test_article_generation_stops_after_bounded_validation_attempts(self):
        client = Mock()
        client.models.generate_content.return_value.text = json.dumps({"title": "Incomplete"})
        google_module = types.ModuleType("google")
        google_module.__path__ = []
        genai_module = types.ModuleType("google.genai")
        genai_module.Client = Mock(return_value=client)
        google_module.genai = genai_module
        genai_types_module = types.ModuleType("google.genai.types")
        genai_types_module.GenerateContentConfig = Mock(return_value="json-config")
        genai_module.types = genai_types_module
        genai_errors_module = types.ModuleType("google.genai.errors")
        genai_errors_module.APIError = RuntimeError
        with patch.dict(
            os.environ, {"GEMINI_API_KEY": "test-key"}, clear=False
        ), patch.object(
            generate_blog, "load_local_environment"
        ), patch.dict(
            sys.modules,
            {
                "google": google_module,
                "google.genai": genai_module,
                "google.genai.types": genai_types_module,
                "google.genai.errors": genai_errors_module,
            },
        ):
            with self.assertRaisesRegex(RuntimeError, "failed validation after 3 attempts"):
                generate_blog.generate_article(self.book)

        self.assertEqual(client.models.generate_content.call_count, 3)

    def test_rejects_unsafe_slugs(self):
        self.article["slug"] = "../outside"
        with self.assertRaises(ValueError):
            generate_blog.validate_article(self.article)

    def test_rendered_article_escapes_text_and_emits_blogposting_schema(self):
        self.article["title"] = 'A <script>alert("x")</script>'
        draft = generate_blog.make_draft(self.article, self.book, "https://example.com")
        rendered = generate_blog.render_article_page(draft)
        self.assertIn("&lt;script&gt;", rendered)
        self.assertNotIn("<script>alert", rendered)
        self.assertIn('"@type": "BlogPosting"', rendered)
        self.assertIn('rel="canonical"', rendered)
        self.assertIn("og:description", rendered)
        schema = json.loads(
            rendered.split('type="application/ld+json">', 1)[1].split("</script>", 1)[0]
        )
        self.assertIsInstance(schema, dict)

    def test_jsonld_image_url_is_absolute_and_normalized(self):
        draft = generate_blog.make_draft(self.article, self.book, "https://example.com")
        draft["image"] = {
            "path": "assets/illustration.jpg",
            "alt": "A network of connected lines.",
            "model": "gemini-3.1-flash-lite-image",
            "model_url": "https://ai.google.dev/gemini-api/docs/image-generation",
            "provider": "Google Gemini",
        }
        rendered = generate_blog.render_article_page(draft)
        schema = json.loads(
            rendered.split('type="application/ld+json">', 1)[1].split("</script>", 1)[0]
        )
        self.assertEqual(schema["image"], "https://example.com/blog/assets/illustration.jpg")
        self.assertIn(
            '<meta property="og:image" content="https://example.com/blog/assets/illustration.jpg">',
            rendered,
        )
        self.assertIn("AI-generated editorial illustration", rendered)
        self.assertIn("gemini-3.1-flash-lite-image", rendered)

    def test_google_image_generation_uses_gemini_key_model_and_prompt(self):
        original_drafts_root = generate_blog.DRAFTS_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                generate_blog.DRAFTS_ROOT = Path(temporary_directory)
                client = Mock()
                png_data = b"\x89PNG\r\n\x1a\nimage"
                encoded_image = base64.b64encode(png_data).decode("ascii")
                client.interactions.create.return_value.output_image.data = encoded_image
                google_module = types.ModuleType("google")
                google_module.__path__ = []
                genai_module = types.ModuleType("google.genai")
                genai_module.Client = Mock(return_value=client)
                google_module.genai = genai_module
                genai_types_module = types.ModuleType("google.genai.types")
                genai_types_module.HttpOptions = Mock(return_value="test-http-options")
                genai_module.types = genai_types_module
                genai_errors_module = types.ModuleType("google.genai.errors")
                genai_errors_module.APIError = RuntimeError
                genai_module.errors = genai_errors_module
                with patch.dict(
                    os.environ,
                    {
                        "GEMINI_API_KEY": "test-gemini-key",
                        "GEMINI_IMAGE_MODEL": "gemini-3.1-flash-lite-image",
                    },
                    clear=False,
                ), patch.object(
                    generate_blog, "load_local_environment"
                ), patch.dict(
                    sys.modules,
                    {
                        "google": google_module,
                        "google.genai": genai_module,
                        "google.genai.types": genai_types_module,
                        "google.genai.errors": genai_errors_module,
                    },
                ):
                    image = generate_blog.generate_image(self.article)

                genai_module.Client.assert_called_once_with(
                    api_key="test-gemini-key",
                    http_options="test-http-options",
                )
                genai_types_module.HttpOptions.assert_called_once_with(timeout=180000)
                client.interactions.create.assert_called_once_with(
                    model="gemini-3.1-flash-lite-image",
                    input=self.article["image_prompt"],
                )
                self.assertEqual(image["model"], "gemini-3.1-flash-lite-image")
                self.assertTrue((Path(temporary_directory) / image["draft_file"]).is_file())
            finally:
                generate_blog.DRAFTS_ROOT = original_drafts_root

    def test_google_image_generation_accepts_jpeg_output(self):
        original_drafts_root = generate_blog.DRAFTS_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                generate_blog.DRAFTS_ROOT = Path(temporary_directory)
                client = Mock()
                jpeg_data = b"\xff\xd8\xffimage"
                client.interactions.create.return_value.output_image.data = (
                    base64.b64encode(jpeg_data).decode("ascii")
                )
                google_module = types.ModuleType("google")
                google_module.__path__ = []
                genai_module = types.ModuleType("google.genai")
                genai_module.Client = Mock(return_value=client)
                google_module.genai = genai_module
                genai_types_module = types.ModuleType("google.genai.types")
                genai_types_module.HttpOptions = Mock(return_value="test-http-options")
                genai_module.types = genai_types_module
                genai_errors_module = types.ModuleType("google.genai.errors")
                genai_errors_module.APIError = RuntimeError
                genai_module.errors = genai_errors_module
                with patch.dict(
                    os.environ,
                    {"GEMINI_API_KEY": "test-key"},
                    clear=False,
                ), patch.object(
                    generate_blog, "load_local_environment"
                ), patch.dict(
                    sys.modules,
                    {
                        "google": google_module,
                        "google.genai": genai_module,
                        "google.genai.types": genai_types_module,
                        "google.genai.errors": genai_errors_module,
                    },
                ):
                    image = generate_blog.generate_image(self.article)

                self.assertTrue(image["draft_file"].endswith(".jpg"))
                self.assertTrue((Path(temporary_directory) / image["draft_file"]).is_file())
            finally:
                generate_blog.DRAFTS_ROOT = original_drafts_root

    def test_image_command_updates_existing_text_draft(self):
        original_drafts_root = generate_blog.DRAFTS_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                generate_blog.DRAFTS_ROOT = Path(temporary_directory)
                draft = generate_blog.make_draft(
                    self.article, self.book, "https://example.com"
                )
                draft_path = generate_blog.DRAFTS_ROOT / (draft["slug"] + ".json")
                draft_path.write_text(json.dumps(draft), encoding="utf-8")
                image = {
                    "draft_file": "assets/a-useful-article.png",
                    "path": "assets/a-useful-article.png",
                    "alt": self.article["image_alt"],
                    "model": "gemini-3.1-flash-lite-image",
                    "model_url": "https://ai.google.dev/gemini-api/docs/image-generation",
                    "provider": "Google Gemini",
                }

                with patch.object(generate_blog, "generate_image", return_value=image):
                    generate_blog.generate_image_for_draft(draft["slug"])

                stored = json.loads(draft_path.read_text(encoding="utf-8"))
                self.assertEqual(stored["image"]["model"], "gemini-3.1-flash-lite-image")
            finally:
                generate_blog.DRAFTS_ROOT = original_drafts_root

    def test_image_command_reuses_existing_asset_without_calling_api(self):
        original_drafts_root = generate_blog.DRAFTS_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                generate_blog.DRAFTS_ROOT = Path(temporary_directory)
                assets_root = generate_blog.DRAFTS_ROOT / "assets"
                assets_root.mkdir()
                image_path = assets_root / (self.article["slug"] + ".jpg")
                image_path.write_bytes(b"\xff\xd8\xffexisting")
                draft = generate_blog.make_draft(
                    self.article, self.book, "https://example.com"
                )
                draft["image"] = {
                    "draft_file": "assets/" + image_path.name,
                    "path": "assets/" + image_path.name,
                    "alt": self.article["image_alt"],
                }
                draft_path = generate_blog.DRAFTS_ROOT / (draft["slug"] + ".json")
                draft_path.write_text(json.dumps(draft), encoding="utf-8")

                with patch.object(generate_blog, "generate_image") as generate_image:
                    generate_blog.generate_image_for_draft(draft["slug"])

                generate_image.assert_not_called()
                stored = json.loads(draft_path.read_text(encoding="utf-8"))
                self.assertEqual(stored["image"]["draft_file"], "assets/" + image_path.name)
                self.assertEqual(stored["image"]["alt"], self.article["image_alt"])
            finally:
                generate_blog.DRAFTS_ROOT = original_drafts_root

    def test_generate_reuses_matching_asset_without_calling_image_api(self):
        original_drafts_root = generate_blog.DRAFTS_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                generate_blog.DRAFTS_ROOT = Path(temporary_directory)
                assets_root = generate_blog.DRAFTS_ROOT / "assets"
                assets_root.mkdir()
                image_path = assets_root / (self.article["slug"] + ".jpg")
                image_path.write_bytes(b"\xff\xd8\xffexisting")
                with patch.object(generate_blog, "load_local_environment"), patch.dict(
                    os.environ,
                    {"GEMINI_API_KEY": "test-key"},
                    clear=False,
                ), patch.object(
                    generate_blog, "find_book", return_value=self.book
                ), patch.object(
                    generate_blog, "generate_article", return_value=self.article
                ), patch.object(generate_blog, "generate_image") as generate_image:
                    draft_path = generate_blog.generate_draft(
                        "example-book",
                        "https://example.com",
                        include_image=True,
                    )

                generate_image.assert_not_called()
                stored = json.loads(draft_path.read_text(encoding="utf-8"))
                self.assertEqual(stored["image"]["draft_file"], "assets/" + image_path.name)
            finally:
                generate_blog.DRAFTS_ROOT = original_drafts_root

    def test_text_draft_is_saved_when_optional_image_generation_fails(self):
        original_drafts_root = generate_blog.DRAFTS_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                generate_blog.DRAFTS_ROOT = Path(temporary_directory)
                with patch.object(generate_blog, "load_local_environment"), patch.dict(
                    os.environ,
                    {"GEMINI_API_KEY": "test-key"},
                    clear=False,
                ), patch.object(
                    generate_blog, "find_book", return_value=self.book
                ), patch.object(
                    generate_blog, "generate_article", return_value=self.article
                ), patch.object(
                    generate_blog,
                    "generate_image",
                    side_effect=RuntimeError("permission denied"),
                ):
                    with self.assertRaisesRegex(RuntimeError, "Text draft saved for review"):
                        generate_blog.generate_draft(
                            "example-book",
                            "https://example.com",
                            include_image=True,
                        )

                draft_path = Path(temporary_directory) / (self.article["slug"] + ".json")
                self.assertTrue(draft_path.is_file())
                self.assertIsNone(json.loads(draft_path.read_text(encoding="utf-8"))["image"])
            finally:
                generate_blog.DRAFTS_ROOT = original_drafts_root

    def test_publishing_reviewed_draft_writes_article_and_blog_index(self):
        with tempfile.TemporaryDirectory() as temporary_directory:
            original_drafts_root = generate_blog.DRAFTS_ROOT
            original_blog_root = generate_blog.BLOG_ROOT
            try:
                root = Path(temporary_directory)
                generate_blog.DRAFTS_ROOT = root / "drafts"
                generate_blog.BLOG_ROOT = root / "site" / "blog"
                generate_blog.DRAFTS_ROOT.mkdir()
                draft = generate_blog.make_draft(
                    self.article, self.book, "https://example.com"
                )
                draft_path = generate_blog.DRAFTS_ROOT / (draft["slug"] + ".json")
                draft_path.write_text(json.dumps(draft), encoding="utf-8")

                generate_blog.publish_draft(draft["slug"])

                article_path = generate_blog.BLOG_ROOT / draft["slug"] / "index.html"
                index_path = generate_blog.BLOG_ROOT / "index.html"
                self.assertTrue(article_path.is_file())
                self.assertIn("A Useful Article", article_path.read_text(encoding="utf-8"))
                self.assertIn("./a-useful-article/", index_path.read_text(encoding="utf-8"))
            finally:
                generate_blog.DRAFTS_ROOT = original_drafts_root
                generate_blog.BLOG_ROOT = original_blog_root

    def test_commit_and_push_stages_only_verified_blog_files(self):
        public_paths = [
            "blog/a-useful-article/index.html",
            "blog/a-useful-article/post.json",
            "blog/assets/a-useful-article.jpg",
            "blog/index.html",
        ]

        def fake_git(arguments):
            if arguments == ["diff", "--cached", "--name-only"]:
                return "\n".join(public_paths)
            return ""

        with patch.object(generate_blog, "run_git", side_effect=fake_git) as run_git:
            generate_blog.commit_and_push("a-useful-article", public_paths)

        self.assertEqual(run_git.call_args_list[0], call(["add", "--"] + public_paths))
        commit_call = next(
            tool_call
            for tool_call in run_git.call_args_list
            if tool_call.args[0][0] == "commit"
        )
        self.assertIn(
            "Co-authored-by: Copilot <223556219+Copilot@users.noreply.github.com>",
            commit_call.args[0],
        )
        self.assertEqual(run_git.call_args_list[-1], call(["push"]))

    def test_deploy_preflight_requires_git_cli(self):
        with patch.object(generate_blog, "find_git_executable", return_value=None):
            with self.assertRaisesRegex(RuntimeError, "Git CLI is required"):
                generate_blog.require_git_repository()

    def test_deploy_preflight_rejects_unsynchronized_upstream(self):
        def fake_git(arguments):
            if arguments == ["rev-parse", "--show-toplevel"]:
                return str(generate_blog.SITE_ROOT)
            if arguments == ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"]:
                return "origin/main"
            if arguments == ["diff", "--cached", "--name-only"]:
                return ""
            if arguments == ["rev-list", "--left-right", "--count", "HEAD...@{u}"]:
                return "0\t1"
            return ""

        with patch.object(generate_blog, "run_git", side_effect=fake_git):
            with self.assertRaisesRegex(RuntimeError, "must be synchronized"):
                generate_blog.require_git_repository()

    def test_deployment_paths_are_relative_to_site_repository_root(self):
        original_site_root = generate_blog.SITE_ROOT
        original_blog_root = generate_blog.BLOG_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                root = Path(temporary_directory)
                generate_blog.SITE_ROOT = root
                generate_blog.BLOG_ROOT = root / "blog"
                paths = generate_blog.deployment_paths(
                    "a-useful-article",
                    {"path": "assets/a-useful-article.jpg"},
                )
                self.assertEqual(
                    paths,
                    [
                        "blog/a-useful-article/index.html",
                        "blog/a-useful-article/post.json",
                        "blog/assets/a-useful-article.jpg",
                        "blog/index.html",
                    ],
                )
            finally:
                generate_blog.SITE_ROOT = original_site_root
                generate_blog.BLOG_ROOT = original_blog_root

    def test_generate_deploy_checks_git_before_external_generation(self):
        error_output = io.StringIO()
        with patch.object(generate_blog, "find_git_executable", return_value=None), patch.object(
            generate_blog, "generate_article"
        ) as generate_article, contextlib.redirect_stderr(error_output):
            result = generate_blog.main(
                [
                    "generate",
                    "--book",
                    "escape-velocity",
                    "--site-url",
                    "https://example.com",
                    "--confirm-external",
                    "--images",
                    "--deploy",
                ]
            )

        self.assertEqual(result, 1)
        self.assertIn("Git CLI is required", error_output.getvalue())
        generate_article.assert_not_called()

    def test_publish_and_deploy_requires_image_before_writing_public_files(self):
        original_drafts_root = generate_blog.DRAFTS_ROOT
        original_blog_root = generate_blog.BLOG_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                root = Path(temporary_directory)
                generate_blog.DRAFTS_ROOT = root / "drafts"
                generate_blog.BLOG_ROOT = root / "site" / "blog"
                generate_blog.DRAFTS_ROOT.mkdir()
                draft = generate_blog.make_draft(
                    self.article, self.book, "https://example.com"
                )
                draft_path = generate_blog.DRAFTS_ROOT / (draft["slug"] + ".json")
                draft_path.write_text(json.dumps(draft), encoding="utf-8")

                with patch.object(generate_blog, "require_git_repository") as git_check:
                    with self.assertRaisesRegex(ValueError, "image asset is required"):
                        generate_blog.publish_and_deploy(draft["slug"])

                git_check.assert_not_called()
                self.assertFalse(generate_blog.BLOG_ROOT.exists())
            finally:
                generate_blog.DRAFTS_ROOT = original_drafts_root
                generate_blog.BLOG_ROOT = original_blog_root

    def test_publish_and_deploy_publishes_only_after_image_validation(self):
        original_site_root = generate_blog.SITE_ROOT
        original_project_root = generate_blog.PROJECT_ROOT
        original_drafts_root = generate_blog.DRAFTS_ROOT
        original_blog_root = generate_blog.BLOG_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                root = Path(temporary_directory)
                generate_blog.PROJECT_ROOT = root
                generate_blog.SITE_ROOT = root / "publish" / "book-hub"
                generate_blog.DRAFTS_ROOT = root / "publish" / "blog-drafts"
                generate_blog.BLOG_ROOT = generate_blog.SITE_ROOT / "blog"
                assets_root = generate_blog.DRAFTS_ROOT / "assets"
                assets_root.mkdir(parents=True)
                image_path = assets_root / (self.article["slug"] + ".jpg")
                image_path.write_bytes(b"\xff\xd8\xffverified")
                draft = generate_blog.make_draft(
                    self.article, self.book, "https://example.com"
                )
                draft["image"] = {
                    "draft_file": "assets/" + image_path.name,
                    "path": "assets/" + image_path.name,
                    "alt": self.article["image_alt"],
                }
                draft_path = generate_blog.DRAFTS_ROOT / (draft["slug"] + ".json")
                draft_path.write_text(json.dumps(draft), encoding="utf-8")

                with patch.object(generate_blog, "require_git_repository") as git_check, patch.object(
                    generate_blog, "commit_and_push"
                ) as commit_and_push:
                    generate_blog.publish_and_deploy(draft["slug"])

                article_path = generate_blog.BLOG_ROOT / draft["slug"] / "index.html"
                public_image = generate_blog.BLOG_ROOT / "assets" / image_path.name
                self.assertTrue(article_path.is_file())
                self.assertTrue(public_image.is_file())
                self.assertEqual(public_image.read_bytes(), image_path.read_bytes())
                git_check.assert_called_once()
                commit_and_push.assert_called_once()
            finally:
                generate_blog.SITE_ROOT = original_site_root
                generate_blog.PROJECT_ROOT = original_project_root
                generate_blog.DRAFTS_ROOT = original_drafts_root
                generate_blog.BLOG_ROOT = original_blog_root

    def test_search_console_request_filters_the_exact_page_and_returns_metrics(self):
        response = {
            "rows": [
                {
                    "keys": ["bioelectricity"],
                    "clicks": 4,
                    "impressions": 120,
                    "ctr": 0.01,
                    "position": 11.25,
                }
            ]
        }
        endpoint = Mock()
        endpoint.execute.return_value = response
        analytics = Mock()
        analytics.query.return_value = endpoint
        service = Mock()
        service.searchanalytics.return_value = analytics
        build = Mock(return_value=service)
        credentials = Mock()
        credentials_module = types.ModuleType("google.oauth2.service_account")
        credentials_module.Credentials = Mock()
        credentials_module.Credentials.from_service_account_file.return_value = credentials
        google_module = types.ModuleType("google")
        google_module.__path__ = []
        oauth_module = types.ModuleType("google.oauth2")
        oauth_module.__path__ = []
        auth_module = types.ModuleType("google.auth")
        auth_module.__path__ = []
        auth_exceptions = types.ModuleType("google.auth.exceptions")
        auth_exceptions.GoogleAuthError = type("GoogleAuthError", (Exception,), {})
        google_api_module = types.ModuleType("googleapiclient")
        google_api_module.__path__ = []
        discovery_module = types.ModuleType("googleapiclient.discovery")
        discovery_module.build = build
        errors_module = types.ModuleType("googleapiclient.errors")
        errors_module.HttpError = type("HttpError", (Exception,), {})

        with tempfile.TemporaryDirectory() as temporary_directory:
            credential_file = Path(temporary_directory) / "service-account.json"
            credential_file.write_text("{}", encoding="utf-8")
            environment = {
                "GSC_PROPERTY": "sc-domain:example.com",
                "GSC_SERVICE_ACCOUNT_FILE": str(credential_file),
            }
            modules = {
                "google": google_module,
                "google.oauth2": oauth_module,
                "google.oauth2.service_account": credentials_module,
                "google.auth": auth_module,
                "google.auth.exceptions": auth_exceptions,
                "googleapiclient": google_api_module,
                "googleapiclient.discovery": discovery_module,
                "googleapiclient.errors": errors_module,
            }
            with patch.object(generate_blog, "load_local_environment"), patch.dict(
                os.environ, environment, clear=False
            ), patch.dict(sys.modules, modules):
                result = generate_blog.fetch_search_console_queries(
                    "https://example.com/blog/a-useful-article/", days=30
                )

        request = analytics.query.call_args.kwargs
        self.assertEqual(request["siteUrl"], "sc-domain:example.com")
        self.assertEqual(request["body"]["dimensions"], ["query"])
        self.assertEqual(
            request["body"]["dimensionFilterGroups"][0]["filters"][0],
            {
                "dimension": "page",
                "operator": "equals",
                "expression": "https://example.com/blog/a-useful-article/",
            },
        )
        self.assertEqual(result["queries"][0]["query"], "bioelectricity")
        self.assertEqual(result["queries"][0]["average_position"], 11.25)
        self.assertTrue(result["queries"][0]["underperforming"])

    def test_optimizer_includes_query_metrics_and_preserves_image_metadata(self):
        image_metadata = {
            "draft_file": "assets/a-useful-article.jpg",
            "path": "assets/a-useful-article.jpg",
            "alt": self.article["image_alt"],
        }
        article = generate_blog.make_draft(
            self.article, self.book, "https://example.com"
        )
        article["image"] = image_metadata
        editable = {
            "title": "A Better Article",
            "description": "A more useful description.",
            "angle": "A refined editorial perspective.",
            "keywords": ["bioelectricity", "systems thinking", "book notes"],
            "sections": self.article["sections"],
        }
        client = Mock()
        client.models.generate_content.return_value.text = json.dumps(editable)
        google_module = types.ModuleType("google")
        google_module.__path__ = []
        genai_module = types.ModuleType("google.genai")
        genai_module.Client = Mock(return_value=client)
        google_module.genai = genai_module
        genai_types_module = types.ModuleType("google.genai.types")
        genai_types_module.GenerateContentConfig = Mock(return_value="json-config")
        genai_module.types = genai_types_module
        genai_errors_module = types.ModuleType("google.genai.errors")
        genai_errors_module.APIError = RuntimeError
        search_data = {
            "page": article["canonical_url"],
            "queries": [{"query": "bioelectricity", "average_position": 11.25}],
        }

        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}, clear=False), patch.object(
            generate_blog, "load_local_environment"
        ), patch.dict(
            sys.modules,
            {
                "google": google_module,
                "google.genai": genai_module,
                "google.genai.types": genai_types_module,
                "google.genai.errors": genai_errors_module,
            },
        ), patch.object(generate_blog, "generate_image") as generate_image:
            optimized = generate_blog.optimize_article_text(article, search_data)

        prompt = client.models.generate_content.call_args.kwargs["contents"]
        self.assertIn("bioelectricity", prompt)
        self.assertIn("locked_image_metadata", prompt)
        self.assertEqual(optimized["image"], image_metadata)
        self.assertEqual(optimized["canonical_url"], article["canonical_url"])
        generate_image.assert_not_called()

    def test_text_only_deployment_stages_no_image_and_preserves_its_bytes(self):
        original_site_root = generate_blog.SITE_ROOT
        original_project_root = generate_blog.PROJECT_ROOT
        original_drafts_root = generate_blog.DRAFTS_ROOT
        original_blog_root = generate_blog.BLOG_ROOT
        with tempfile.TemporaryDirectory() as temporary_directory:
            try:
                root = Path(temporary_directory)
                generate_blog.PROJECT_ROOT = root
                generate_blog.SITE_ROOT = root / "publish" / "book-hub"
                generate_blog.DRAFTS_ROOT = root / "publish" / "blog-drafts"
                generate_blog.BLOG_ROOT = generate_blog.SITE_ROOT / "blog"
                draft_assets = generate_blog.DRAFTS_ROOT / "assets"
                public_assets = generate_blog.BLOG_ROOT / "assets"
                draft_assets.mkdir(parents=True)
                public_assets.mkdir(parents=True)

                draft = generate_blog.make_draft(
                    self.article, self.book, "https://example.com"
                )
                image_bytes = b"\xff\xd8\xfflocked-image"
                image_name = draft["slug"] + ".jpg"
                image_metadata = {
                    "draft_file": "assets/" + image_name,
                    "path": "assets/" + image_name,
                    "alt": self.article["image_alt"],
                    "model": "test-image-model",
                    "model_url": "https://example.com/image-model",
                    "provider": "Test",
                }
                draft["image"] = image_metadata
                (draft_assets / image_name).write_bytes(image_bytes)
                (public_assets / image_name).write_bytes(image_bytes)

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
                post_dir = generate_blog.BLOG_ROOT / draft["slug"]
                post_dir.mkdir()
                (post_dir / "post.json").write_text(
                    json.dumps(post_metadata), encoding="utf-8"
                )
                optimized = dict(draft)
                optimized["title"] = "A Better Article"

                with patch.object(generate_blog, "require_git_repository") as git_check, patch.object(
                    generate_blog, "commit_and_push"
                ) as commit_and_push:
                    generate_blog.deploy_optimized_draft(optimized, image_metadata)

                expected_paths = [
                    "blog/a-useful-article/index.html",
                    "blog/a-useful-article/post.json",
                    "blog/index.html",
                ]
                self.assertEqual((public_assets / image_name).read_bytes(), image_bytes)
                git_check.assert_called_once_with(expected_paths)
                commit_and_push.assert_called_once_with(
                    "a-useful-article", expected_paths, operation="Optimize"
                )
                self.assertEqual(
                    json.loads((post_dir / "post.json").read_text(encoding="utf-8"))["title"],
                    "A Better Article",
                )
            finally:
                generate_blog.SITE_ROOT = original_site_root
                generate_blog.PROJECT_ROOT = original_project_root
                generate_blog.DRAFTS_ROOT = original_drafts_root
                generate_blog.BLOG_ROOT = original_blog_root

    def test_site_url_requires_https_and_no_trailing_slash(self):
        with self.assertRaises(ValueError):
            generate_blog.validate_site_url("http://example.com")
        with self.assertRaises(ValueError):
            generate_blog.validate_site_url("https://example.com/")
        self.assertEqual(generate_blog.validate_site_url("https://example.com/books"), "https://example.com/books")


if __name__ == "__main__":
    unittest.main()
