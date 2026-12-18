from __future__ import annotations

import json
import math
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.audit import log_audit
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user, require_roles
from app.models.entities import PricingRule, Printer, Review, Shop, ShopStaff, User
from app.scheduling.engine import estimate_shop_live_summary, reschedule_shop_queue
from app.schemas.schemas import PricingUpdateRequest, RecommendationRequest, ShopAvailabilityUpdateRequest
from app.services.pricing import calculate_print_cost
from app.services.qr_service import generate_qr_png_data_url

router = APIRouter(prefix="/shops", tags=["Shops & Recommendations"])
settings = get_settings()


def _haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> int:
    r = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return int(round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))))


def serialize_shop(
    db: Session,
    shop: Shop,
    user_lat: Optional[float] = None,
    user_lng: Optional[float] = None,
) -> Dict[str, Any]:
    live = estimate_shop_live_summary(db, shop.id)
    pricing = shop.pricing_rule
    rating_row = (
        db.query(func.avg(Review.rating), func.count(Review.id))
        .filter(Review.shop_id == shop.id)
        .first()
    )
    avg_rating = round(float(rating_row[0]), 1) if rating_row and rating_row[0] is not None else None
    review_count = int(rating_row[1]) if rating_row else 0

    distance_m = shop.distance_meters
    if user_lat is not None and user_lng is not None:
        distance_m = _haversine_meters(user_lat, user_lng, shop.latitude, shop.longitude)

    try:
        op_hours = json.loads(shop.operating_hours_json)
    except Exception:
        op_hours = {"open": "08:00", "close": "19:00"}
    try:
        services = json.loads(shop.supported_services_json)
    except Exception:
        services = ["bw", "duplex"]

    return {
        "id": shop.id,
        "name": shop.name,
        "slug": shop.slug,
        "location": shop.location,
        "campus_zone": shop.campus_zone,
        "latitude": shop.latitude,
        "longitude": shop.longitude,
        "distance_meters": distance_m,
        "description": shop.description,
        "is_approved": shop.is_approved,
        "is_active": shop.is_active,
        "is_paused": shop.is_paused,
        "pause_reason": shop.pause_reason,
        "is_available_now": shop.is_approved and shop.is_active and not shop.is_paused and live["active_printers"] > 0,
        "is_demo": shop.is_demo,
        "max_queue_capacity": shop.max_queue_capacity,
        "expected_delay_minutes": shop.expected_delay_minutes,
        "operating_hours": op_hours,
        "supported_services": services,
        "pricing": {
            "bw_single_a4": pricing.bw_single_a4 if pricing else 1.5,
            "bw_duplex_a4": pricing.bw_duplex_a4 if pricing else 2.2,
            "color_single_a4": pricing.color_single_a4 if pricing else 6.0,
            "color_duplex_a4": pricing.color_duplex_a4 if pricing else 10.0,
            "a3_multiplier": pricing.a3_multiplier if pricing else 2.0,
            "stapling_price": pricing.stapling_price if pricing else 5.0,
            "binding_price": pricing.binding_price if pricing else 25.0,
            "lamination_price": pricing.lamination_price if pricing else 20.0,
            "bulk_discount_pct": pricing.bulk_discount_pct if pricing else 15.0,
            "bulk_min_pages": pricing.bulk_min_pages if pricing else 100,
        },
        "live_workload": live,
        "avg_rating": avg_rating,
        "review_count": review_count,
    }


def verify_shop_access(db: Session, user: User, shop_id: str) -> Shop:
    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    if not shop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Printing shop not found.")
    if user.role == "admin":
        return shop
    if shop.owner_id == user.id:
        return shop
    membership = db.query(ShopStaff).filter(ShopStaff.shop_id == shop_id, ShopStaff.user_id == user.id).first()
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this printing shop.")
    return shop


@router.get("")
def list_shops(
    available_only: bool = False,
    service: Optional[str] = None,
    sort_by: str = "distance",
    user_lat: Optional[float] = None,
    user_lng: Optional[float] = None,
    db: Session = Depends(get_db),
):
    shops = db.query(Shop).filter(Shop.is_approved == True, Shop.is_active == True).all()  # noqa: E712
    items = [serialize_shop(db, s, user_lat, user_lng) for s in shops]

    if available_only:
        items = [s for s in items if s["is_available_now"]]
    if service:
        items = [s for s in items if service in s["supported_services"]]

    if sort_by == "price":
        items.sort(key=lambda x: x["pricing"]["bw_single_a4"])
    elif sort_by == "fastest":
        items.sort(
            key=lambda x: x["live_workload"]["estimated_wait_minutes"]
            if x["live_workload"]["estimated_wait_minutes"] is not None
            else 999999
        )
    else:
        items.sort(key=lambda x: x["distance_meters"])

    return {"shops": items}


