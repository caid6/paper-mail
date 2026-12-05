"""Let the user sign in directly in the same dedicated Chrome profile used for PDFs."""
import json
import sys
from pathlib import Path
from urllib.parse import urlencode

from filelock import Timeout as LockTimeout
from playwright.sync_api import sync_playwright
from institutional_download import profile_lock


def login(profile):
    with profile_lock(profile), sync_playwright() as playwright:
        context = playwright.chromium.launch_persistent_context(str(profile), channel='chrome', headless=False)
        try:
            page = context.pages[0] if context.pages else context.new_page()
            url = 'https://wayf.springernature.com?' + urlencode({'redirect_uri':'https://www.nature.com/'})
            page.goto(url, wait_until='commit', timeout=45000)
            print('opened', flush=True)
            page.wait_for_event('close', timeout=15 * 60000)
        finally:
            context.close()


if __name__ == '__main__':
    try:
        login(Path(json.load(sys.stdin)['profile']))
    except LockTimeout:
        print('busy', flush=True)
    except Exception:
        sys.exit(1)
