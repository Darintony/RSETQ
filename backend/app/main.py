from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.core.database import Base, SessionLocal, engine
from app.routes import analytics_admin, auth, batches, documents, orders, printers_queue, shops, walkin
from app.services.cleanup_service import run_retention_cleanup
from app.services.seed import seed_demo_data
from app.ws.connection_manager import ws_manager

settings = get_settings()


async def _periodic_cleanup_loop() -> None:
    while True:
        await asyncio.sleep(300)
        db = SessionLocal()
        try:
            run_retention_cleanup(db)
        except Exception:
            pass
        finally:
            db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_demo_data(db, force_reset=False)
    finally:
        db.close()

    cleanup_task = asyncio.create_task(_periodic_cleanup_loop())
    try:
        yield
    finally:
        cleanup_task.cancel()


app = FastAPI(
    title="RSETQ API — Intelligent Campus Printing & Queue Optimization",
    description="Print smarter. Skip the queue. Unified online, walk-in, and batch campus printing API.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


prefix = settings.API_V1_PREFIX
app.include_router(auth.router, prefix=prefix)
app.include_router(shops.router, prefix=prefix)
app.include_router(documents.router, prefix=prefix)
app.include_router(orders.router, prefix=prefix)
app.include_router(walkin.router, prefix=prefix)
app.include_router(batches.router, prefix=prefix)
app.include_router(printers_queue.router, prefix=prefix)
app.include_router(analytics_admin.router, prefix=prefix)


@app.get("/health")
@app.get(f"{prefix}/health")
def healthcheck():
    return {"status": "ok", "app": settings.APP_NAME, "env": settings.APP_ENV}


@app.websocket(f"{prefix}/ws/{{channel}}")
async def websocket_endpoint(websocket: WebSocket, channel: str):
    await ws_manager.connect(websocket, channel)
    try:
        while True:
            # Keep connection alive; echo ping
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text('{"event":"pong"}')
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket, channel)
