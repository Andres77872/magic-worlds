"""Run through the API repository's scripts.moderation_e2e with --web-root.

The isolated session replaces login. Only synthetic identities exist in this
database. The browser uses the real SPA, HTTP group and policy endpoints,
image upload, private history and both external review providers.
"""

import asyncio
import json
import os
import re
import secrets
import socket
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path
from uuid import uuid4

import httpx
import pytest
import uvicorn
from fastapi.middleware.cors import CORSMiddleware
from playwright.async_api import async_playwright, expect

from src.database.mysql.connection import transaction_cursor
from src.routes import (
    admin_access,
    admin_moderation,
    adventure_template_router,
    feature_flags,
    item_router,
    lorebooks_router,
    media_assets,
    notifications,
    stories_router,
    tasks_router,
    world_router,
)
from src.routes.moderation import operation_stopped
from src.routes.user import adventure_session_router, route_attestations, route_auth
from src.services.auth_adapter import UserSession, get_authenticated_user
from src.services.moderation.catalog import ReviewStopped
from src.services.speech.attestation import AttestationConfig, VoiceAttestation
from tests.integration import conftest as database_fixtures
from tests.integration import test_character_visuals as visuals
from tests.integration.test_character_visuals import PNG_BYTES, SCOPE
from tests.integration.test_moderation_providers_live import live_policy

WEB_ROOT = Path(__file__).resolve().parents[2]
FRONT = "http://127.0.0.1:19183"
PORT = 19184
API = f"http://127.0.0.1:{PORT}"
pytestmark = pytest.mark.live_moderation_provider
account_db = database_fixtures.account_db
studio = visuals.studio


def identity(name, kind):
    return UserSession(
        user_hash=name,
        username=name,
        user_type=kind,
        project_hash=SCOPE.project_hash,
        groups=[SCOPE.user_group_hash],
    )


class Accounts:
    def __init__(self):
        self.admin = secrets.token_hex(24)
        self.member = secrets.token_hex(24)
        self.sessions = {self.admin: identity("admin", "root"), self.member: identity("reader", "consumer")}

    async def validate_token(self, token):
        return self.sessions.get(token)


@asynccontextmanager
async def running(studio, accounts):
    app = studio.app
    app.dependency_overrides.pop(get_authenticated_user)
    app.state.auth_adapter = accounts
    app.state.voice_attestation = VoiceAttestation(config=AttestationConfig())
    for router in (
        world_router,
        item_router,
        adventure_template_router,
        lorebooks_router,
        stories_router,
        tasks_router,
        adventure_session_router,
    ):
        app.include_router(router)
    for module in (
        admin_access,
        admin_moderation,
        feature_flags,
        notifications,
        media_assets,
        route_auth,
        route_attestations,
    ):
        app.include_router(module.router)
    app.add_exception_handler(ReviewStopped, operation_stopped)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[FRONT],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["ETag", "Retry-After"],
    )

    @app.get("/llm/context")
    async def llm_context():
        return json.loads((WEB_ROOT / "src/test/fixtures/aiContext.root.json").read_text())

    @app.get("/health/dependencies")
    @app.get("/health")
    @app.get("/ready")
    async def health():
        return {"status": "ok"}

    async with transaction_cursor() as (_, cur):
        await cur.execute("UPDATE access_group SET moderation_default=0 WHERE group_code='default'")
        await cur.executemany(
            "INSERT INTO user_attestation(user_id,project_hash,user_group_hash,kind,version,method) "
            "VALUES(2,%s,%s,%s,%s,'signup_password')",
            [
                (SCOPE.project_hash, SCOPE.user_group_hash, k, v)
                for k, v in [("age_18_plus", "age-v1"), ("terms_of_service", "tos-v1")]
            ],
        )
    with socket.socket() as listener:
        listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        listener.bind(("127.0.0.1", PORT))
        server = uvicorn.Server(uvicorn.Config(app, lifespan="off", log_level="error", access_log=False))
        task = asyncio.create_task(server.serve(sockets=[listener]))
        try:
            async with asyncio.timeout(10):
                while not server.started:
                    assert not task.done()
                    await asyncio.sleep(0.02)
            yield
        finally:
            server.should_exit = True
            await asyncio.wait_for(task, 12)


def browser_env():
    # Do not pass platform secrets to the bundler or browser.
    return {
        k: os.environ[k]
        for k in ("PATH", "HOME", "LANG", "LC_ALL", "TMPDIR", "XDG_RUNTIME_DIR")
        if k in os.environ
    }


@asynccontextmanager
async def web_server():
    # The pnpm wrapper execs the Vite process. Never attach a test session
    # to an existing development server using a different API.
    vite = await asyncio.create_subprocess_exec(
        WEB_ROOT / "node_modules/.bin/vite",
        "--host",
        "127.0.0.1",
        "--port",
        "19183",
        "--strictPort",
        cwd=WEB_ROOT,
        env={**browser_env(), "VITE_API_BASE_URL": API},
        stdout=asyncio.subprocess.DEVNULL,
    )
    try:
        async with httpx.AsyncClient(trust_env=False) as client, asyncio.timeout(30):
            while True:
                if vite.returncode is not None:
                    raise RuntimeError("The isolated Vite process exited during startup")
                try:
                    response = await client.get(FRONT + "/")
                except httpx.ConnectError:
                    await asyncio.sleep(0.1)
                    continue
                response.raise_for_status()
                break
        yield
    finally:
        if vite.returncode is None:
            vite.terminate()
        await asyncio.wait_for(vite.wait(), 10)


