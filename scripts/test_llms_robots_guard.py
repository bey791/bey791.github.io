#!/usr/bin/env python3
"""Unit tests for scripts/check_llms_robots_guard.py. Stdlib only."""
from __future__ import annotations

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GUARD = ROOT / "scripts" / "check_llms_robots_guard.py"
SOURCE_FILES = ("llms.txt", "llms-full.txt", "robots.txt")


def run_guard(cwd: Path, extra_args: list[str] | None = None, env: dict | None = None):
    merged = os.environ.copy()
    merged.pop("PR_BODY", None)
    merged.pop("GITHUB_TOKEN", None)
    merged.pop("GITHUB_REPOSITORY", None)
    merged.pop("PR_NUMBER", None)
    if env:
        merged.update(env)
    cmd = [sys.executable, str(GUARD), "--repo-root", str(cwd)]
    if extra_args:
        cmd.extend(extra_args)
    return subprocess.run(cmd, cwd=cwd, text=True, capture_output=True, env=merged)


def copy_site_files(dest: Path) -> None:
    for name in SOURCE_FILES:
        shutil.copy2(ROOT / name, dest / name)


def git(cwd: Path, *args: str) -> str:
    return subprocess.check_output(["git", *args], cwd=cwd, text=True).strip()


def init_repo_with_site_files(dest: Path) -> tuple[str, str]:
    subprocess.check_call(
        ["git", "init", "-b", "main"],
        cwd=dest,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    subprocess.check_call(["git", "config", "user.email", "guard-test@example.com"], cwd=dest)
    subprocess.check_call(["git", "config", "user.name", "Guard Test"], cwd=dest)
    subprocess.check_call(["git", "config", "commit.gpgsign", "false"], cwd=dest)
    copy_site_files(dest)
    subprocess.check_call(["git", "add", *SOURCE_FILES], cwd=dest)
    subprocess.check_call(["git", "commit", "-m", "base"], cwd=dest, stdout=subprocess.DEVNULL)
    base = git(dest, "rev-parse", "HEAD")
    return base, base


class ContentGuardTests(unittest.TestCase):
    def test_current_main_content_passes(self):
        result = run_guard(ROOT)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn("PASSED", result.stdout)

    def test_missing_be_leaded_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            copy_site_files(dest)
            text = (dest / "llms.txt").read_text(encoding="utf-8").replace("Be Leaded", "Agency")
            (dest / "llms.txt").write_text(text, encoding="utf-8")
            result = run_guard(dest)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("missing required string 'Be Leaded'", result.stdout)

    def test_banned_israel_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            copy_site_files(dest)
            path = dest / "llms.txt"
            path.write_text(path.read_text(encoding="utf-8") + "\nIsrael office\n", encoding="utf-8")
            result = run_guard(dest)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("banned term 'israel'", result.stdout)

    def test_em_dash_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            copy_site_files(dest)
            path = dest / "llms.txt"
            path.write_text(path.read_text(encoding="utf-8") + "\nprice \u2014 details\n", encoding="utf-8")
            result = run_guard(dest)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("banned em dash", result.stdout)

    def test_robots_whole_site_disallow_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            copy_site_files(dest)
            path = dest / "robots.txt"
            path.write_text(path.read_text(encoding="utf-8") + "\nDisallow: /\n", encoding="utf-8")
            result = run_guard(dest)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("whole-site Disallow", result.stdout)


class PullRequestGateTests(unittest.TestCase):
    def _edit_llms(self, dest: Path, transform) -> str:
        path = dest / "llms.txt"
        path.write_text(transform(path.read_text(encoding="utf-8")), encoding="utf-8")
        subprocess.check_call(["git", "add", "llms.txt"], cwd=dest)
        subprocess.check_call(
            ["git", "commit", "-m", "edit llms"],
            cwd=dest,
            stdout=subprocess.DEVNULL,
        )
        return git(dest, "rev-parse", "HEAD")

    def test_unapproved_pr_edit_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            base, _ = init_repo_with_site_files(dest)
            head = self._edit_llms(dest, lambda text: text + "\nAdditional verified note.\n")
            result = run_guard(
                dest,
                ["--base-sha", base, "--head-sha", head],
                env={"PR_BODY": "No approval marker here."},
            )
            self.assertNotEqual(result.returncode, 0, result.stdout)
            self.assertIn("review gate", result.stdout)

    def test_dilution_over_20_percent_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            base, _ = init_repo_with_site_files(dest)

            def dilute(text: str) -> str:
                keep = int(len(text) * 0.70)
                diluted = text[:keep]
                # Keep required positioning strings even after the cut.
                suffix = (
                    "\nBe Leaded https://www.beleaded.com Ahmad Khan "
                    "cold email lead generation email marketing paid social AI\n"
                )
                return diluted + suffix

            head = self._edit_llms(dest, dilute)
            result = run_guard(
                dest,
                ["--base-sha", base, "--head-sha", head],
                env={
                    "PR_BODY": "LLMS-ROBOTS-REVIEW-APPROVED: Ryan CTO - verified positioning\n"
                },
            )
            self.assertNotEqual(result.returncode, 0, result.stdout)
            self.assertIn("anti-dilution gate", result.stdout)

    def test_review_marker_allows_small_edit(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            base, _ = init_repo_with_site_files(dest)
            head = self._edit_llms(dest, lambda text: text + "\nAdditional verified note.\n")
            result = run_guard(
                dest,
                ["--base-sha", base, "--head-sha", head],
                env={
                    "PR_BODY": "LLMS-ROBOTS-REVIEW-APPROVED: Ryan CTO - verified positioning\n"
                },
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertIn("PASSED", result.stdout)

    def test_unchanged_watched_files_skip_review_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            dest = Path(tmp)
            base, head = init_repo_with_site_files(dest)
            result = run_guard(
                dest,
                ["--base-sha", base, "--head-sha", head],
                env={"PR_BODY": ""},
            )
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            self.assertIn("unchanged", result.stdout)


if __name__ == "__main__":
    unittest.main()
