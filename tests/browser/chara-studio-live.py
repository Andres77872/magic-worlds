"""Use Chromium with a real local QA session. No network substitutions.

Default: reopen the actual paid sheet and its receipt without spending.
A fresh upload and one provider call require --generate-for-credits N.
See docs/chara_studio/14_auditoria_ux.md for the QA fixture and safeguards.
"""

import argparse
import asyncio
import base64
import hashlib
import json
import os
import re
import tempfile
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image
from playwright.async_api import async_playwright, expect

PORTRAIT = Path(__file__).resolve().parents[2] / "src/test/fixtures/charaStudio/cover.webp"
PROFILE = "GPT Image 2.6 Sunburst"
VARIANT = "openai/gpt-image-2.6/sunburst/edit/16:9"


def button(parent, name):
    return parent.get_by_role("button", name=name, exact=isinstance(name, str))


def path(response):
    return urlsplit(response.url).path


async def pixels(image):
    await expect(image).to_have_attribute("src", re.compile("^blob:"))
    raw = await image.evaluate("""async image => {
        await image.decode()
        const blob = await (await fetch(image.src)).blob()
        return await new Promise((resolve, reject) => {
            const reader = new FileReader()
            reader.onload = () => resolve(reader.result.split(",")[1])
            reader.onerror = reject
            reader.readAsDataURL(blob)
        })
    }""")
    return base64.b64decode(raw)


def inspect_sheet(raw):
    # Check the actual provider bytes, not the CSS canvas or a screenshot.
    # Identity and individual emotions still require a visual review.
    with Image.open(BytesIO(raw)) as image:
        assert image.mode in ("RGB", "RGBA")
        w, h = image.size
        assert w > h
        for x, y in ((0, 0), (w - 1, 0), (w - 1, h - 1), (0, h - 1)):
            assert min(image.getpixel((x, y))[:3]) >= 240, "Expected a white background"
        for i in range(8):
            left, top = i % 4 * w // 4, i // 4 * h // 2
            width, height = w // 4, h // 2
            count = sx = sy = 0
            for y in range(height):
                for x in range(width):
                    if min(image.getpixel((left + x, top + y))[:3]) < 224:
                        count += 1
                        sx += x
                        sy += y
            assert .10 < count / (width * height) < .9, f"Missing subject or margin in {i + 1}"
            assert all(.35 < center < .65 for center in (sx / count / width, sy / count / height)), i + 1
        return {"width": w, "height": h, "format": image.format, "sha256": hashlib.sha256(raw).hexdigest()}


async def visit_gallery(page, studio, args, responses):
    await button(studio, "Open Cover").click()
    await button(studio, "Gallery").click()
    gallery = page.get_by_role("dialog", name="Choose an image")
    if args.generate_for_credits:
        async with page.expect_response(lambda r: path(r) == "/images/upload" and r.request.method == "POST") as sent:
            await gallery.locator('input[type="file"]').set_input_files(PORTRAIT)
        upload = await sent.value
        assert upload.ok
        identity = (await upload.json())["asset_id"]
        target = button(gallery, "Image 1")
        await expect(target).to_have_attribute("aria-pressed", "true")
    else:
        # QA has an original portrait and at least one landscape study. Use the
        # gallery response to select the exact asset, even if its order changes.
        await expect(button(gallery, "Image 2")).to_be_visible()
        card = next(r for r in reversed(responses) if re.fullmatch("/characters/[^/]+", path(r)) and r.ok)
        identity = (await card.json())["visual"]["primary_asset_id"]
        assert identity, "Set the QA portrait as the chat reference for the saved fixture"
        media = next(r for r in reversed(responses) if path(r).endswith("/media") and r.request.method == "GET" and r.ok)
        records = (await media.json())["items"]
        index = next(i for i, item in enumerate(records, 1) if item["asset_id"] == identity)
        target = button(gallery, f"Image {index}")
        other = button(gallery, "Image 2" if index == 1 else "Image 1")
        await other.click()
        await expect(other).to_have_attribute("aria-pressed", "true")
    original = await pixels(target.locator("img"))
    await target.dblclick()
    await expect(gallery).not_to_be_visible()
    changes = studio.get_by_role("textbox", name="What would you like to change?", exact=True)
    await changes.fill("Keep the golden crescent.")
    await button(studio, "Expressions").click()
    if await studio.get_by_text("Sheet options", exact=True).count():
        await studio.get_by_text("Sheet options", exact=True).click()
    if await button(studio, "New sheet").count():
        await button(studio, "New sheet").click()
    face = studio.get_by_role("img", name="Face reference")
    assert await pixels(face) == original
    await button(studio, "Change portrait").click()
    selected = gallery.get_by_role("button", pressed=True)
    assert await pixels(selected.locator("img")) == original
    await selected.press("Enter")
    await expect(gallery).not_to_be_visible()
    await button(studio, "Poses").click()
    await button(studio, "Cover").click()
    await expect(changes).to_have_value("Keep the golden crescent.")
    await button(studio, "Expressions").click()
    assert await pixels(face) == original
    await page.screenshot(path=args.out / "identity.png", animations="disabled")
    return identity


