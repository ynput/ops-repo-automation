#!/usr/bin/env bash
# Build the docs with mike and deploy them to the gh-pages branch.
#
# Shared by the deploy workflows (.github/workflows/deploy_mkdocs.yml,
# .github/workflows/deploy_mkdocs_remote_repo.yml and
# .forgejo/workflows/deploy_mkdocs_remote.yml). Run it from the root of the
# repository being documented, with this folder checked out to .docs-setup/
# and uv installed:
#
#     bash .docs-setup/mkdocs/deploy.sh [--remote <name>] [--version <v>] [--no-push]
#
#   --remote <name>  git remote to deploy to (default: origin)
#   --version <v>    version to deploy (default: the tag from GITHUB_REF,
#                    test-build when the run doesn't come from a tag)
#   --no-push        commit to the local gh-pages branch only, for testing
#
# Steps: install the shared requirements in a virtual environment, deploy the
# version with the `latest` alias, make `latest` the default, delete old
# versions (cleanup_versions.py) and, for a tag, delete `test-build`.
set -euo pipefail

remote=origin
version=
push=(--push)
while [ $# -gt 0 ]; do
  case "$1" in
    --remote) remote=$2; shift 2 ;;
    --version) version=$2; shift 2 ;;
    --no-push) push=(); shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done

setup_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

# The tag that triggered the run, test-build otherwise.
from_tag=false
if [ -z "$version" ]; then
  if [[ "${GITHUB_REF:-}" == refs/tags/* ]]; then
    version=${GITHUB_REF#refs/tags/}
    from_tag=true
  else
    version=test-build
  fi
fi
echo "Deploying version '$version' to $remote/gh-pages"

# A virtual environment, as some runners refuse system-wide pip installs
# (PEP 668). Inside .docs-setup/, which repositories ignore.
venv="$setup_dir/../.venv"
uv venv --quiet --allow-existing --python 3.12 "$venv"
requirements=(-r "$setup_dir/requirements.txt")
# Repositories that don't use the shared base config yet
if [ -f mkdocs_requirements.txt ]; then
  requirements+=(-r mkdocs_requirements.txt)
fi
# One call, so both files are resolved together
VIRTUAL_ENV="$venv" uv pip install --quiet "${requirements[@]}"
if [ -d "$venv/Scripts" ]; then
  PATH="$venv/Scripts:$PATH"  # Windows, for local runs
else
  PATH="$venv/bin:$PATH"
fi

mike_args=(--branch gh-pages --remote "$remote" "${push[@]}")
mike deploy --update-aliases "$version" latest "${mike_args[@]}"
mike set-default latest "${mike_args[@]}"

python "$setup_dir/cleanup_versions.py" "${mike_args[@]}"

if $from_tag && [ "$version" != test-build ]; then
  if mike list --branch gh-pages --remote "$remote" | grep -q "^test-build\$"; then
    echo "Version 'test-build' found. Deleting..."
    mike delete test-build "${mike_args[@]}"
  fi
fi
