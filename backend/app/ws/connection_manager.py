from __future__ import annotations

import asyncio
import json
from collections import defaultdict
from typing import Any, Dict, Set

from fastapi import WebSocket


class ConnectionManager:
    """Manages real-time WebSocket subscriptions keyed by channel (e.g. 'shop:<id>', 'order:<id>', 'user:<id>')."""

    def __init__(self) -> None:
        self._channels: Dict[str, Set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()
        self._loop: asyncio.AbstractEventLoop | None = None

    async def connect(self, websocket: WebSocket, channel: str) -> None:
        await websocket.accept()
        self._loop = asyncio.get_running_loop()
        async with self._lock:
            self._channels[channel].add(websocket)

    async def disconnect(self, websocket: WebSocket, channel: str) -> None:
        async with self._lock:
            if channel in self._channels:
                self._channels[channel].discard(websocket)
                if not self._channels[channel]:
                    del self._channels[channel]

    async def broadcast(self, channel: str, event: str, payload: Dict[str, Any]) -> None:
        message = json.dumps({"event": event, "channel": channel, "data": payload}, default=str)
        async with self._lock:
            targets = list(self._channels.get(channel, set()))
        dead = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        if dead:
            async with self._lock:
                for ws in dead:
                    self._channels.get(channel, set()).discard(ws)

    def emit(self, channel: str, event: str, payload: Dict[str, Any]) -> None:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            loop = self._loop
        if loop is None or loop.is_closed() or not loop.is_running():
            return
        loop.call_soon_threadsafe(
            lambda: loop.create_task(self.broadcast(channel, event, payload))
        )


ws_manager = ConnectionManager()


def emit_realtime_event(channel: str, event: str, payload: Dict[str, Any]) -> None:
    """Dispatch an event from async routes or synchronous worker threads."""
    ws_manager.emit(channel, event, payload)
