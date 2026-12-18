from __future__ import annotations

import math
import random
from dataclasses import asdict, dataclass
from typing import Any, Dict, List, Literal

from app.scheduling.engine import compute_aging_priority

AlgorithmName = Literal["FCFS", "SJF", "AGING_SJF"]


@dataclass
class SimJob:
    job_id: str
    label: str
    source: str  # online | walkin | batch_segment
    arrival_sec: int
    pages: int
    copies: int
    is_color: bool = False
    is_duplex: bool = False


@dataclass
class SimGanttItem:
    job_id: str
    label: str
    source: str
    printer_index: int
    printer_name: str
    arrival_sec: int
    start_sec: int
    end_sec: int
    duration_sec: int
    wait_sec: int
    turnaround_sec: int
    pages_total: int


def generate_campus_workload(
    preset: str = "lunch_rush",
    num_jobs: int = 18,
    seed: int = 42,
) -> List[SimJob]:
    """Generate reproducible synthetic campus printing workloads for algorithm comparison."""
    rng = random.Random(seed)
    jobs: List[SimJob] = []

    if preset == "starvation_test":
        # One huge thesis/project followed by continuous stream of quick 2-5 page jobs
        jobs.append(SimJob("J01", "M.Tech Thesis (180p)", "online", 0, 180, 1, False, True))
        for i in range(2, num_jobs + 1):
            arr = (i - 1) * 18
            pages = rng.choice([2, 3, 4, 5, 6])
            src = "walkin" if i % 3 == 0 else "online"
            jobs.append(SimJob(f"J{i:02d}", f"Quick Form ({pages}p)", src, arr, pages, 1, False, False))
        return jobs

    if preset == "batch_vs_walkin":
        # Segmented 40-student batch vs walk-ins & online orders
        for s in range(1, 5):
            jobs.append(SimJob(f"B{s:02d}", f"CS Batch Seg {s} (80p)", "batch_segment", 10, 80, 1, False, True))
        for i in range(1, num_jobs - 3):
            arr = rng.randint(0, 240)
            pages = rng.choice([2, 4, 8, 12, 25])
            src = "walkin" if i % 2 == 0 else "online"
            jobs.append(SimJob(f"J{i:02d}", f"{src.title()} ({pages}p)", src, arr, pages, 1, i % 5 == 0, False))
        jobs.sort(key=lambda j: (j.arrival_sec, j.job_id))
        return jobs

    # Default: lunch_rush / assignment_deadline
    for i in range(1, num_jobs + 1):
        arr = rng.randint(0, 180)
        roll = rng.random()
        if roll < 0.60:
            pages = rng.randint(2, 8)
        elif roll < 0.85:
            pages = rng.randint(12, 35)
        else:
            pages = rng.randint(60, 140)
        copies = 1 if pages > 20 else rng.choice([1, 1, 2])
        src = "walkin" if rng.random() < 0.35 else "online"
        is_color = rng.random() < 0.2
        jobs.append(
            SimJob(
                job_id=f"J{i:02d}",
                label=f"{'Walk-in' if src == 'walkin' else 'Online'} ({pages * copies}p)",
                source=src,
                arrival_sec=arr,
                pages=pages,
                copies=copies,
                is_color=is_color,
                is_duplex=pages > 10,
            )
        )
    jobs.sort(key=lambda j: (j.arrival_sec, j.job_id))
    return jobs


def _job_duration_sec(job: SimJob, ppm_bw: float, ppm_color: float) -> int:
    total_sides = job.pages * job.copies
    ppm = ppm_color if job.is_color else ppm_bw
    if job.is_duplex:
        ppm *= 0.75
    return max(12, int(math.ceil((total_sides / max(4.0, ppm)) * 60.0 + 12.0)))


