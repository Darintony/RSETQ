"""Reproducible Scheduling Evaluation Benchmark for RSETQ.

Compares FCFS, SJF, and Aging-Based SJF across synthetic campus scenarios
without fabricating campus measurements.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.scheduling.simulator import compare_algorithms, generate_campus_workload  # noqa: E402


def main() -> None:
    scenarios = [
        ("lunch_rush", 24, 42, 2),
        ("starvation_test", 18, 42, 1),
        ("batch_vs_walkin", 20, 42, 2),
    ]
    report = {}
    for preset, num_jobs, seed, printers in scenarios:
        jobs = generate_campus_workload(preset=preset, num_jobs=num_jobs, seed=seed)
        comp = compare_algorithms(
            jobs=jobs,
            num_printers=printers,
            ppm_bw=35.0,
            ppm_color=18.0,
            aging_factor=0.5,
            max_wait_threshold_sec=180,
        )
        report[preset] = {
            alg: comp["results"][alg]["metrics"] for alg in ("FCFS", "SJF", "AGING_SJF")
        }

    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