async def quote_sheet(page, studio, responses):
    # Check the live quote even when only replaying the saved result.
    model = button(studio.locator("header"), re.compile("^Image model:"))
    if PROFILE not in (await model.get_attribute("aria-label") or ""):
        await model.click()
        await page.get_by_text(PROFILE, exact=True).click()
        await expect(model).to_have_attribute("aria-label", re.compile(PROFILE))
    generate = button(studio, "Create image")
    await expect(generate).to_be_enabled()
    # The narrative editor also quotes its 3:4 portrait when the image model
    # changes. Match the actual studio request, independent of completion order.
    catalog = next(r for r in reversed(responses) if path(r) == "/images/profiles" and r.status == 200)
    selected = next(item for item in (await catalog.json())["items"]
                    if item["name"] == PROFILE and item["credential_mode"] == "platform")
    revision = (selected.get("offer") or {}).get("offering_revision")
    def matches(response):
        if path(response) != "/user/credits/quote" or not response.ok or response.request.method != "POST":
            return False
        request = response.request.post_data_json
        return (request.get("activity") == "card_image_generation"
                and request.get("profile_id") == selected["profile_id"]
                and request.get("expected_row_version") == selected["row_version"]
                and request.get("studio_mode") == "create" and request.get("aspect_ratio") == "16:9"
                and request.get("reference_count") == 1)
    def latest_quote():
        return next(r for r in reversed(responses) if matches(r))

    quote = latest_quote()
    if quote.request.post_data_json.get("expected_offering_revision") != revision:
        raise RuntimeError("The displayed offer revision was not used for the quote")
    cost = await quote.json()
    if (not cost["eligible"] or cost["payer"] != "platform" or cost["variant"] != VARIANT
            or cost["basis"]["reference_count"] != 1 or cost["basis"]["studio_mode"] != "create"
            or not cost["basis"]["writer_included"]):
        raise RuntimeError("Review the live quote, profile, payer and reference count")
    await expect(generate).to_have_text("Create image")
    # The button no longer quotes an amount. Refuse any new matching quote
    # during review, even if the new one would also fit the approved amount.
    def verify_quote():
        if latest_quote() is not quote:
            raise RuntimeError("The studio quote changed during review")

    return cost["max_credits"], revision, verify_quote


async def create_once(page, studio, args, identity, quote, revision, verify_quote):
    # Only the regular application button sends the request. Never retry a
    # timeout automatically. A lost response must be investigated in history.
    if quote != args.generate_for_credits:
        raise RuntimeError("The quoted amount differs from the authorized amount")
    generate = button(studio, "Create image")
    if revision:
        await generate.click()
        review = page.get_by_role("dialog", name="Review image", exact=True)
        await expect(review.get_by_text(VARIANT.removesuffix("/16:9"), exact=True)).to_be_visible()
        await expect(review.get_by_role("img", name="Input image 1")).to_be_visible()
        generate = button(review, "Generate")
        await expect(generate).to_be_enabled()
    verify_quote()
    args.session.with_suffix(".chara-submitted").touch(exist_ok=False)
    async with page.expect_response(lambda r: path(r) == "/images/card-portrait" and r.request.method == "POST",
                                    timeout=210_000) as pending:
        await generate.click()
    response = await pending.value
    assert response.ok
    data = response.request.post_data_json
    assert "credentials" not in data and response.request.headers["x-credit-max"] == str(args.generate_for_credits)
    assert response.request.headers.get("x-offering-revision") == revision
    spec = data["studio"]
    assert (spec["kind"], spec["mode"], spec["columns"], spec["rows"]) == ("expressions", "create", 4, 2)
    assert spec["references"] == [{"asset_id": identity, "usage": "identity"}]
    await expect(button(studio, "Review positions")).to_be_enabled(timeout=210_000)
    await button(studio, "Body").click()
    await button(studio, "Expressions").click()
    await expect(button(studio, "Review positions")).to_be_enabled()
    return (await response.json())["job_id"]