@router.get("/my-shops")
def get_my_managed_shops(
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    if current_user.role == "admin":
        shops = db.query(Shop).all()
    else:
        staff_shop_ids = [
            row.shop_id for row in db.query(ShopStaff).filter(ShopStaff.user_id == current_user.id).all()
        ]
        shops = (
            db.query(Shop)
            .filter((Shop.owner_id == current_user.id) | (Shop.id.in_(staff_shop_ids)))
            .all()
        )
    return {"shops": [serialize_shop(db, s) for s in shops]}


@router.post("/recommend")
def recommend_shops(payload: RecommendationRequest, db: Session = Depends(get_db)):
    """Smart Shop Recommendation Engine using normalized weighted scoring."""
    shops = db.query(Shop).filter(Shop.is_approved == True, Shop.is_active == True).all()  # noqa: E712
    cfg_dict = payload.config.model_dump()

    eligible: List[Dict[str, Any]] = []
    excluded: List[Dict[str, Any]] = []

    for shop in shops:
        data = serialize_shop(db, shop, payload.user_lat, payload.user_lng)
        reasons_excluded = []
        if shop.is_paused:
            reasons_excluded.append(shop.pause_reason or "Shop temporarily paused")
        if data["live_workload"]["active_printers"] == 0:
            reasons_excluded.append("No active printers online")
        if data["live_workload"]["queue_length"] >= shop.max_queue_capacity:
            reasons_excluded.append("Queue capacity reached")

        services = set(data["supported_services"])
        if cfg_dict["color_mode"] == "color" and "color" not in services:
            reasons_excluded.append("Color printing unsupported")
        if cfg_dict["sides"] == "double" and "duplex" not in services:
            reasons_excluded.append("Duplex printing unsupported")
        if cfg_dict["paper_size"] == "A3" and "a3" not in services:
            reasons_excluded.append("A3 paper unsupported")
        if cfg_dict["binding"] and "binding" not in services:
            reasons_excluded.append("Binding unsupported")
        if cfg_dict["lamination"] and "lamination" not in services:
            reasons_excluded.append("Lamination unsupported")

        # Also check actual printer hardware compatibility
        printers = db.query(Printer).filter(Printer.shop_id == shop.id, Printer.status.in_(["available", "printing"])).all()
        if cfg_dict["color_mode"] == "color" and not any(p.supports_color for p in printers):
            reasons_excluded.append("No online color printer")

        if reasons_excluded:
            excluded.append({"shop_id": shop.id, "shop_name": shop.name, "reasons": reasons_excluded})
            continue

        pricing = shop.pricing_rule or PricingRule(shop_id=shop.id)
        cost_res = calculate_print_cost(pricing, payload.total_pages, cfg_dict)
        wait_min = data["live_workload"]["estimated_wait_minutes"] or 0.0
        dist_m = data["distance_meters"]

        eligible.append(
            {
                "shop": data,
                "estimated_cost": cost_res.final_amount,
                "estimated_wait_minutes": wait_min,
                "distance_meters": dist_m,
            }
        )

    if not eligible:
        return {"recommendations": [], "excluded": excluded, "mode": payload.mode}

    waits = [e["estimated_wait_minutes"] for e in eligible]
    costs = [e["estimated_cost"] for e in eligible]
    dists = [e["distance_meters"] for e in eligible]

    def _norm(val: float, vals: List[float]) -> float:
        lo, hi = min(vals), max(vals)
        if hi == lo:
            return 0.0
        return (val - lo) / (hi - lo)

    if payload.mode == "fastest":
        w_wait, w_cost, w_dist = 1.0, 0.0, 0.0
    elif payload.mode == "cheapest":
        w_wait, w_cost, w_dist = 0.0, 1.0, 0.0
    elif payload.mode == "nearest":
        w_wait, w_cost, w_dist = 0.0, 0.0, 1.0
    else:
        total_w = max(0.01, payload.weight_wait + payload.weight_cost + payload.weight_distance)
        w_wait = payload.weight_wait / total_w
        w_cost = payload.weight_cost / total_w
        w_dist = payload.weight_distance / total_w

    min_wait = min(waits)
    min_cost = min(costs)
    min_dist = min(dists)

    scored_recs = []
    for item in eligible:
        nw = _norm(item["estimated_wait_minutes"], waits)
        nc = _norm(item["estimated_cost"], costs)
        nd = _norm(item["distance_meters"], dists)
        # Lower weighted penalty score = better recommendation (convert to 0..100 fit score)
        penalty = nw * w_wait + nc * w_cost + nd * w_dist
        fit_score = round((1.0 - penalty) * 100.0, 1)

        labels = []
        if item["estimated_wait_minutes"] == min_wait:
            labels.append("Shortest estimated waiting time")
        if item["estimated_cost"] == min_cost:
            labels.append("Lowest estimated cost")
        if item["distance_meters"] == min_dist:
            labels.append("Closest available printing shop")
        if not labels:
            labels.append("Best balanced option across wait, cost, and distance")

        scored_recs.append(
            {
                **item,
                "score": fit_score,
                "reason_labels": labels,
            }
        )

    scored_recs.sort(key=lambda r: (-r["score"], r["estimated_wait_minutes"], r["estimated_cost"]))
    return {
        "mode": payload.mode,
        "weights": {"wait": round(w_wait, 2), "cost": round(w_cost, 2), "distance": round(w_dist, 2)},
        "recommendations": scored_recs,
        "excluded": excluded,
    }


@router.get("/{shop_id}")
def get_shop_detail(shop_id: str, db: Session = Depends(get_db)):
    shop = db.query(Shop).filter(Shop.id == shop_id).first()
    if not shop:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Printing shop not found.")
    printers = db.query(Printer).filter(Printer.shop_id == shop.id).all()
    reviews = db.query(Review).filter(Review.shop_id == shop.id).order_by(Review.created_at.desc()).limit(10).all()

    walkin_url = f"{settings.FRONTEND_URL}/guest/order/{shop.id}"
    walkin_qr = generate_qr_png_data_url(walkin_url)

    return {
        "shop": serialize_shop(db, shop),
        "printers": [
            {
                "id": p.id,
                "name": p.name,
                "model": p.model,
                "printer_type": p.printer_type,
                "ppm_bw": p.ppm_bw,
                "ppm_color": p.ppm_color,
                "duplex_factor": p.duplex_factor,
                "supports_color": p.supports_color,
                "supports_duplex": p.supports_duplex,
                "supported_paper_sizes": json.loads(p.supported_paper_sizes_json),
                "status": p.status,
                "is_simulated": p.is_simulated,
                "total_pages_printed": p.total_pages_printed,
            }
            for p in printers
        ],
        "reviews": [
            {"id": r.id, "rating": r.rating, "comment": r.comment, "created_at": r.created_at}
            for r in reviews
        ],
        "walkin_portal": {
            "url": walkin_url,
            "qr_image_data_url": walkin_qr,
        },
    }


@router.put("/{shop_id}/pricing")
def update_shop_pricing(
    shop_id: str,
    payload: PricingUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    rule = db.query(PricingRule).filter(PricingRule.shop_id == shop_id).first()
    if not rule:
        rule = PricingRule(shop_id=shop_id)
        db.add(rule)
    for field, value in payload.model_dump().items():
        setattr(rule, field, value)
    log_audit(db, "shop_pricing_updated", "shop", shop_id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    return {"message": "Pricing updated. Existing confirmed orders remain locked at their original prices."}


@router.put("/{shop_id}/availability")
def update_shop_availability(
    shop_id: str,
    payload: ShopAvailabilityUpdateRequest,
    request: Request,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    shop = verify_shop_access(db, current_user, shop_id)
    shop.is_paused = payload.is_paused
    shop.pause_reason = payload.pause_reason
    shop.expected_delay_minutes = payload.expected_delay_minutes
    shop.max_queue_capacity = payload.max_queue_capacity
    if payload.operating_hours is not None:
        shop.operating_hours_json = json.dumps(payload.operating_hours)
    if payload.supported_services is not None:
        shop.supported_services_json = json.dumps(payload.supported_services)

    reschedule_shop_queue(db, shop_id, event_type="shop_availability_changed")
    log_audit(db, "shop_availability_updated", "shop", shop_id, actor_id=current_user.id, actor_role=current_user.role, request=request)
    db.commit()
    return {"shop": serialize_shop(db, shop)}


@router.get("/{shop_id}/staff")
def list_shop_staff(
    shop_id: str,
    current_user: User = Depends(require_roles("shop_owner", "shop_staff", "admin")),
    db: Session = Depends(get_db),
):
    verify_shop_access(db, current_user, shop_id)
    rows = db.query(ShopStaff, User).join(User, ShopStaff.user_id == User.id).filter(ShopStaff.shop_id == shop_id).all()
    return {
        "staff": [
            {
                "id": ss.id,
                "user_id": u.id,
                "full_name": u.full_name,
                "email": u.email,
                "staff_role": ss.staff_role,
                "created_at": ss.created_at,
            }
            for ss, u in rows
        ]
    }
