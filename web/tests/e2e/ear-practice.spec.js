import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('practice instrument is shared, playable and restored on reload', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Ear Practice', exact: true }).click();
    const instrument = page.locator('[data-ear="instrument"]');
    await expect(instrument).toHaveValue('harmonium');
    await page.evaluate(() => window.robotUI.audioEngine.ctx.setSinkId({ type: 'none' }));
    const saPitch = await page.evaluate(() => window.robotUI.swarSynth._swarToMidi('Sa'));
    for (const id of ['sitar', 'piano', 'guitar', 'flute']) {
        await instrument.selectOption(id);
        await expect(instrument).toBeEnabled();
        await expect(instrument).toHaveValue(id);
        const result = await page.evaluate(async () => {
            const { audioEngine, swarSynth, practiceVoices } = window.robotUI;
            await audioEngine.ctx.resume();
            const note = swarSynth.playSwar('Sa', 0.12);
            const buffer = note?.envelope?.audioBufferSourceNode?.buffer;
            swarSynth.stopNote();
            return {
                id: practiceVoices.current.id,
                correctSample: !!buffer && practiceVoices.preset.zones.some(zone => zone.buffer === buffer),
                pitch: swarSynth._swarToMidi('Sa'),
            };
        });
        expect(result).toEqual({ id, correctSample: true, pitch: saPitch });
    }
    await expect(page.locator('#practice-instrument')).toHaveValue('flute');
    await page.getByRole('button', { name: 'Practice Setup', exact: true }).click();
    await page.locator('#practice-instrument').selectOption('guitar');
    await expect(page.locator('#practice-instrument')).toBeEnabled();
    await page.getByRole('button', { name: 'Close Practice Setup' }).click();
    await expect(instrument).toHaveValue('guitar');
    await page.reload();
    await expect(page.locator('#practice-instrument')).toHaveValue('guitar');
});

test('an unavailable instrument leaves the current voice selected', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.route('**/1040_FluidR3_GM_sf2_file.js', route => route.abort());
    await page.goto('/');
    await page.getByRole('button', { name: 'Ear Practice', exact: true }).click();
    const instrument = page.locator('[data-ear="instrument"]');
    await instrument.selectOption('sitar');
    await expect(page.getByText('Instrument could not load.')).toBeVisible();
    await expect(instrument).toHaveValue('harmonium');
    await expect(instrument).toBeEnabled();
});

test('Ear Practice sits after Raga Scores in the library category row', async ({ page }) => {
    await page.setViewportSize({ width: 1360, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('tab', { name: 'Ear Practice' })).toHaveCount(0);
    const categories = page.locator('.category-tabs');
    await expect(categories.getByRole('button', { name: 'Raga Scores' })).toBeVisible();
    const names = (await categories.getByRole('button').allTextContents()).map(name => name.trim());
    expect(names.indexOf('Raga Scores')).toBeGreaterThanOrEqual(0);
    expect(names[names.indexOf('Raga Scores') + 1]).toBe('Ear Practice');
    const ear = categories.getByRole('button', { name: 'Ear Practice' });
    await ear.press('Enter');
    await expect(ear).toBeFocused();
    await expect(ear).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByLabel('Note set')).toBeVisible();
    await expect(page.locator('.ear-listen')).toHaveCSS('background-color', 'rgb(37, 21, 16)');
    await expect(page.getByRole('button', { name: 'Play phrase' })).toHaveCSS('background-color', 'rgb(212, 175, 55)');
    const basic = categories.getByRole('button', { name: 'Basic Sargam' });
    await expect(basic).toBeVisible();
    await expect(page.locator('#exercise-list')).toBeHidden();
    await basic.press('Enter');
    await expect(basic).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#exercise-list')).toBeVisible();
});

test('ear practice plays a hidden phrase and scores ordered swar input', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const ear = page.getByRole('button', { name: 'Ear Practice', exact: true });
    await ear.click();
    await page.getByText('Practice settings', { exact: true }).click();
    await expect(page.getByLabel('Note set')).toHaveValue('bilawal');
    expect(await page.locator('.ear-practice').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expect(page.locator('.ear-slot')).toHaveCount(1);
    await page.getByLabel('Note set').selectOption('durga');
    await page.getByRole('button', { name: '2 swars', exact: true }).click();
    await expect(page.locator('.ear-slot')).toHaveCount(2);
    await expect(page.getByRole('button', { name: 'Check answer' })).toBeDisabled();
    await page.evaluate(async () => {
        const ui = window.robotUI;
        await ui.audioEngine.ctx.setSinkId({ type: 'none' });
        window.playedSwars = [];
        const play = ui.swarSynth.playSwar.bind(ui.swarSynth);
        ui.swarSynth.playSwar = (...args) => { window.playedSwars.push(args[0]); return play(...args); };
    });
    await page.getByRole('button', { name: 'Play phrase' }).click();
    await expect(page.getByRole('button', { name: 'Replay phrase' })).toBeVisible();
    await expect(page.locator('.ear-slot')).toHaveText(['–', '–']);
    const swars = await page.evaluate(() => window.playedSwars);
    expect(swars).toHaveLength(2);
    expect(swars.every(swar => ['Sa', 'Re', 'Ma', 'Pa', 'Dha'].includes(swar))).toBe(true);
    const press = swar => page.locator('.ear-keypad').getByRole('button', { name: swar, exact: true }).click();
    await press(swars[0]);
    await press(swars[0]);
    await page.getByRole('button', { name: 'Undo last swar' }).click();
    await press(swars[1]);
    await page.getByRole('button', { name: 'Check answer' }).click();
    await expect(page.locator('.ear-feedback')).toHaveText('2/2 correct · ' + swars.join(' '));
    await expect(page.getByRole('button', { name: 'Play answer' })).toBeVisible();
    await page.getByRole('button', { name: 'Next phrase' }).click();
    await expect(page.locator('.ear-feedback')).toBeEmpty();
    await page.getByRole('button', { name: 'Basic Sargam' }).click();
    expect(await page.evaluate(() => window.robotUI.earPractice.run)).toBeNull();
    await expect(page.locator('#exercise-list')).toBeVisible();
    await ear.click();
    await expect(page.getByLabel('Note set')).toHaveValue('durga');
    await expect(page.locator('.ear-slot')).toHaveCount(2);
});