def compare_gesture(original, changed, cell):
    """Compare the decoded provider files at the approved bounds, including alpha."""
    with Image.open(BytesIO(original)) as before, Image.open(BytesIO(changed)) as after:
        assert after.format == "PNG" and before.size == after.size
        width, height = before.size
        x, y = cell["x"], cell["y"]
        left, top = round(x * width), round(y * height)
        right, bottom = round((x + cell["width"]) * width), round((y + cell["height"]) * height)
        assert 0 <= left < right <= width and 0 <= top < bottom <= height
        inside = outside = 0
        a, b = before.convert("RGBA").load(), after.convert("RGBA").load()
        for row in range(height):
            for col in range(width):
                if a[col, row] == b[col, row]:
                    continue
                if left <= col < right and top <= row < bottom:
                    inside += 1
                else:
                    outside += 1
    assert inside > 0 and outside == 0, (inside, outside)
    return {"sha256": hashlib.sha256(changed).hexdigest(), "changes_inside": inside,
            "changes_outside": outside, "pixels_outside": width * height - (right - left) * (bottom - top)}


async def check_reconnect(page, studio, args, thumbnails, original_index, edit_index):
    """Interrupt Chromium's own connection, without intercepting requests or providing any responses."""
    versions = page.get_by_role("dialog", name="Sheet versions")
    board = studio.get_by_role("group", name="Numbered sheet")

    async def select_version(index):
        await button(studio, "Switch sheet").click()
        await versions.locator("button[aria-pressed]").nth(index).click()
        await expect(versions).not_to_be_visible()

    await page.set_viewport_size({"width": 1366, "height": 768})
    await select_version(edit_index)
    assert await pixels(board.locator("img")) == thumbnails[edit_index]
    # Use a cold cache so Chromium cannot satisfy the request while offline.
    context = page.context
    session = await context.new_cdp_session(page)
    await session.send("Network.enable")
    await session.send("Network.setCacheDisabled", {"cacheDisabled": True})
    try:
        await context.set_offline(True)
        await select_version(original_index)
        await expect(board.get_by_text("The preview is unavailable.", exact=True)).to_be_visible()
        await expect(button(board, "Expression 5")).to_be_disabled()
        await page.screenshot(path=args.out / "offline.png", animations="disabled")
    finally:
        await context.set_offline(False)
        await session.detach()
    await button(board, "Reload preview").click()
    await expect(button(board, "Reload preview")).not_to_be_visible()
    assert await pixels(board.locator("img")) == thumbnails[original_index]
    await expect(button(studio, "Regenerate expression 1")).to_be_enabled()
    await page.screenshot(path=args.out / "reconnected.png", animations="disabled")


