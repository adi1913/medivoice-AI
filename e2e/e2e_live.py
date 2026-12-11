"""Browser end-to-end test of the dashboard against the REAL FastAPI backend (no demo mode).

Prereqs: backend on :8000, frontend built with VITE_API_BASE_URL/VITE_VOICE_WS_URL and served on :4173.
    python e2e/e2e_live.py [--restart-cmd "<shell command that restarts the backend>"]
Checks: dashboard reads DB data, UI booking persists (survives backend restart), invalid phone and
double booking are rejected, UI cancellation releases the slot, call UI surfaces backend config errors.
"""

from __future__ import annotations

import json
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import expect, sync_playwright

API = "http://localhost:8000/api"
WEB = "http://localhost:4173"
PHONE = "9701038842"
results: list[tuple[str, bool, str]] = []


def api(path: str, method: str = "GET", body: dict | None = None):
    req = urllib.request.Request(API + path, method=method, data=json.dumps(body).encode() if body else None, headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())


def check(name: str, ok: bool, detail: str = "") -> None:
    results.append((name, ok, detail))
    print(("PASS " if ok else "FAIL ") + name + (f" - {detail}" if detail else ""))


def wait_backend(timeout=20):
    end = time.time() + timeout
    while time.time() < end:
        try:
            if api("/health")[0] == 200:
                return True
        except Exception:
            time.sleep(0.5)
    return False


def main(restart_cmd: str | None) -> int:
    before = {a["id"] for a in api(f"/appointments?phone={PHONE}")[1]}
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path="/usr/bin/google-chrome" if sys.platform == "linux" else None, args=["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        page = browser.new_page(viewport={"width": 1400, "height": 900})
        page.goto(f"{WEB}/#/doctors")
        names = [d["name"] for d in api("/doctors")[1]]
        expect(page.get_by_text(names[0]).first).to_be_visible(timeout=10000)
        check("Doctors page renders DB doctors", True, f"{len(names)} doctors")

        # ── Book from the dashboard ──
        page.goto(f"{WEB}/#/appointments")
        page.get_by_role("button", name="New appointment").click()
        page.locator("#book-doctor").click()
        page.get_by_role("option").first.click()
        page.locator("#book-date").click()
        page.get_by_role("option").first.click()
        page.get_by_role("radio").first.click()
        page.locator("#book-phone").fill("12345")
        page.get_by_role("button", name="Confirm booking").click()
        expect(page.get_by_text("Enter a valid 10-digit Indian mobile number")).to_be_visible()
        check("Invalid phone rejected in UI", True)
        page.locator("#book-phone").fill(PHONE)
        page.get_by_role("button", name="Confirm booking").click()
        expect(page.get_by_text("Appointment booked").first).to_be_visible(timeout=10000)
        mine = [a for a in api(f"/appointments?phone={PHONE}")[1] if a["id"] not in before]
        check("UI booking written to SQLite", len(mine) == 1, mine[0]["id"] if mine else "none")
        apt = mine[0]
        page.get_by_label("Search appointments").fill(PHONE)
        expect(page.locator(".row-highlight").first).to_be_attached(timeout=3000)
        check("Booked row highlighted", True)

        status, body = api("/appointments", "POST", {"phoneNumber": "9963277810", "doctorId": apt["doctorId"], "slotId": apt["slotId"]})
        check("Double booking rejected by API", status == 409 and body.get("code") == "slot_taken", f"{status} {body.get('code')}")

        # ── Persistence across backend restart ──
        if restart_cmd:
            subprocess.run(restart_cmd, shell=True, check=True)
            ok = wait_backend()
            still = [a for a in api(f"/appointments?phone={PHONE}")[1] if a["id"] == apt["id"]]
            check("Booking persists after backend restart", ok and len(still) == 1)
        page.reload()

        # ── Cancel from the dashboard ──
        page.get_by_label("Search appointments").fill(PHONE)
        # Several rows can share a date/time (e.g. an older cancelled booking of the same slot);
        # only the active one offers "Cancel appointment".
        row_btns = page.locator(f'button[aria-label*="on {apt['date']} at {apt['time']}"]')
        row_btns.first.wait_for(timeout=10000)
        page.wait_for_load_state("networkidle")
        item = page.get_by_role("menuitem", name="Cancel appointment")
        opened = False
        for _ in range(3):
            for i in range(row_btns.count()):
                row_btns.nth(i).click()
                try:
                    item.wait_for(timeout=1500)
                    opened = True
                    break
                except Exception:
                    page.keyboard.press("Escape")
            if opened:
                break
        item.click()
        page.get_by_role("dialog").get_by_role("button", name="Cancel appointment").click()
        page.wait_for_timeout(1500)
        st = {a["id"]: a for a in api("/appointments")[1]}[apt["id"]]
        check("UI cancellation written to SQLite", st["status"] == "cancelled" and bool(st["cancelledAt"]))
        free = {s["id"] for s in api(f"/doctors/{apt['doctorId']}/availability")[1]}
        check("Cancelled slot released", apt["slotId"] in free)

        # ── Voice: never shows connected when backend can't run the pipeline ──
        health = api("/health")[1]
        page.goto(f"{WEB}/#/assistant")
        page.get_by_role("button", name="Start Call").first.click()
        if not health["voice_ready"]:
            expect(page.get_by_text("Voice backend not ready").first).to_be_visible(timeout=8000)
            steps = page.get_by_label("Call progress")
            connected_done = steps.locator("li", has_text="Connected").locator("svg.lucide-check").count()
            status_connected = page.get_by_text("Connected", exact=True).filter(visible=True).locator("xpath=ancestor::ol").count() == 0 and page.locator("text=On call").count() > 0
            check("Call UI shows backend config error, not 'connected'", connected_done == 0 and not status_connected, health["voice_errors"][0][:60])
        else:
            check("Voice keys present - run scripts/verify_live.py and a manual call", True)
        page.screenshot(path="e2e/voice-error.png")
        browser.close()

    failed = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(failed)}/{len(results)} e2e checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    cmd = sys.argv[sys.argv.index("--restart-cmd") + 1] if "--restart-cmd" in sys.argv else None
    sys.exit(main(cmd))
