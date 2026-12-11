"""Shared MkDocs hooks for the API docs of AYON repositories.

- Add temporary `__init__.py` files to Python folders that miss one, so
  `mkdocs-autoapi` doesn't skip them, and remove them after the build.
- Remove `__pycache__` folders before the build.
- Switch the built site to its narrow layout at 997px, as AYONpedia does,
  instead of Material's 1220px and 960px (`use_ayonpedia_breakpoint`).
- Options a repository can set under `extra` in its `mkdocs.yml`:
  - `private: true` hides the repository link and the source code of
    documented objects, for private repositories.
  - `document_root_files: true` documents the Python files in the
    repository root, which are ignored by default.
"""
from __future__ import annotations

import logging
import os
import re
from pathlib import Path
from shutil import rmtree
from typing import TYPE_CHECKING

from mkdocs.plugins import event_priority

if TYPE_CHECKING:
    from mkdocs.config.defaults import MkDocsConfig

# Top level folders scanned for Python packages that miss `__init__.py`.
# Folders that don't exist in a repository are skipped.
SCAN_ROOTS = ("client", "server", "services", "service", "common")

log = logging.getLogger("mkdocs.hooks.ayon")

_created_init_files: list[Path] = []


def _is_hidden(path: Path, root: Path) -> bool:
    return any(
        part.startswith(".") for part in path.relative_to(root).parts
    )


def add_missing_init_files(roots: tuple[str, ...]) -> None:
    """Add `__init__.py` to every folder with Python files that misses one.

    Parent folders up to and including the root get one too, so the whole
    package path is importable.
    """
    for root in roots:
        root_path = Path(root).resolve()
        if not root_path.is_dir():
            continue
        for dirpath, _, files in os.walk(root_path):
            path = Path(dirpath)
            if "__init__.py" in files or _is_hidden(path, root_path):
                continue
            if not any(name.endswith(".py") for name in files):
                continue
            while True:
                init_file = path / "__init__.py"
                if init_file.exists():
                    break
                init_file.touch()
                _created_init_files.append(init_file)
                log.info("Created temporary '%s'", init_file)
                if path == root_path:
                    break
                path = path.parent


def remove_missing_init_files() -> None:
    """Remove the `__init__.py` files added by `add_missing_init_files`."""
    while _created_init_files:
        init_file = _created_init_files.pop()
        init_file.unlink(missing_ok=True)
        log.info("Removed temporary '%s'", init_file)


def remove_pycache_dirs() -> None:
    """Remove all `__pycache__` folders in the repository."""
    for dirpath, dirs, _ in os.walk("."):
        if "__pycache__" in dirs:
            dirs.remove("__pycache__")
            rmtree(Path(dirpath, "__pycache__"))


# Material switches to its narrow layout in two steps: the page list goes into
# the drawer below 76.25em (1220px) and the table of contents below 60em
# (960px). AYONpedia (Docusaurus) does both at 997px. Material's breakpoints
# are compiled into its stylesheet and script, so the built copies get
# AYONpedia's: 62.3125em is 997px. css/ayon-theme.css uses the same values.
WIDE = "62.3125em"       # min-width, 997px
NARROW = "62.296875em"   # max-width, 996.75px
_BREAKPOINTS = {
    "min-width:76.25em": f"min-width:{WIDE}",
    "max-width:76.234375em": f"max-width:{NARROW}",
    "min-width:60em": f"min-width:{WIDE}",
    "max-width:59.984375em": f"max-width:{NARROW}",
}


def use_ayonpedia_breakpoint(site_dir: Path) -> None:
    """Rewrite Material's two layout breakpoints to 997px in the built site."""
    for css in site_dir.glob("assets/stylesheets/main.*.min.css"):
        text = css.read_text(encoding="utf-8")

        def media(match: re.Match) -> str:
            query = match.group(0)
            for old, new in _BREAKPOINTS.items():
                query = query.replace(old, new)
            return query

        css.write_text(re.sub(r"@media[^{]*", media, text), encoding="utf-8")
    for js in site_dir.glob("assets/javascripts/bundle.*.min.js"):
        text = js.read_text(encoding="utf-8")
        for old in ("(min-width: 76.25em)", "(min-width: 60em)"):
            text = text.replace(old, f"(min-width: {WIDE})")
        js.write_text(text, encoding="utf-8")


def _nav_pages(nav: list) -> list[str]:
    """The Markdown files of a nav, in order (links and generated entries skipped)."""
    pages: list[str] = []
    for item in nav:
        value = next(iter(item.values())) if isinstance(item, dict) else item
        if isinstance(value, list):
            pages.extend(_nav_pages(value))
        elif isinstance(value, str) and value.endswith(".md") and "://" not in value:
            pages.append(value)
    return pages


# mkdocs hooks ----------------------------------------------------------------


# Run before the plugins read their options.
@event_priority(100)
def on_config(config: MkDocsConfig) -> MkDocsConfig:
    if not config.site_url:
        # The llmstxt plugin needs it for the links in llms.txt and the
        # Markdown copies. The sites are published at docs.ayon.dev/<repo>/
        # with mike, `latest` being the default version.
        config.site_url = f"https://docs.ayon.dev/{config.site_name}/latest/"
        log.info("site_url set to %s", config.site_url)

    # llms.txt lists the written pages of the nav first, in nav order, then
    # the generated API reference (the section in base.yml).
    if "llmstxt" in config.plugins:
        pages = _nav_pages(config.nav or [])
        if pages:
            sections = config.plugins["llmstxt"].config.sections
            others = dict(sections)
            sections.clear()
            sections["Pages"] = pages
            sections.update(others)

    if config.extra.get("private", False):
        # Drop the repository link even if `repo_url` was set by mistake.
        config.repo_url = None
        config.repo_name = None
        config.edit_uri = None
        handlers = config.plugins["mkdocstrings"].config.handlers
        python_handler = handlers.setdefault("python", {})
        python_handler.setdefault("options", {})["show_source"] = False
        log.info("Private repository: repository link and source code hidden")

    if config.extra.get("document_root_files", False):
        autoapi_ignore = (
            config.plugins["mkdocs-autoapi"].config.autoapi_ignore
        )
        autoapi_ignore[:] = [
            pattern for pattern in autoapi_ignore if pattern != "./*.py"
        ]
        log.info("Python files in the repository root are documented")
    return config


def on_startup(*, command: str, dirty: bool) -> None:
    remove_pycache_dirs()


def on_pre_build(config: MkDocsConfig) -> None:
    try:
        add_missing_init_files(SCAN_ROOTS)
    except BaseException:
        remove_missing_init_files()
        raise


def on_post_build(config: MkDocsConfig) -> None:
    remove_missing_init_files()
    use_ayonpedia_breakpoint(Path(config.site_dir))


def on_build_error(error: Exception) -> None:
    remove_missing_init_files()