async def check_sheet_actions(page, studio, args, original, identity, responses, job, history):
    """Open both flows on the real saved sheet, without ordering or applying another image."""
    await page.set_viewport_size({"width": 1366, "height": 768})
    await button(studio, "Expression 5").click()
    await button(studio, "Edit expression 5").click()
    text = studio.get_by_role("textbox", name="New expression for face 5")
    await expect(text).to_be_focused()
    await expect(button(studio, "Regenerate expression 5")).to_be_enabled()
    await text.fill("A confident smile")
    await expect(button(studio, re.compile("^Change expression 5 ·"))).to_be_enabled()
    await page.screenshot(path=args.out / "edit-one.png", animations="disabled")
    await page.set_viewport_size({"width": 390, "height": 844})
    await button(studio, "Regenerate all 8").tap()
    dialog = page.get_by_role("dialog", name="Regenerate 8 expressions")
    await expect(dialog.get_by_text("Original portrait", exact=True)).to_be_visible()
    await expect(button(dialog, re.compile("^Generate 8 expressions ·"))).to_be_enabled()
    portrait = await pixels(dialog.get_by_role("img", name="Identity reference"))
    delivered = next(r for r in reversed(responses)
                     if r.ok and r.request.method == "GET" and path(r) == "/images/assets/" + identity)
    assert urlsplit(delivered.url).hostname in ("localhost", "127.0.0.1", "::1")
    image = await page.context.request.fetch(delivered.request, max_redirects=0)
    assert image.ok and await image.body() == portrait
    wink = dialog.get_by_role("textbox", name="Expression 8")
    await expect(dialog.get_by_role("textbox", name=re.compile(r"^Expression \d+$"))).to_have_count(8)
    await wink.fill("Playful wink")
    await page.screenshot(path=args.out / "edit-all.png", animations="disabled")
    await button(dialog, "Cancel").tap()
    await expect(text).to_have_value("A confident smile")
    assert await pixels(studio.get_by_role("group", name="Numbered sheet").locator("img")) == original
    await button(studio, "Regenerate all 8").tap()
    await expect(wink).to_have_value("Playful wink")
    await button(dialog, "Cancel").tap()
    await text.fill("")
    await button(studio, "Switch sheet").tap()
    versions = page.get_by_role("dialog", name="Sheet versions")
    await expect(button(versions, "Choose from gallery or upload")).to_be_visible()
    thumbnails = [await pixels(image) for image in await versions.locator("img").all()]
    assert original in thumbnails, "The selected sheet must be in the saved versions"
    await page.screenshot(path=args.out / "versions.png", animations="disabled")
    await button(versions, "Close").click()
    if args.verify_gesture:
        card = next(r for r in reversed(responses) if re.fullmatch("/characters/[^/]+", path(r)) and r.ok)
        visual = (await card.json())["visual"]
        assert visual["primary_asset_id"] == identity
        sheets = [v for v in visual["resources"] if v["kind"] == "expressions" and not v.get("template_id")]
        assert len(sheets) == len(thumbnails)
        source = job["assets"][0]["asset_id"]
        parent = next(v for v in sheets if v["asset_id"] == source)
        edit = next(j for j in history if j["status"] == "completed" and j["operation"] == "image_edit"
                    and (j.get("studio") or {}).get("source_asset_id") == source
                    and j["studio"].get("position") == args.verify_gesture)
        result_id = edit["assets"][0]["asset_id"]
        index = next(i for i, v in enumerate(sheets) if v["asset_id"] == result_id)
        assert sheets[index]["parent_asset_id"] == source and sheets[index]["cells"] == parent["cells"]
        cell = parent["cells"][args.verify_gesture - 1]
        assert edit["studio"]["cell"] == cell
        assert edit["credit"]["status"] == "settled" and edit["credit"]["net_credits"] > 0
        response = next(r for r in reversed(responses) if r.ok and path(r) == "/images/assets/" + result_id)
        assert urlsplit(response.url).hostname in ("localhost", "127.0.0.1", "::1")
        file = await page.context.request.fetch(response.request, max_redirects=0)
        assert file.ok and await file.body() == thumbnails[index]
        comparison = compare_gesture(original, thumbnails[index], cell)
        await check_reconnect(page, studio, args, thumbnails, sheets.index(parent), index)
        return {"position": args.verify_gesture, "net_credits": edit["credit"]["net_credits"],
                "receipt_status": edit["credit"]["status"], "preview_and_quote_recovered": True, **comparison}


async def review(page, studio, args, identity, responses, job_id):
    await button(studio, "Image history").click()
    history = page.get_by_role("dialog", name="Image history")
    await expect(button(history, "Expressions").first).to_be_visible()
    listing = next(r for r in reversed(responses)
                   if path(r) == "/images/jobs" and r.ok and "asset_id=" not in r.url)
    jobs = (await listing.json())["items"]
    items = [item for item in jobs
             if item["status"] == "completed" and (item.get("studio") or {}).get("kind") == "expressions"
             and not item["studio"].get("position")]
    index = next(i for i, job in enumerate(items) if not job_id or job["job_id"] == job_id)
    job = items[index]
    assert job["operation"] == "reference_to_image"
    assert job["studio"]["references"] == [{"asset_id": identity, "usage": "identity"}]
    assert job["credit"]["status"] == "settled" and job["credit"]["net_credits"] > 0
    if job_id:
        assert job["credit"]["net_credits"] == args.generate_for_credits
    await button(history, "Expressions").nth(index).click()
    await expect(history).not_to_be_visible()
    if await button(studio, "Review positions").count():
        await button(studio, "Review positions").click()
        await expect(button(studio, "Confirm positions and save")).to_be_enabled()
    board = studio.get_by_role("group", name="Numbered sheet")
    await expect(button(board, re.compile(r"^Expression \d+$"))).to_have_count(8)
    raw = await pixels(board.get_by_role("img", name="Expressions"))
    downloaded = [r for r in responses if r.request.method == "GET" and r.ok
                  and path(r) == "/images/assets/" + job["assets"][0]["asset_id"]]
    # Independently read the same protected asset. Chromium may evict the
    # original response body after it has been consumed by the application.
    assert downloaded and urlsplit(downloaded[-1].url).hostname in ("localhost", "127.0.0.1", "::1")
    original = await page.context.request.fetch(downloaded[-1].request, max_redirects=0)
    assert original.ok and raw == await original.body(), "The canvas must show the job's original file"
    report = inspect_sheet(raw)
    (args.out / ("faces." + report["format"].lower())).write_bytes(raw)
    if not job_id and await button(studio, "Add marker").count():
        gesture = await check_sheet_actions(page, studio, args, raw, identity, responses, job, jobs)
        if gesture:
            report["gesture"] = gesture
    if args.verify_gesture:
        assert "gesture" in report, "Expected a saved sheet with approved positions and its edited version"
    await button(studio, "Expression 5").click()
    await button(studio, "Body").click()
    await button(studio, "Expressions").click()
    await expect(button(studio, "Expression 5")).to_have_attribute("aria-pressed", "true")
    for w, h in [(3340, 1290), (1366, 768), (1024, 768), (390, 844)]:
        await page.set_viewport_size({"width": w, "height": h})
        assert await pixels(board.locator("img")) == raw
        await page.screenshot(path=args.out / f"sheet-{w}.png", animations="disabled")
        assert await board.evaluate("""el => el.scrollHeight === el.clientHeight
            && el.scrollWidth === el.clientWidth
            && document.documentElement.scrollWidth === document.documentElement.clientWidth"""), w
    await button(board, "Expression 1").tap()
    await button(board, "Expression 5").tap()
    await expect(button(board, "Expression 5")).to_have_attribute("aria-pressed", "true")
    return {**report, "receipt_status": job["credit"]["status"], "net_credits": job["credit"]["net_credits"]}


