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
               HOST="127.0.0.1", STEAM_SYNC="0", DEMO_ADS="0", ADMIN_HANDLES="boardbank")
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

    def check_plus(action):
        button = page.locator("#dock .dock-publish")
        assert button.get_attribute("data-action") == action
        assert button.get_attribute("aria-label") and not button.inner_text().strip()
        assert button.locator("svg").is_visible()

    bootstrap = []
    page.on("request", lambda req: bootstrap.append(req.url) if "/api/bootstrap" in req.url else None)
    page.goto(base + "/#/feed")
    cards = page.locator("#feed .feed-item[data-project]:not([data-boost])")
    cards.first.wait_for()
    assert cards.count() == 20
    assert page.locator(".scene.photo.image-unavailable").count()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    check_plus("publish")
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
        check_plus("guide" if section == "ai" else "application")
        if section == "ai" and width <= 480:
            assert not page.locator(".ai-hero .neural").is_visible()
            ways = page.locator(".how .way")
            assert ways.count() == 4
            # Read a single frame so font loading and translation cannot move rows between reads.
            bounds = ways.evaluate_all("items => items.map(item => item.getBoundingClientRect().toJSON())")
            assert bounds[0]["y"] == bounds[1]["y"] < bounds[2]["y"] == bounds[3]["y"]
            assert all(item["width"] > 100 for item in bounds)
    if width == 320:
        assert len(bootstrap) == 1, bootstrap
        page.locator("#dock .dock-publish").click()
        assert page.locator("#application-form").evaluate("f => f.scrollWidth <= f.clientWidth")
        page.locator('[data-action="close-modal"]').first.click()
    assert page.locator(".split-num.yours b").inner_text() == "98%"
    field = page.locator('[name="calc-copies-num"]')
    field.fill("100000000")
    assert page.locator('[data-calc="payout"]').inner_text().startswith("$")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if width == 390:
        page.locator(".calc-breakdown").scroll_into_view_if_needed()
        screenshot("calculator")
        api = page.request
        page.locator("#dock .dock-publish").click()
        form = page.locator("#application-form")
        form.locator('[name="title"]').fill("Маяк")
        form.locator(".chip-radio label").first.click()
        form.locator('[name="description"]').fill("Нужна локализация")
        assert not form.locator('[name="contact"]').count()
        screenshot("application")
        form.locator('[type="submit"]').click()
        page.locator('[data-action="application-back"]').click()
        assert form.locator('[name="title"]').input_value() == "Маяк"
        form.locator('[type="submit"]').click()
        page.locator('[data-action="auth-mode"][data-id="register"]').click()
        assert page.locator("#modal-title").inner_text() == "Создай аккаунт"
        page.locator('[data-action="auth-mode"][data-id="login"]').click()
        author = browser.new_context()
        assert author.request.post(base + "/api/auth/register", data={
            "name": "Автор", "handle": "mobilepilot", "password": "testpass123"}).ok
        author.close()
        auth = page.locator("#auth-form")
        auth.locator('[name="handle"]').fill("mobilepilot")
        auth.locator('[name="password"]').fill("testpass123")
        auth.locator('[type="submit"]').click()
        form.locator('[name="contact"]').wait_for()
        assert form.locator('[name="title"]').input_value() == "Маяк"
        assert form.locator('[name="description"]').input_value() == "Нужна локализация"
        assert form.locator('[name="stage"]:checked').input_value() == "Прототип"
        assert not page.evaluate("sessionStorage.getItem('dotop-steam-guest')")
        assert api.get(base + "/api/bootstrap").json()["applications"] == []
        form.locator('[name="contact"]').fill("pilot@example.com")
        form.locator('[type="submit"]').click()
        page.locator('[data-action="download-application"]').first.wait_for()
        assert len(api.get(base + "/api/bootstrap").json()["applications"]) == 1
        created = api.post(base + "/api/projects", data={
            "title": "Маяк", "category": "games", "summary": "Демо"})
        assert created.ok
        project_id = created.json()["project"]["id"]
        page.goto(base + "/?test=author#/project/" + project_id)
        page.locator('[role="tab"][data-action="hub-tab"][data-tab="testers"]').click()
        page.locator('[data-action="playtest-edit"]').click()
        page.locator(".pt-budget").wait_for()
        page.locator('.pt-form [data-template="1"]').click()
        assert len(page.locator('.pt-form [name="steps"]').input_value().splitlines()) == 3
        assert "перевода" in page.locator('.pt-form [name="title"]').input_value()
        page.locator(".pt-budget").scroll_into_view_if_needed()
        screenshot("playtest")
        assert "0" in page.locator(".pt-budget").inner_text()
        check_interests(page, base, api)
        check_inbox(browser, page, base, api)
    page.goto(base + "/#/earn")
    page.locator(".earn-intro").wait_for()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.locator(".earn-notice").is_visible()
    page.locator(".earn-rules summary").click()
    assert page.locator(".earn-rules p").first.is_visible()
    assert not errors, errors
    page.close()
    print("OK", width, lang, flush=True)


