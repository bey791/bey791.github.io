#!/usr/bin/env python3
"""Pre-merge guard for llms.txt, llms-full.txt, and robots.txt.

Python 3 stdlib only. Always validates file content against the live Be Leaded
positioning on main. In PR mode (--base-sha and --head-sha), also enforces an
explicit review gate and an llms.txt anti-dilution gate when those files change.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

WATCHED_FILES = ("llms.txt", "llms-full.txt", "robots.txt")
REQUIRED_ROOT_FILES = ("llms.txt", "robots.txt")

# Verified present on current main in both llms.txt and llms-full.txt.
REQUIRED_LLMS_STRINGS = (
    "Be Leaded",
    "https://www.beleaded.com",
    "Ahmad Khan",
    "cold email",
    "lead generation",
    "email marketing",
    "paid social",
    "AI",
)

REQUIRED_ROBOTS_STRINGS = (
    "Allow: /",
    "Sitemap: https://www.beleaded.com/sitemap.xml",
    "GPTBot",
    "OAI-SearchBot",
    "ChatGPT-User",
    "ClaudeBot",
    "PerplexityBot",
    "Bingbot",
    "Google-Extended",
)

PROTECTED_ROBOTS_PATHS = (
    "/sitemap.xml",
    "/llms.txt",
    "/services/",
    "/guides/",
    "/tools/",
)

REVIEW_MARKER = "LLMS-ROBOTS-REVIEW-APPROVED:"
SHRINK_MARKER = "LLMS-SHRINK-APPROVED:"
SHRINK_LIMIT = 0.20
REQUIRED_APPROVER = "bey791"

PHONE_RE = re.compile(r"\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b")
# $25k / $25K / $25k/month, etc. Not present on current main.
PRICE_25K_RE = re.compile(r"\$25k\b", re.IGNORECASE)
# Agency-pricing uses of $25,000. Current llms.txt has none. Current
# llms-full.txt cites "$25,000 variable" SDR pay from The Bridge Group, which
# must keep passing.
PRICE_25000_MONTH_RE = re.compile(
    r"\$25,000(?:\s*(?:a|/|per)\s*month|\s*/\s*mo\b)",
    re.IGNORECASE,
)
FROM_25000_RE = re.compile(r"\bfrom\s+\$25,000\b", re.IGNORECASE)
DISALLOW_RE = re.compile(r"(?i)^disallow:\s*(.*)$")


class GuardFailure(Exception):
    """Raised when the guard cannot complete a required check."""


def repo_root_from(start: Path | None = None) -> Path:
    if start is not None:
        return start.resolve()
    env_root = os.environ.get("GITHUB_WORKSPACE")
    if env_root:
        return Path(env_root).resolve()
    return Path.cwd().resolve()


def read_text(path: Path) -> str:
    return path.read_text(encoding="utf-8")


def git_output(root: Path, *args: str) -> str:
    try:
        return subprocess.check_output(
            ["git", *args],
            cwd=root,
            text=True,
            stderr=subprocess.PIPE,
        )
    except subprocess.CalledProcessError as exc:
        detail = (exc.stderr or exc.stdout or str(exc)).strip()
        raise GuardFailure(f"git {' '.join(args)} failed: {detail}") from exc


def changed_watched_files(root: Path, base_sha: str, head_sha: str) -> list[str]:
    out = git_output(root, "diff", "--name-only", f"{base_sha}..{head_sha}")
    changed = []
    for line in out.splitlines():
        name = line.strip()
        if name in WATCHED_FILES:
            changed.append(name)
    return changed


def git_show_text(root: Path, sha: str, relpath: str) -> str | None:
    try:
        return subprocess.check_output(
            ["git", "show", f"{sha}:{relpath}"],
            cwd=root,
            text=True,
            stderr=subprocess.PIPE,
        )
    except subprocess.CalledProcessError:
        return None


def non_whitespace_count(text: str) -> int:
    return sum(1 for ch in text if not ch.isspace())


def review_marker_ok(pr_body: str) -> bool:
    if not pr_body:
        return False
    for line in pr_body.splitlines():
        idx = line.find(REVIEW_MARKER)
        if idx == -1:
            continue
        rest = line[idx + len(REVIEW_MARKER) :]
        if non_whitespace_count(rest) >= 10:
            return True
    # Also accept the marker followed by text on the same logical remainder
    # of the body, in case the reason wraps after the marker.
    idx = pr_body.find(REVIEW_MARKER)
    if idx != -1:
        rest = pr_body[idx + len(REVIEW_MARKER) :]
        if non_whitespace_count(rest) >= 10:
            return True
    return False


def shrink_marker_ok(pr_body: str) -> bool:
    if not pr_body:
        return False
    return any(SHRINK_MARKER in line for line in pr_body.splitlines())


def github_api_get(url: str, token: str) -> tuple[object, str]:
    req = urllib.request.Request(
        url,
        headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "llms-robots-guard",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            body = resp.read().decode("utf-8")
            link = resp.headers.get("Link") or ""
            return json.loads(body), link
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", "replace")
        raise GuardFailure(f"GitHub API {exc.code} for {url}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise GuardFailure(f"GitHub API request failed for {url}: {exc}") from exc


def next_link(link_header: str) -> str | None:
    if not link_header:
        return None
    for part in link_header.split(","):
        section = part.strip()
        if 'rel="next"' in section:
            start = section.find("<")
            end = section.find(">")
            if start != -1 and end != -1:
                return section[start + 1 : end]
    return None


def bey791_approved_review() -> bool:
    token = os.environ.get("GITHUB_TOKEN") or ""
    repo = os.environ.get("GITHUB_REPOSITORY") or ""
    pr_number = os.environ.get("PR_NUMBER") or ""
    if not token or not repo or not pr_number:
        return False
    url = f"https://api.github.com/repos/{repo}/pulls/{pr_number}/reviews?per_page=100"
    latest_state = None
    while url:
        payload, link = github_api_get(url, token)
        if not isinstance(payload, list):
            raise GuardFailure("GitHub reviews API returned a non-list payload")
        for review in payload:
            if not isinstance(review, dict):
                continue
            user = review.get("user") or {}
            login = user.get("login") if isinstance(user, dict) else None
            if login != REQUIRED_APPROVER:
                continue
            state = review.get("state")
            if state in {"APPROVED", "CHANGES_REQUESTED", "DISMISSED"}:
                latest_state = state
        url = next_link(link)
    return latest_state == "APPROVED"


def check_robots(text: str) -> list[str]:
    failures: list[str] = []
    for needle in REQUIRED_ROBOTS_STRINGS:
        if needle not in text:
            failures.append(f"robots.txt: missing required string {needle!r}")

    for raw in text.splitlines():
        stripped = raw.strip()
        if stripped == "Disallow: /":
            failures.append(
                "robots.txt: whole-site Disallow is forbidden (stripped line equal to 'Disallow: /')"
            )
            continue
        match = DISALLOW_RE.match(stripped)
        if not match:
            continue
        disallow_path = match.group(1).strip()
        if not disallow_path:
            continue
        blocked = [
            protected
            for protected in PROTECTED_ROBOTS_PATHS
            if protected == disallow_path
            or protected.startswith(disallow_path)
            or disallow_path.startswith(protected)
        ]
        if blocked:
            failures.append(
                "robots.txt: Disallow blocks protected path(s) "
                f"{', '.join(blocked)} via line {stripped!r}"
            )
    return failures


def banned_llms_failures(filename: str, text: str) -> list[str]:
    failures: list[str] = []
    if "israel" in text.lower():
        failures.append(f"{filename}: banned term 'israel' (case-insensitive)")
    if PRICE_25K_RE.search(text):
        failures.append(f"{filename}: banned price pattern '$25k'")
    if filename == "llms.txt" and "$25,000" in text:
        failures.append(f"{filename}: banned price pattern '$25,000'")
    if filename == "llms-full.txt" and (
        PRICE_25000_MONTH_RE.search(text) or FROM_25000_RE.search(text)
    ):
        failures.append(
            f"{filename}: banned agency-pricing pattern '$25,000' "
            "(monthly/from price; SDR salary citations on main are allowed)"
        )
    if "\u2013" in text:
        failures.append(f"{filename}: banned en dash (U+2013)")
    if "\u2014" in text:
        failures.append(f"{filename}: banned em dash (U+2014)")
    phones = PHONE_RE.findall(text)
    if phones:
        sample = ", ".join(phones[:3])
        failures.append(f"{filename}: banned US phone number pattern ({sample})")
    return failures


def check_llms_file(filename: str, text: str) -> list[str]:
    failures: list[str] = []
    for needle in REQUIRED_LLMS_STRINGS:
        if needle not in text:
            failures.append(f"{filename}: missing required string {needle!r}")
    failures.extend(banned_llms_failures(filename, text))
    return failures


def validate_content(root: Path) -> list[str]:
    failures: list[str] = []
    for name in REQUIRED_ROOT_FILES:
        path = root / name
        if not path.is_file():
            failures.append(f"{name}: required file is missing")

    robots_path = root / "robots.txt"
    if robots_path.is_file():
        failures.extend(check_robots(read_text(robots_path)))

    llms_path = root / "llms.txt"
    if llms_path.is_file():
        failures.extend(check_llms_file("llms.txt", read_text(llms_path)))

    full_path = root / "llms-full.txt"
    if full_path.is_file():
        failures.extend(check_llms_file("llms-full.txt", read_text(full_path)))
    return failures


def check_review_gate(changed: list[str], pr_body: str) -> list[str]:
    if not changed:
        return []
    if review_marker_ok(pr_body):
        return []
    try:
        if bey791_approved_review():
            return []
    except GuardFailure as exc:
        return [
            "review gate: PR edits "
            + ", ".join(changed)
            + " without LLMS-ROBOTS-REVIEW-APPROVED: "
            "and GitHub review lookup failed: "
            + str(exc)
        ]
    return [
        "review gate: PR edits "
        + ", ".join(changed)
        + " and is missing both (a) PR_BODY line "
        "'LLMS-ROBOTS-REVIEW-APPROVED:' followed by at least 10 "
        "non-whitespace characters naming reviewer and reason, and "
        "(b) an APPROVED GitHub review from bey791"
    ]


def check_shrink_gate(
    root: Path,
    base_sha: str,
    changed: list[str],
    pr_body: str,
) -> list[str]:
    if "llms.txt" not in changed:
        return []
    base_text = git_show_text(root, base_sha, "llms.txt")
    head_path = root / "llms.txt"
    if base_text is None:
        return ["anti-dilution gate: could not read llms.txt at base SHA"]
    if not head_path.is_file():
        return ["anti-dilution gate: llms.txt is missing at HEAD"]
    head_text = read_text(head_path)
    base_len = len(base_text)
    head_len = len(head_text)
    if base_len <= 0:
        return []
    shrink = (base_len - head_len) / base_len
    if shrink > SHRINK_LIMIT and not shrink_marker_ok(pr_body):
        pct = shrink * 100
        return [
            "anti-dilution gate: llms.txt shrank by "
            f"{pct:.1f}% ({base_len} -> {head_len} chars), more than 20%, "
            "without an explicit 'LLMS-SHRINK-APPROVED:' line in PR_BODY"
        ]
    return []


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Validate llms.txt, llms-full.txt, and robots.txt before merge."
    )
    parser.add_argument("--base-sha", default="", help="PR base commit SHA")
    parser.add_argument("--head-sha", default="", help="PR head commit SHA")
    parser.add_argument(
        "--repo-root",
        default="",
        help="Repository root (defaults to GITHUB_WORKSPACE or cwd)",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    root = repo_root_from(Path(args.repo_root) if args.repo_root else None)
    failures: list[str] = []
    notes: list[str] = []

    failures.extend(validate_content(root))

    pr_mode = bool(args.base_sha and args.head_sha)
    changed: list[str] = []
    if pr_mode:
        try:
            changed = changed_watched_files(root, args.base_sha, args.head_sha)
        except GuardFailure as exc:
            failures.append(str(exc))
            changed = []
        pr_body = os.environ.get("PR_BODY") or ""
        if changed:
            notes.append("PR mode: watched files changed: " + ", ".join(changed))
            failures.extend(check_review_gate(changed, pr_body))
            failures.extend(check_shrink_gate(root, args.base_sha, changed, pr_body))
        else:
            notes.append("PR mode: llms.txt, llms-full.txt, and robots.txt unchanged")
    else:
        notes.append("content-only mode (no --base-sha/--head-sha)")

    if failures:
        print("LLMs and robots guard FAILED")
        for item in failures:
            print(f"FAIL: {item}")
        for note in notes:
            print(f"NOTE: {note}")
        return 1

    print("LLMs and robots guard PASSED")
    print("OK: robots.txt required allow/sitemap/crawler rules")
    print("OK: llms.txt required positioning strings and banned-pattern checks")
    full_path = root / "llms-full.txt"
    if full_path.is_file():
        print("OK: llms-full.txt required positioning strings and banned-pattern checks")
    else:
        print("OK: llms-full.txt not present; skipped optional file checks")
    for note in notes:
        print(f"NOTE: {note}")
    if pr_mode and changed:
        print("OK: review gate and anti-dilution gate")
    return 0


if __name__ == "__main__":
    sys.exit(main())
