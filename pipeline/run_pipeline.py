#!/usr/bin/env python3
"""
End-to-end orchestrator for the Where2Sit verified US movie theater pipeline.

Usage:
  python3 pipeline/run_pipeline.py            # Run all 3 stages
  python3 pipeline/run_pipeline.py --verify   # Re-run Stage 3 verification & SQL export only
"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def run(script: str) -> None:
    print(f"\n==================== {script} ====================", flush=True)
    res = subprocess.run([sys.executable, str(ROOT / script)], check=False)
    if res.returncode != 0:
        sys.exit(res.returncode)


def main() -> None:
    if "--verify" in sys.argv:
        run("verify_and_build.py")
        return
    run("collect_fandango.py")
    run("collect_cinematreasures.py")
    run("verify_and_build.py")


if __name__ == "__main__":
    main()