async def open_app(playwright, accounts):
    browser = await playwright.chromium.launch(
        headless=True, env=browser_env(), executable_path=os.getenv("PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH")
    )
    context = await browser.new_context(viewport={"width": 1440, "height": 1000})
    session = {
        "loginId": "isolated-console",
        "userHash": "admin",
        "token": accounts.admin,
        "user": {"user_hash": "admin", "username": "admin", "user_type": "root", "groups": []},
    }
    await context.add_init_script(
        'localStorage.setItem("magic_worlds:token",'
        + json.dumps(json.dumps(session))
        + ');localStorage.setItem("i18nextLng","en");'
    )
    await context.add_init_script('localStorage.setItem("magic_worlds:app-warning-accepted:v1","accepted");')

    async def local_only(route):
        url = route.request.url
        if url.startswith((FRONT + "/", API + "/", "data:", "blob:")):
            return await route.continue_()
        await route.abort()

    await context.route("**/*", local_only)
    page = await context.new_page()
    failures = []
    page.on("pageerror", lambda error: failures.append(type(error).__name__))
    page.on("response", lambda r: failures.append(r.status) if r.status >= 500 else None)
    page.set_default_timeout(8000)
    print("browser", browser.version, flush=True)
    return browser, page, failures


async def boot(page):
    await page.goto(FRONT + "/#/admin/moderation", wait_until="domcontentloaded")
    await expect(page.get_by_role("switch")).to_have_count(9, timeout=14000)
    await expect(page.get_by_text("0 of 9 active", exact=True)).to_be_visible()


async def pilot(http):
    data = (await http.get("/admin/access/groups")).json()
    general = next(group for group in data["items"] if group["group_code"] == "default")
    response = await http.post(
        "/admin/access/groups",
        json={
            "group_code": "pilot",
            "display_name": "E2E pilot",
            "is_active": True,
            "mutation_id": str(uuid4()),
            "catalog_revision": data["catalog_revision"],
            "feature_flags": general["feature_flags"],
        },
    )
    assert response.status_code == 201, response.text
    data = (await http.get("/admin/moderation", params={"group_code": "pilot"})).json()
    assert all(r["enabled"] for r in data["services"])
    for row in data["services"]:
        if row["service"] == "image_upload":
            continue
        body = {
            "enabled": False,
            "engines": row["engines"],
            "thresholds": row["thresholds"],
            "catalog_revision": data["catalog_revision"],
            "group_code": "pilot",
        }
        result = await http.put(
            "/admin/moderation/services/" + row["service"], json=body, headers={"If-Match": '"0"'}
        )
        assert result.status_code == 200, result.text


async def choose(page):
    await page.get_by_role("combobox", name="User group").click()
    await page.get_by_role("option", name=re.compile("E2E pilot")).click()
    await expect(page.get_by_text("1 of 9 active", exact=True)).to_be_visible()
    await page.get_by_role("button", name="Image upload · Image · OpenAI", exact=True).click()
    await page.get_by_role("option", name=re.compile("Clef Omni")).click()
    await page.get_by_role("button", name="Configure Image upload").click()
    dialog = page.get_by_role("dialog")
    fields = dialog.get_by_role("textbox")
    await expect(fields).to_have_count(8)
    for field in await fields.all():
        await field.fill("1")
    # A synthetic cutoff forces one refusal on a harmless PNG in this schema.
    await dialog.get_by_role("textbox", name="Private data").fill("0")
    async with page.expect_response(
        lambda r: r.request.method == "PUT" and "/admin/moderation/services/image_upload" in r.url
    ) as result:
        await dialog.get_by_role("button", name="Save", exact=True).click()
    assert (await result.value).status == 200
    await expect(page.get_by_text("Changes saved", exact=True)).to_be_visible()


async def test_moderation_browser(studio, monkeypatch):
    accounts = Accounts()
    async with (
        live_policy(monkeypatch, SCOPE, "image_upload"),
        running(studio, accounts),
        httpx.AsyncClient(
            base_url=API, headers={"Authorization": "Bearer " + accounts.admin}, trust_env=False, timeout=15
        ) as http,
    ):
        await pilot(http)
        async with web_server(), async_playwright() as playwright:
            browser, page, failures = await open_app(playwright, accounts)
            try:
                await boot(page)
                await choose(page)
                await verify_delivery(http, page, studio, accounts)
                assert not failures, failures
            finally:
                await browser.close()


