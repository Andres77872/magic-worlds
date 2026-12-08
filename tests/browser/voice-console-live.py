"""Root console E2E with real authentication, capabilities and persisted presets."""
import asyncio
import json
import os
import secrets
from pathlib import Path
from tempfile import TemporaryDirectory

import httpx
from playwright.async_api import async_playwright, expect


async def main():
    directory = Path(os.getenv('VOICE_E2E_ARTIFACTS', '/tmp/magic-worlds-presets-e2e'))
    session = json.loads((directory / 'session.private.json').read_text())
    credentials = json.loads(Path(os.environ['VOICE_E2E_ROOT_CREDENTIAL_FILE']).read_text())
    base = os.getenv('VOICE_E2E_FRONTEND_URL', 'http://localhost:5177')
    async with httpx.AsyncClient(base_url=session['base_url'], headers={'Origin': session['origin'], 'X-MW-Voice-Contract': '5'}, timeout=60) as api:
        response = await api.post('/auth/login', json=credentials)
        assert response.status_code == 200
        login = response.json()
        api.headers['Authorization'] = 'Bearer ' + login['access_token']
        fish = session['fish']
        name = 'Root browser S2 E2E ' + secrets.token_hex(3)
        async with async_playwright() as p:
            browser = await p.chromium.launch(executable_path=os.getenv('VOICE_E2E_CHROMIUM', '/usr/bin/brave-browser'), headless=True, args=['--no-sandbox'])
            context = await browser.new_context(viewport={'width': 1440, 'height': 1100})
            browser_session = {'loginId': 'browser-fixture', 'userHash': login['user']['user_hash'],
                       'token': login['access_token'], 'user': login['user']}
            await context.add_init_script('localStorage.setItem("magic_worlds:token",'
                + json.dumps(json.dumps(browser_session)) + ');localStorage.setItem("i18nextLng","en");')
            page = await context.new_page()
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            created = None
            try:
                await page.goto(base + '/#/admin/voices?module=globalPresets')
                await page.get_by_role('button', name='I understand and accept', exact=True).click()
                await page.get_by_role('button', name='Essential only', exact=True).click()
                await page.get_by_role('button', name='New global preset', exact=True).click()
                dialog = page.get_by_role('dialog', name='New global preset', exact=True)
                await expect(dialog).to_be_visible()
                await dialog.get_by_role('combobox', name='Voice', exact=True).click()
                await page.get_by_role('option').filter(has_text=fish['display_name']).click()
                model = dialog.get_by_role('combobox', name='Speech model', exact=True)
                await model.click()
                labels = {'drama-3': 'Drama 3', 's2.1-pro': 'S2.1 Pro'}
                available = session['fish']['models']
                assert set(await page.get_by_role('option').all_text_contents()) == {labels[model] for model in available}
                if 's2.1-pro' not in available:
                    raise SystemExit('S2.1 Pro browser check requires a reviewed voice in this language.')
                await page.get_by_role('option', name='S2.1 Pro', exact=True).click()
                await dialog.get_by_label('Name', exact=True).fill(name)
                assert await dialog.locator('input[type=range]').count() == 0
                await dialog.get_by_label('Voice direction', exact=True).fill('Habla con calidez y naturalidad')
                async with page.expect_response(lambda response: response.request.method == 'POST' and response.url.endswith('/admin/voice-presets/global')) as result:
                    await dialog.get_by_role('button', name='Create preset', exact=True).press('Enter')
                response = await result.value
                assert response.status == 201, await response.text()
                created = await response.json()
                # The teardown can remove this exact preset if the browser run is interrupted.
                state_path = directory / 'session.private.json'
                state = json.loads(state_path.read_text())
                state['global_ids'].append(created['preset_id'])
                with TemporaryDirectory(dir=directory) as temporary:
                    pending = Path(temporary) / 'session'
                    pending.touch(mode=0o600)
                    pending.write_text(json.dumps(state))
                    pending.replace(state_path)
                assert created['provider'] == 'fish_audio' and created['schema_version'] == 3 and created['model_id'] == 's2.1-pro'
                assert created['performance']['direction'] == 'Habla con calidez y naturalidad'
                await page.reload()
                await expect(page.get_by_role('button', name='Edit ' + name, exact=True)).to_be_visible()
                await page.get_by_role('button', name='Edit ' + name, exact=True).click()
                await expect(page.get_by_role('combobox', name='Speech model', exact=True)).to_contain_text('S2.1 Pro')
                assert not errors, errors
            finally:
                if created:
                    response = await api.delete('/admin/voice-presets/global/' + created['preset_id'])
                    assert response.status_code == 204
                await browser.close()


asyncio.run(main())