def check_interests(page, base, api):
    page.goto(base + "/?test=interests#/feed")
    choices = page.locator(".onboarding")
    choices.locator(".ob-chip").first.click()
    choices.locator('[data-action="ob-next"]').click()
    choices.locator(".ob-chip").first.click()
    if choices.locator(".ob-steps i").count() == 3:
        choices.locator('[data-action="ob-next"]').click()
    endpoint = base + "/api/me/onboarding"
    page.route(endpoint, lambda route: route.fulfill(status=503, json={"error": "Test retry"}), times=1)
    choices.locator('[data-action="ob-next"]').click()
    page.get_by_text("Test retry").wait_for()
    assert api.get(base + "/api/bootstrap").json()["account"]["onboarding"]
    choices.locator('[data-action="ob-back"]').click()
    assert choices.locator('.ob-chip[aria-pressed="true"]').count()
    choices.locator('[data-action="ob-next"]').click()
    if choices.locator(".ob-steps i").count() == 3:
        choices.locator('[data-action="ob-next"]').click()
    choices.wait_for(state="hidden")
    assert not api.get(base + "/api/bootstrap").json()["account"]["onboarding"]


def check_inbox(browser, page, base, api):
    sender = browser.new_context()
    assert sender.request.post(base + "/api/auth/register", data={
        "name": "Игрок", "handle": "mobileplayer", "password": "testpass123"}).ok
    for text in ["Привет", "Проверил демо"]:
        assert sender.request.post(base + "/api/messages/mobilepilot", data={"text": text}).ok
    sender.close()
    page.goto(base + "/?test=chat#/inbox")
    row = page.locator('.thread-row.unread[href="#/inbox/mobileplayer"]')
    assert "Проверил демо" in row.inner_text()
    endpoint = base + "/api/messages/mobileplayer"
    page.route(endpoint, lambda route: route.fulfill(status=503, json={}), times=1)
    row.click()
    retry = page.locator('[data-action="chat-retry"]')
    retry.wait_for()
    threads = api.get(base + "/api/bootstrap?inbox=preview").json()["threads"]
    assert next(t for t in threads if t["id"] == "mobileplayer")["unread"] == 2
    assert not page.locator("#dm-form").count()
    with page.expect_response(endpoint + "/read"):
        retry.click()
    log = page.locator(".chat-log")
    assert "Привет" in log.inner_text() and "Проверил демо" in log.inner_text()
    page.locator('#dm-form input[name="text"]').fill("Спасибо")
    page.locator('#dm-form input[name="text"]').press("Enter")
    log.get_by_text("Спасибо", exact=True).wait_for()
    assert "Привет" in log.inner_text()