async def verify_delivery(admin, page, studio, accounts):
    async def assign(code):
        result = await admin.post("/admin/access/assign", json={"user_id": 1, "group_code": code})
        assert result.status_code == 200 and result.json()["changed"], result.text

    async with httpx.AsyncClient(
        base_url=API,
        headers={"Authorization": "Bearer " + accounts.member, "X-Workspace-Id": studio.workspace},
        trust_env=False,
        timeout=30,
    ) as member:

        async def upload():
            return await member.post("/images/upload", files={"file": ("blue.png", PNG_BYTES, "image/png")})

        assert (await member.get("/admin/moderation")).status_code == 403
        assert (await upload()).status_code == 200
        await assign("pilot")
        failed = await upload()
        assert failed.status_code == 422 and failed.json()["detail"]["code"] == "OPERATION_NOT_COMPLETED", (
            failed.status_code
        )
        assert "clef" not in failed.text and "private_data" not in failed.text
        async with transaction_cursor() as (_, cur):
            await cur.execute("SELECT COUNT(*) AS n FROM job_file")
            assert (await cur.fetchone())["n"] == 1
        event_path = "/admin/moderation/events/search"
        async with page.expect_response(lambda r: r.request.method == "POST" and event_path in r.url) as result:
            await page.get_by_role("tab", name="Detections", exact=True).click()
        response = await result.value
        assert response.status == 200 and response.headers["cache-control"] == "private, no-store"
        data = await response.json()
        (item,) = data["items"]
        assert item["group_code"] == "pilot" and item["engine"] == "clef" and item["modality"] == "image"
        assert item["stage"] == "input" and "private_data" in item["categories"]
        assert item["model"] == "cloudflare/clef-omni-20261009"
        assert not any(
            field in item for field in ("user_id", "text", "content", "storage_path", "audio", "image")
        )
        assert data["stats"]["total"] == 1
        await page.get_by_role("button", name=re.compile(item["reference"][:8])).click()
        dialog = page.get_by_role("dialog")
        await expect(dialog.get_by_text(item["reference"], exact=True)).to_be_visible()
        await expect(dialog.get_by_text(item["model"], exact=True)).to_be_visible()
        assert item["reference"] not in page.url and item["event_id"] not in page.url
        await page.set_viewport_size({"width": 360, "height": 800})
        assert await dialog.evaluate("el=>el.scrollWidth<=el.clientWidth+1")
        await page.keyboard.press("Escape")
        await expect(dialog).to_have_count(0)
        await page.set_viewport_size({"width": 1440, "height": 1000})
        await page.get_by_role("button", name="Filters", exact=True).click()
        # Use the database timestamp, never the browser's local time zone.
        at = datetime.fromisoformat(item["recorded_at"])
        start = (at - timedelta(minutes=2)).replace(second=0, microsecond=0)
        end = at + timedelta(minutes=1)
        await dialog.get_by_role("combobox", name="Period").click()
        await page.get_by_role("option", name="Custom", exact=True).click()
        await dialog.get_by_label("From (UTC)").fill(start.strftime("%Y-%m-%dT%H:%M"))
        await dialog.get_by_label("Until (UTC)").fill(end.strftime("%Y-%m-%dT%H:%M"))
        await dialog.get_by_role("button", name="Private data", exact=True).click()
        async with page.expect_response(
            lambda r: r.request.method == "POST" and event_path in r.url
        ) as filtered:
            await dialog.get_by_role("button", name="Apply", exact=True).click()
        selected = await filtered.value
        assert selected.status == 200
        assert selected.request.post_data_json["filters"]["category"] == ["private_data"]
        assert datetime.fromisoformat((await selected.json())["from"]) == start
        await expect(page.get_by_text(item["reference"][:8], exact=True)).to_be_visible()
        previous = await admin.post(
            event_path,
            json={
                "from": (start - timedelta(hours=1)).isoformat(),
                "to": start.isoformat(),
            },
        )
        assert previous.status_code == 200 and previous.json()["stats"]["total"] == 0
        assert (await admin.post(event_path, json={"from": start.isoformat()})).status_code == 422
        await page.get_by_role("tab", name="Engines", exact=True).click()
        await page.get_by_role("button", name="Image upload · Image · Clef Omni", exact=True).click()
        await page.get_by_role("option", name=re.compile("OpenAI")).click()
        async with page.expect_response(lambda r: r.request.method == "PUT") as updated:
            await page.get_by_role("button", name="Save", exact=True).click()
        changed = await updated.value
        assert changed.status == 200 and (await changed.json())["row_version"] == "2"
        assert (await upload()).status_code == 200
        await assign("default")
        assert (await upload()).status_code == 200
        async with transaction_cursor() as (_, cur):
            await cur.execute(
                "SELECT group_code, outcome FROM moderation_operation WHERE service='image_upload' ORDER BY started_at"
            )
            results = [(r["group_code"], r["outcome"]) for r in await cur.fetchall()]
            print("isolated receipts", results)
            assert results == [
                ("default", "skipped"),
                ("pilot", "deny"),
                ("pilot", "allow"),
                ("default", "skipped"),
            ]
        accounts.sessions[accounts.admin] = identity("admin", "consumer")
        await page.get_by_role("button", name="Refresh", exact=True).click()
        await expect(
            page.get_by_text("Sign in as a root administrator to use this section.", exact=True)
        ).to_be_visible()
        assert await page.get_by_role("switch").count() == 0