def simulate_algorithm(
    jobs: List[SimJob],
    algorithm: AlgorithmName,
    num_printers: int = 2,
    ppm_bw: float = 35.0,
    ppm_color: float = 18.0,
    aging_factor: float = 0.5,
    max_wait_threshold_sec: int = 180,
) -> Dict[str, Any]:
    """Run a discrete-event non-preemptive multi-printer simulation on identical input jobs."""
    if not jobs:
        return {"algorithm": algorithm, "metrics": {}, "timeline": []}

    ordered_input = sorted(jobs, key=lambda j: (j.arrival_sec, j.job_id))
    remaining = list(ordered_input)
    ready: List[SimJob] = []
    printer_free_at = [0 for _ in range(max(1, num_printers))]
    timeline: List[SimGanttItem] = []

    current_time = 0
    while remaining or ready:
        # Advance clock if no ready jobs
        if not ready and remaining:
            next_arrival = remaining[0].arrival_sec
            earliest_printer = min(printer_free_at)
            current_time = max(next_arrival, earliest_printer)
        else:
            earliest_printer = min(printer_free_at)
            current_time = max(current_time, earliest_printer)

        while remaining and remaining[0].arrival_sec <= current_time:
            ready.append(remaining.pop(0))

        # Find all printers free at current_time
        free_printers = [idx for idx, t in enumerate(printer_free_at) if t <= current_time]
        if not free_printers:
            current_time = min(printer_free_at)
            continue

        for p_idx in free_printers:
            if not ready:
                break

            if algorithm == "FCFS":
                ready.sort(key=lambda j: (j.arrival_sec, j.job_id))
            elif algorithm == "SJF":
                ready.sort(key=lambda j: (_job_duration_sec(j, ppm_bw, ppm_color), j.arrival_sec, j.job_id))
            else:
                ready.sort(
                    key=lambda j: (
                        compute_aging_priority(
                            _job_duration_sec(j, ppm_bw, ppm_color),
                            float(current_time - j.arrival_sec),
                            aging_factor,
                            max_wait_threshold_sec,
                        ),
                        j.arrival_sec,
                        j.job_id,
                    )
                )

            job = ready.pop(0)
            dur = _job_duration_sec(job, ppm_bw, ppm_color)
            start_sec = current_time
            end_sec = start_sec + dur
            wait_sec = max(0, start_sec - job.arrival_sec)
            turnaround_sec = end_sec - job.arrival_sec

            printer_free_at[p_idx] = end_sec
            timeline.append(
                SimGanttItem(
                    job_id=job.job_id,
                    label=job.label,
                    source=job.source,
                    printer_index=p_idx,
                    printer_name=f"Printer {p_idx + 1}",
                    arrival_sec=job.arrival_sec,
                    start_sec=start_sec,
                    end_sec=end_sec,
                    duration_sec=dur,
                    wait_sec=wait_sec,
                    turnaround_sec=turnaround_sec,
                    pages_total=job.pages * job.copies,
                )
            )

    waits = sorted(item.wait_sec for item in timeline)
    turnarounds = [item.turnaround_sec for item in timeline]
    total_makespan = max((item.end_sec for item in timeline), default=1)
    first_arrival = min((item.arrival_sec for item in timeline), default=0)
    horizon = max(1, total_makespan - first_arrival)
    total_busy_time = sum(item.duration_sec for item in timeline)
    utilization_pct = round(min(100.0, (total_busy_time / (horizon * max(1, num_printers))) * 100.0), 1)
    p95_idx = min(len(waits) - 1, int(math.ceil(0.95 * len(waits))) - 1)

    online_waits = [item.wait_sec for item in timeline if item.source == "online"]
    walkin_waits = [item.wait_sec for item in timeline if item.source == "walkin"]
    large_waits = [item.wait_sec for item in timeline if item.pages_total >= 50]

    metrics = {
        "job_count": len(timeline),
        "avg_wait_sec": round(sum(waits) / len(waits), 1),
        "max_wait_sec": max(waits),
        "p95_wait_sec": waits[p95_idx],
        "avg_turnaround_sec": round(sum(turnarounds) / len(turnarounds), 1),
        "makespan_sec": total_makespan,
        "throughput_jobs_per_min": round((len(timeline) / horizon) * 60.0, 2),
        "printer_utilization_pct": utilization_pct,
        "starved_jobs_count": sum(1 for w in waits if w > max_wait_threshold_sec),
        "large_order_max_wait_sec": max(large_waits) if large_waits else 0,
        "online_avg_wait_sec": round(sum(online_waits) / len(online_waits), 1) if online_waits else 0.0,
        "walkin_avg_wait_sec": round(sum(walkin_waits) / len(walkin_waits), 1) if walkin_waits else 0.0,
    }

    return {
        "algorithm": algorithm,
        "metrics": metrics,
        "timeline": [asdict(item) for item in timeline],
    }


def compare_algorithms(
    jobs: List[SimJob],
    num_printers: int = 2,
    ppm_bw: float = 35.0,
    ppm_color: float = 18.0,
    aging_factor: float = 0.5,
    max_wait_threshold_sec: int = 180,
) -> Dict[str, Any]:
    results = {}
    for alg in ("FCFS", "SJF", "AGING_SJF"):
        results[alg] = simulate_algorithm(
            jobs=jobs,
            algorithm=alg,  # type: ignore[arg-type]
            num_printers=num_printers,
            ppm_bw=ppm_bw,
            ppm_color=ppm_color,
            aging_factor=aging_factor,
            max_wait_threshold_sec=max_wait_threshold_sec,
        )
    return {
        "parameters": {
            "num_printers": num_printers,
            "ppm_bw": ppm_bw,
            "ppm_color": ppm_color,
            "aging_factor": aging_factor,
            "max_wait_threshold_sec": max_wait_threshold_sec,
            "job_count": len(jobs),
        },
        "jobs": [asdict(j) for j in jobs],
        "results": results,
    }
