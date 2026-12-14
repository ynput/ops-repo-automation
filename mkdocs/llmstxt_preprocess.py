"""Pre-processing of the pages for the Markdown copies of the llmstxt plugin.

The pages show the source code of every documented object in a collapsed
`<details class="mkdocstrings-source">`. It is most of a page's size, so the
Markdown copies and llms-full.txt leave it out: they keep the signatures,
docstrings and parameter tables. The source stays on the HTML page and in the
repository.
"""
from __future__ import annotations


def preprocess(soup, output: str) -> None:
    for details in soup.select("details.mkdocstrings-source"):
        details.decompose()
