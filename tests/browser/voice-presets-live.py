"""Chromium E2E against the actual running SPA, backend, auth, DB and providers.

Run with the backend Python environment after test_voice_presets_end_to_end_live.py.
No request interception, replacement responses or synthetic audio are used.
"""
import asyncio
import json
import os
import secrets
from pathlib import Path

import httpx
from playwright.async_api import async_playwright, expect


async def main():
    directory = Path(os.getenv('VOICE_E2E_ARTIFACTS', '/tmp/magic-worlds-presets-e2e'))
    session = json.loads((directory / 'session.private.json').read_text())
    base = os.getenv('VOICE_E2E_FRONTEND_URL', 'http://localhost:5177')
    headers = {'Origin': session['origin'], 'X-MW-Voice-Contract': '5'}
    async with httpx.AsyncClient(base_url=session['base_url'], headers=headers, timeout=60) as api:
        login_response = await api.post('/auth/login', json={'username': session['username'], 'password': session['password']})
        assert login_response.status_code == 200
        login = login_response.json()
        api.headers['Authorization'] = 'Bearer ' + login['access_token']
        # Every saved voice, as the voice picker reads them.
        context_response = await api.get('/voices/context')
        assert context_response.status_code == 200
        rows = context_response.json()['saved']
        el = next(row for row in rows if not row['is_global'] and row['provider'] == 'elevenlabs')
        fish_key = session['fish']['voice_key']
        fish_response = await api.post('/voice-presets', json={'name': 'Browser Fish E2E', 'schema_version': 3, 'provider': 'fish_audio',
                          'model_id': 'drama-3', 'voice_key': fish_key, 'settings': None, 'emotion': 'happy'})
        assert fish_response.status_code == 201, fish_response.text
        fish = fish_response.json()
        async with async_playwright() as p:
            browser = await p.chromium.launch(executable_path=os.getenv('VOICE_E2E_CHROMIUM', '/usr/bin/brave-browser'), headless=True, args=['--no-sandbox'])
            context = await browser.new_context(viewport={'width': 1440, 'height': 1100})
            browser_session = {'loginId': 'browser-fixture', 'userHash': login['user']['user_hash'],
                       'token': login['access_token'], 'user': login['user']}
            await context.add_init_script('localStorage.setItem("magic_worlds:token",'
                + json.dumps(json.dumps(browser_session)) + ');localStorage.setItem("i18nextLng","en");')
            page = await context.new_page()
            errors, network = [], []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('response', lambda response: network.append({'url': response.url.split('?')[0], 'status': response.status}))
            try:
                await page.goto(base + '/#/voices?view=saved')
                await page.get_by_role('button', name='I understand and accept', exact=True).click()
                await page.get_by_role('button', name='Essential only', exact=True).click()
                cards = page.get_by_test_id('preset-card-v2')
                await expect(cards).to_have_count(len(rows) + 1, timeout=20000)
                assert len(rows) > 100
                await expect(page.get_by_role('heading', name='Shared settings', exact=True)).to_be_visible()
                assert await page.get_by_role('button', name='Design voice', exact=True).count() == 0
                el_card = page.locator(f'[data-preset-id="{el["preset_id"]}"]')
                await el_card.get_by_role('button', name='Edit ' + el['name'], exact=True).click()
                editor = page.get_by_test_id('preset-editor-v2')
                await expect(editor).to_be_visible()
                await expect(editor.locator('input[type=range]')).to_have_count(2)
                text = await editor.inner_text()
                assert 'Speed' not in text and 'Speaker boost' not in text and 'Standard' not in text
                assert 'v4 Turbo' in text
                name = page.get_by_label('Name for these settings', exact=True)
                renamed = 'Browser saved v4 E2E ' + secrets.token_hex(3)
                await name.fill(renamed)
                async with page.expect_response(lambda response: response.request.method == 'PUT' and response.url.endswith('/voice-presets/' + el['preset_id'])) as save:
                    await page.get_by_role('button', name='Save settings', exact=True).press('Enter')
                assert (await save.value).status == 200
                await expect(editor).not_to_be_visible()
                await page.reload()
                await expect(page.locator(f'[data-preset-id="{el["preset_id"]}"]')).to_contain_text(renamed)
                fish_card = page.locator(f'[data-preset-id="{fish["preset_id"]}"]')
                await fish_card.get_by_role('button', name='Edit ' + fish['name'], exact=True).click()
                await expect(editor).to_be_visible()
                await expect(editor.locator('input[type=range]')).to_have_count(0)
                model_select = page.get_by_role('combobox', name='Speech model', exact=True)
                await model_select.click()
                labels = {'drama-3': 'Drama 3', 's2.1-pro': 'S2.1 Pro'}
                available = session['fish']['models']
                assert set(await page.get_by_role('option').all_text_contents()) == {labels[model] for model in available}
                if 's2.1-pro' not in available:
                    raise SystemExit('S2.1 Pro browser check requires a reviewed voice in this language.')
                await page.get_by_role('option', name='S2.1 Pro', exact=True).click()
                summary = editor.locator('summary')
                await summary.click()
                assert 'Selected phrase delivery' not in await editor.inner_text()
                assert await editor.get_by_label('Voice direction', exact=True).count() == 1
                async with page.expect_response(lambda response: response.request.method == 'PUT' and response.url.endswith('/voice-presets/' + fish['preset_id'])) as save:
                    await page.get_by_role('button', name='Save settings', exact=True).press('Enter')
                response = await save.value
                assert response.status == 200
                assert (await response.json())['model_id'] == 's2.1-pro'
                await page.reload()
                await expect(page.locator(f'[data-preset-id="{fish["preset_id"]}"]')).to_contain_text('S2.1 Pro')
                assert not errors, errors
                assert not [row for row in network if '/voice' in row['url'] and row['status'] >= 400], network
            finally:
                await browser.close()


asyncio.run(main())