def check_board(browser, base):
    # All accounts and balances exist only on this temporary local server.
    contexts = []
    def register(handle):
        ctx = browser.new_context(viewport={"width": 360, "height": 800}, locale="en" if handle == "boardbank" else "ru", reduced_motion="reduce", service_workers="block")
        contexts.append(ctx)
        ctx.set_default_timeout(8500)
        ctx.route("**/*", lambda route: route.continue_() if route.request.url.startswith(base + "/") else route.abort())
        assert ctx.request.post(base + "/api/auth/register", data={
            "name": handle, "handle": handle, "password": "localTest123"}).ok
        return ctx

    def post(ctx, url, **data):
        reply = ctx.request.post(base + "/api/" + url, data=data)
        assert reply.ok, (url, reply.status, reply.text()[:160])
        return reply.json()

    def grab(name):
        if os.getenv("SCREENSHOTS"):
            page.screenshot(path=str(Path(os.environ["SCREENSHOTS"]) / f"{name}.png"))

    bank, owner, player = [register(handle) for handle in ("boardbank", "boardowner", "boardplayer")]
    post(bank, "admin/grant", handle="boardowner", kind="sparks", amount=100)
    project = post(owner, "projects", title="Остров", summary="Проверка меню", category="games")["project"]
    path = "projects/" + project["id"]
    post(owner, path + "/funding", goal=300, investors=True, text="На тесты управления")
    post(owner, path + "/playtest", title="Меню на телефоне", steps="Открой меню", slots=2, bounty=25)
    errors = []
    page = player.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "/#/search")
    page.locator(".playtests-row").click()
    task = page.locator(".earn-task").first
    assert "25 искр" in task.inner_text() and "В резерве" in task.inner_text()
    grab("earn")
    page.locator('.earn-page a[href="#/earn/support"]').click()
    page.locator('.earn-project [data-action="funding-request"]').first.wait_for()
    assert "На тесты управления" in page.locator(".earn-page").inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    grab("support")
    post(player, path + "/playtest/join")
    report = post(player, path + "/playtest/report", results=[{"ok": False, "note": "Нет кнопки"}])["comment"]
    review_page = owner.new_page()
    review_page.on("pageerror", lambda error: errors.append(str(error)))
    review_page.goto(base + "/#/earn/author")
    review_page.locator('[data-action="playtest-edit"]').first.click()
    for field in ("title", "steps"):
        assert not review_page.locator(f'.pt-form [name="{field}"]').is_editable()
    review_page.locator('.playtest-editor [data-action="layer-close"]').click()
    review_page.locator('[data-action="review-test"]').first.click()
    review_page.once("dialog", lambda dialog: dialog.accept())
    review_page.locator('[data-decision="accept"]').click()
    review_page.locator('.review-test').wait_for(state="hidden")
    review_page.close()
    assert player.request.get(base + "/api/bootstrap").json()["account"]["sparks"] == 25
    page.goto(base + "/?round=accepted#/earn/mine")
    assert "Награда получена" in page.locator('.case-card[data-state="paid"]').inner_text()
    update = post(owner, path + "/updates", title="Починили меню", feedbackIds=[report])["project"]["updates"][0]
    page.close()
    page = owner.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "/#/earn/author")
    page.locator('[data-action="release-rewards"]').first.wait_for()
    grab("author")
    page.locator('[data-action="release-rewards"]').first.click()
    form = page.locator("#release-rewards")
    form.locator('input[name="comment"]').check()
    form.locator('input[name="budget"]').fill("80")
    assert form.locator('[type="submit"]').is_disabled()
    form.locator('input[name="budget"]').fill("40")
    assert "спишется 40" in form.locator("output").inner_text()
    grab("split")
    page.once("dialog", lambda dialog: dialog.dismiss())
    form.locator('[type="submit"]').click()
    assert owner.request.get(base + "/api/bootstrap").json()["account"]["sparks"] == 50
    page.once("dialog", lambda dialog: dialog.accept())
    form.locator('[type="submit"]').click()
    form.wait_for(state="hidden")
    assert player.request.get(base + "/api/bootstrap").json()["account"]["sparks"] == 65
    assert not page.locator('[data-action="release-rewards"]').count()
    page.goto(base + "/#/project/" + project["id"] + "/update/" + update["id"])
    page.locator(".update-full .earn-example").wait_for()
    assert "Распределено 40" in page.locator(".update-full .earn-example").inner_text()
    page.close()

    # A different tester contests a refusal after the author closes the round.
    other = register("boardappeal")
    post(other, path + "/playtest/join")
    comment = post(other, path + "/playtest/report", results=[{"ok": False, "note": "Не видно меню на экране 320 px"}])["comment"]
    fresh = owner.request.get(base + "/api/bootstrap").json()
    item = next(row for row in fresh["projects"] if row["id"] == project["id"])
    version = next(row for row in item["comments"] if row["id"] == comment)["reportVersion"]
    post(owner, path + "/playtest/review", comment=comment, version=version, decision="decline", reason="Не хватает записи экрана")
    assert post(owner, path + "/playtest", open=False)["reserved"] == 25
    page = other.new_page()
    page.set_viewport_size({"width": 320, "height": 700})
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "/#/earn/mine")
    page.locator(".case-card[data-state=declined]").wait_for()
    assert "Не хватает записи экрана" in page.locator(".case-card").inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    assert page.locator(".top-title").evaluate("el => el.scrollWidth <= el.clientWidth")
    grab("declined")
    page.locator("[data-case-id]").click()
    page.locator(".case-form textarea").fill("Запись не требовалась. Проблема повторяется на узком экране.")
    page.locator(".case-form button[type=submit]").click()
    page.locator(".case-card[data-state=appealed]").wait_for()
    assert not page.locator("[data-case-id]").count()
    page.close()
    page = bank.new_page()
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base + "/#/admin/appeals")
    page.locator("[data-case-id]").click()
    page.locator(".case-form textarea").fill("Все шаги пройдены, размер экрана указан.")
    assert "Не хватает записи экрана" in page.locator(".case-form").inner_text()
    assert "Resolve dispute" in page.locator(".playtest-sheet .crop-head").inner_text()
    assert "Не видно меню на экране 320 px" in page.locator(".case-proof").inner_text()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    grab("appeals")
    page.once("dialog", lambda dialog: dialog.accept())
    page.locator('.case-form button[value="award"]').click()
    page.locator(".case-form").wait_for(state="hidden")
    page.locator(".case-list .fine").wait_for()
    account = owner.request.get(base + "/api/bootstrap").json()["account"]
    assert (account["reserved"], account["sparks"]) == (0, 10)
    assert other.request.get(base + "/api/bootstrap").json()["account"]["sparks"] == 25
    assert not errors, errors
    for ctx in contexts:
        ctx.close()
    print("OK reward board, split and appeal", flush=True)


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
        check_board(browser, base)
        browser.close()
