"""Run from site/ with Playwright and Chromium or Google Chrome installed."""
from contextlib import contextmanager
from pathlib import Path
import json
import os
import shutil
import socket
import subprocess
import tempfile

from playwright.sync_api import sync_playwright


@contextmanager
def local_server(directory):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    env = dict(PATH=os.environ["PATH"], HOME=directory, DATA_DIR=directory, PORT=str(port),
               HOST="127.0.0.1", STEAM_SYNC="0", DEMO_ADS="0")
    server = subprocess.Popen(["node", "server/index.mjs"], stdout=subprocess.PIPE,
                              env=env, text=True)
    try:
        assert server.stdout.readline(), "Server did not start"
        yield f"http://127.0.0.1:{port}"
    finally:
        server.terminate()
        server.wait(timeout=10)


def check(browser, base, width, lang):
    page = browser.new_page(viewport={"width": width, "height": 800},
                            locale=lang, reduced_motion="reduce", service_workers="block")
    page.set_default_timeout(8000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
    def screenshot(name):
        if os.getenv("SCREENSHOTS") and width == 390:
            page.screenshot(path=str(Path(os.environ["SCREENSHOTS"]) / f"{name}.png"))

    page.goto(base + "/#/feed")
    cards = page.locator("#feed .feed-item[data-project]:not([data-boost])")
    cards.first.wait_for()
    assert cards.count() == 20
    assert page.locator(".scene.photo.image-unavailable").count()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    screenshot("feed")
    if width == 390:
        for step in [21, 29, 37]:
            cards.last.evaluate("item => item.scrollIntoView({behavior:'instant'})")
            cards.nth(step - 1).wait_for(state="attached")
        cards.nth(39).wait_for(state="attached")
        ids = cards.evaluate_all("items => items.map(item => item.dataset.project)")
        assert len(set(ids)) == len(ids) == 40
        page.goto(base + "/#/search")
        page.locator('input[name="search"]').fill("UniquePilotTitle")
        page.locator('.search-hit[data-id="sample0"]').wait_for()
    if width == 360:
        page.locator('[data-action="feed-layout"]').first.click()
        grid = page.locator("#feed-grid")
        grid.wait_for()
        grid.evaluate("g => g.scrollTop = g.scrollHeight")
        page.locator(".grid-tile").nth(39).wait_for(state="attached")
    for section, selector in [("ai", ".ai-hero"), ("steam", ".money-split")]:
        page.goto(base + "/#/" + section)
        page.locator(selector).wait_for()
        screenshot(section)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if width <= 760:
            assert page.locator("#dock .dock-publish .label").is_visible()
        if section == "ai" and width <= 480:
            assert not page.locator(".ai-hero .neural").is_visible()
    assert page.locator(".split-num.yours b").inner_text() == "98%"
    field = page.locator('[name="calc-copies-num"]')
    field.fill("100000000")
    assert page.locator('[data-calc="payout"]').inner_text().startswith("$")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if width == 390:
        page.locator(".calc-breakdown").scroll_into_view_if_needed()
        screenshot("calculator")
        api = page.request
        assert api.post(base + "/api/auth/register", data={
            "name": "Автор", "handle": "mobilepilot", "password": "testpass123"}).ok
        created = api.post(base + "/api/projects", data={
            "title": "Маяк", "category": "games", "summary": "Демо"})
        assert created.ok
        project_id = created.json()["project"]["id"]
        page.goto(base + "/?test=author#/project/" + project_id)
        page.locator('[role="tab"][data-action="hub-tab"][data-tab="testers"]').click()
        page.locator('[data-action="playtest-edit"]').click()
        page.locator(".pt-budget").wait_for()
        page.locator(".pt-budget").scroll_into_view_if_needed()
        screenshot("playtest")
        assert "0" in page.locator(".pt-budget").inner_text()
    assert not errors, errors
    page.close()
    print("OK", width, lang, flush=True)


with tempfile.TemporaryDirectory() as directory:
    with local_server(directory):
        pass  # seed the same local database as a fresh install
    store = Path(directory) / "db.json"
    data = json.loads(store.read_text())
    original = data["projects"][0]
    for i in range(60):
        data["projects"].append(dict(original, id=f"sample{i}", createdAt=original["createdAt"] + i + 1,
                                     title=f"Demo {i}" if i else "UniquePilotTitle"))
    store.write_text(json.dumps(data))
    with local_server(directory) as base, sync_playwright() as pw:
        exe = shutil.which("chromium") or shutil.which("google-chrome")
        browser = pw.chromium.launch(executable_path=exe)
        for width in [390, 360, 320, 768, 1440]:
            check(browser, base, width, "en" if width == 360 else "ru")
        browser.close()
