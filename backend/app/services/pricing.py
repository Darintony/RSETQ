from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any, Dict

from app.models.entities import PricingRule


@dataclass
class PrintCostResult:
    selected_pages: int
    copies: int
    printed_sides: int
    physical_sheets: int
    printing_charge: float
    finishing_charge: float
    bulk_discount: float
    final_amount: float
    breakdown: Dict[str, Any]


def calculate_print_cost(
    pricing: PricingRule,
    selected_pages: int,
    config: Dict[str, Any],
    approved_batch_discount_pct: float = 0.0,
) -> PrintCostResult:
    """Backend authoritative cost calculation distinguishing doc pages, printed sides, and physical sheets."""
    copies = max(1, int(config.get("copies", 1)))
    color_mode = config.get("color_mode", "bw")  # 'bw' | 'color'
    sides = config.get("sides", "single")  # 'single' | 'double'
    paper_size = config.get("paper_size", "A4")  # 'A4' | 'A3' | 'Letter'
    pages_per_sheet = max(1, int(config.get("pages_per_sheet", 1)))  # 1, 2, 4
    stapling = bool(config.get("stapling", False))
    binding = bool(config.get("binding", False))
    lamination = bool(config.get("lamination", False))

    # Logical sides printed after N-up layout
    sides_per_copy = math.ceil(selected_pages / pages_per_sheet)
    printed_sides = sides_per_copy * copies

    if sides == "double":
        sheets_per_copy = math.ceil(sides_per_copy / 2)
    else:
        sheets_per_copy = sides_per_copy
    physical_sheets = sheets_per_copy * copies

    # Rate selection
    size_mult = pricing.a3_multiplier if paper_size == "A3" else 1.0
    if color_mode == "color":
        if sides == "double":
            # Duplex rate applies per physical sheet (2 sides), single-side remainder uses single rate
            full_duplex_sheets = (sides_per_copy // 2) * copies
            remainder_single = (sides_per_copy % 2) * copies
            printing_charge = (
                full_duplex_sheets * pricing.color_duplex_a4 + remainder_single * pricing.color_single_a4
            ) * size_mult
        else:
            printing_charge = printed_sides * pricing.color_single_a4 * size_mult
    else:
        if sides == "double":
            full_duplex_sheets = (sides_per_copy // 2) * copies
            remainder_single = (sides_per_copy % 2) * copies
            printing_charge = (
                full_duplex_sheets * pricing.bw_duplex_a4 + remainder_single * pricing.bw_single_a4
            ) * size_mult
        else:
            printing_charge = printed_sides * pricing.bw_single_a4 * size_mult

    printing_charge = round(printing_charge, 2)

    # Finishing services (per copy where appropriate)
    stapling_charge = round(pricing.stapling_price * copies, 2) if stapling else 0.0
    binding_charge = round(pricing.binding_price * copies, 2) if binding else 0.0
    lamination_charge = round(pricing.lamination_price * copies, 2) if lamination else 0.0
    finishing_charge = round(stapling_charge + binding_charge + lamination_charge, 2)

    # Bulk discount: either shop-approved batch discount OR automatic shop bulk tier if eligible
    discount_pct = 0.0
    discount_label = None
    if approved_batch_discount_pct > 0:
        discount_pct = approved_batch_discount_pct
        discount_label = f"Shop-approved batch discount ({discount_pct:.0f}%)"
    elif printed_sides >= pricing.bulk_min_pages and pricing.bulk_discount_pct > 0:
        discount_pct = pricing.bulk_discount_pct
        discount_label = f"Bulk volume discount ({discount_pct:.0f}% on {pricing.bulk_min_pages}+ sides)"

    bulk_discount = round(printing_charge * (discount_pct / 100.0), 2)
    final_amount = round(max(1.0, printing_charge + finishing_charge - bulk_discount), 2)

    breakdown = {
        "document_pages_selected": selected_pages,
        "copies": copies,
        "pages_per_sheet": pages_per_sheet,
        "printed_sides": printed_sides,
        "physical_sheets": physical_sheets,
        "printing_charge": printing_charge,
        "stapling_charge": stapling_charge,
        "binding_charge": binding_charge,
        "lamination_charge": lamination_charge,
        "finishing_charge": finishing_charge,
        "discount_pct": discount_pct,
        "discount_label": discount_label,
        "bulk_discount": bulk_discount,
        "final_amount": final_amount,
        "currency": "INR",
    }

    return PrintCostResult(
        selected_pages=selected_pages,
        copies=copies,
        printed_sides=printed_sides,
        physical_sheets=physical_sheets,
        printing_charge=printing_charge,
        finishing_charge=finishing_charge,
        bulk_discount=bulk_discount,
        final_amount=final_amount,
        breakdown=breakdown,
    )
