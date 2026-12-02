"""Outbound fetch of learner-supplied URLs with SSRF protection: http(s) only, default ports, every hop's DNS
answers must be public addresses, manual redirect handling, size and time limits."""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit

import httpx

from app.core.errors import ValidationFailed

MAX_REDIRECTS = 4


class UnsafeURL(ValidationFailed):
    code = "UNSAFE_URL"
    message = "This link can't be fetched. Use a public http or https address."


@dataclass(slots=True)
class FetchedPage:
    url: str
    content_type: str
    body: bytes


def _is_public(ip: str) -> bool:
    addr = ipaddress.ip_address(ip)
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped:
        addr = addr.ipv4_mapped
    return addr.is_global and not (addr.is_multicast or addr.is_reserved)


async def assert_public_url(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise UnsafeURL()
    if parts.username or parts.password:
        raise UnsafeURL()
    if parts.port not in (None, 80, 443):
        raise UnsafeURL()
    host = parts.hostname
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise UnsafeURL("We couldn't find that website.", code="URL_UNRESOLVABLE") from exc
    ips = {i[4][0] for i in infos}
    if not ips or not all(_is_public(ip) for ip in ips):
        raise UnsafeURL()


async def safe_fetch(url: str, max_bytes: int, timeout: float = 15.0) -> FetchedPage:
    current = url
    async with httpx.AsyncClient(follow_redirects=False, timeout=timeout,
                                 headers={"User-Agent": "StudyPilotFetcher/1.0"}) as client:
        for _ in range(MAX_REDIRECTS + 1):
            await assert_public_url(current)
            async with client.stream("GET", current) as resp:
                if resp.is_redirect:
                    loc = resp.headers.get("location")
                    if not loc:
                        raise UnsafeURL()
                    current = urljoin(current, loc)
                    continue
                if resp.status_code >= 400:
                    raise ValidationFailed(f"The link returned an error ({resp.status_code}).",
                                           code="URL_FETCH_FAILED")
                body = bytearray()
                async for part in resp.aiter_bytes():
                    body.extend(part)
                    if len(body) > max_bytes:
                        raise ValidationFailed("The linked page is too large to read.", code="URL_TOO_LARGE")
                return FetchedPage(url=current, content_type=resp.headers.get("content-type", ""),
                                   body=bytes(body))
    raise UnsafeURL("The link redirects too many times.", code="URL_TOO_MANY_REDIRECTS")