async def run(args):
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(executable_path=os.getenv("CHARA_CHROMIUM"))
        context = await browser.new_context(storage_state=args.session, viewport={"width": 1600, "height": 1000},
                                            locale="en-US", has_touch=True)
        responses, requests, errors = [], [], []
        page = await context.new_page()
        page.set_default_timeout(15_000)
        page.on("request", lambda req: requests.append(req))
        page.on("response", lambda res: responses.append(res))
        page.on("pageerror", lambda error: errors.append(error.name))
        try:
            await page.goto(args.base.rstrip("/") + "/#/chara-studio", wait_until="domcontentloaded")
            await button(page, f"Open {args.name} in Chara Studio").click()
            studio = page.locator('main section[aria-label="Chara Studio"]')
            await expect(button(studio, "Open Cover")).to_be_enabled()
            user = next(r for r in reversed(responses) if path(r) == "/user/me" and r.ok)
            if not (await user.json())["username"].startswith("chara_e2e_"):
                raise RuntimeError("Use an isolated chara_e2e_ QA session")
            identity = await visit_gallery(page, studio, args, responses)
            current_quote, revision, verify_quote = await quote_sheet(page, studio, responses)
            job_id = None
            if args.generate_for_credits:
                job_id = await create_once(page, studio, args, identity, current_quote, revision, verify_quote)
            report = await review(page, studio, args, identity, responses, job_id)
            report["current_quote"] = current_quote
            report["versioned_quote"] = bool(revision)
            posts = [path(req) for req in requests if req.method == "POST"]
            for endpoint in ["/images/upload", "/images/card-portrait"]:
                assert posts.count(endpoint) == int(bool(job_id)), endpoint
            assert not any(req.method == "PATCH" and path(req).endswith("/media") for req in requests)
            assert not errors, errors
            report["new_generations"] = posts.count("/images/card-portrait")
            print(json.dumps(report, indent=2))
            print(f"Evidence in {args.out}")
        finally:
            # The QA refresh cookie rotates on the real login service.
            await context.storage_state(path=args.session)
            await browser.close()


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--session", type=Path, required=True, help="Private Playwright storage state of the QA account")
    parser.add_argument("--base", default="http://localhost:5173")
    parser.add_argument("--name", default="Mara")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--generate-for-credits", type=int, metavar="N",
                      help="Upload the portrait and submit one paid generation only at the exact N-credit quote")
    mode.add_argument("--verify-gesture", type=int, choices=range(1, 9),
                      help="Read the saved edit of this position, check its receipt and compare every pixel")
    options = parser.parse_args()
    if options.generate_for_credits is not None and options.generate_for_credits <= 0:
        parser.error("The authorized credit quote must be positive")
    if options.generate_for_credits and options.session.with_suffix(".chara-submitted").exists():
        parser.error("A generation has already been submitted for this session. Reopen the result without spending.")
    if urlsplit(options.base).hostname not in ("localhost", "127.0.0.1", "::1"):
        parser.error("Use the local development app")
    options.out = Path(tempfile.mkdtemp(prefix="chara-studio-e2e-"))
    expect.set_options(timeout=15_000)
    asyncio.run(run(options))
