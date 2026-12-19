from __future__ import annotations

import asyncio
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.ws.connection_manager import ConnectionManager  # noqa: E402


class FakeWebSocket:
    def __init__(self) -> None:
        self.message_received = asyncio.Event()
        self.message = ""

    async def accept(self) -> None:
        pass

    async def send_text(self, message: str) -> None:
        self.message = message
        self.message_received.set()


def test_sync_worker_event_reaches_websocket_subscriber() -> None:
    async def run_test() -> None:
        manager = ConnectionManager()
        websocket = FakeWebSocket()
        await manager.connect(websocket, "shop:test")

        await asyncio.to_thread(
            manager.emit,
            "shop:test",
            "order_created",
            {"order_id": "order-1"},
        )
        await asyncio.wait_for(websocket.message_received.wait(), timeout=1)

        assert json.loads(websocket.message) == {
            "event": "order_created",
            "channel": "shop:test",
            "data": {"order_id": "order-1"},
        }
        await manager.disconnect(websocket, "shop:test")

    asyncio.run(run_test())
