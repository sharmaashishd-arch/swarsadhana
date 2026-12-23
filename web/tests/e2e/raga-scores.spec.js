import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const { exercise } = JSON.parse(readFileSync(
    new URL('../../../test/fixtures/raga_timeline.json', import.meta.url), 'utf8'));
test.use({ serviceWorkers: 'block' });

test('both bandishes expose Antara, Aalap and Taans in a single entry', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Raga Scores' }).click();
    for (const [title, firstPhrase, lastPhrase] of [
        ['Bhupali · Tum Hum Sang Jeena', 'Kari karoo', 'Antara ending'],
        ['Durga · Devi Bhajo', 'Himagana', 'Sharanagata'],
    ]) {
        await page.getByRole('heading', { name: title, exact: true }).click();
        await page.getByRole('button', { name: /^Antara · matra 9$/ }).click();
        await expect(page.locator('.swar-display')).toContainText(firstPhrase);
        await expect(page.locator('.swar-display')).toContainText(lastPhrase);
        await expect(page.getByRole('button', { name: 'Sing Along' })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Repeat After Teacher' })).toBeVisible();
        await page.getByRole('button', { name: /^Aalap · matra 9$/ }).click();
        await expect(page.locator('.swar-display')).toContainText('Aalap');
        await page.getByRole('button', { name: /^Taans? · matra 1$/ }).click();
        await expect(page.locator('.swar-display')).toContainText('Taan');
        await page.getByRole('button', { name: 'Back to Exercises' }).click();
    }
});

test('a JSON-only raga opens and runs both practice modes', async ({ page }) => {
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.route('**/assets/exercises/raga_scores.json', async route => {
        const response = await route.fetch();
        const pack = await response.json();
        pack.exercises.push(exercise);
        await route.fulfill({ response, json: pack });
    });
    await page.goto('/');
    await page.getByRole('button', { name: 'Raga Scores' }).click();
    await page.getByRole('heading', { name: exercise.title }).click();
    await page.getByRole('button', { name: 'Opening movement / Turn' }).click();
    await page.locator('#session-bpm-slider').fill('200');
    await expect(page.locator('.swar-display .swar')).toHaveCount(4);
    await page.evaluate(async () => {
        await window.robotUI.audioEngine.ctx.setSinkId({ type: 'none' });
        window.scoreTrace = { notes: [], tabla: [], phases: [], cursor: [] };
        const session = window.robotUI.robotSession;
        const onPhase = session.onStateChangeCallback;
        session.onStateChangeCallback = state => {
            window.scoreTrace.phases.push([state, performance.now()]);
            onPhase(state);
        };
        const player = window.robotUI.robotSession.robotPlayer;
        const play = player.swarSynth.playSwar.bind(player.swarSynth);
        player.swarSynth.playSwar = (...args) => {
            window.scoreTrace.notes.push(args);
            window.scoreTrace.cursor.push(document.querySelector('.beat-column.current .beat-num')?.textContent);
            return play(...args);
        };
        const bol = player.tabla.playBol.bind(player.tabla);
        player.tabla.playBol = (...args) => {
            window.scoreTrace.tabla.push(args);
            return bol(...args);
        };
    });
    await page.getByRole('button', { name: 'Start', exact: false }).last().click();
    await expect(page.locator('#session-status')).toContainText('Sing Along');
    const first = await page.evaluate(() => window.scoreTrace);
    expect(first.notes[0][0]).toBe('Ni.');
    expect(first.notes[0][2] - first.tabla[0][4]).toBeCloseTo(1.5, 4);
    expect(first.cursor[0]).toBe('6');
    await page.getByRole('button', { name: 'Stop' }).click();
    await expect(page.locator('.scope-chip.active')).toContainText('Turn');
    await expect(page.locator('#session-bpm-value')).toHaveText('200');
    await page.getByRole('button', { name: 'Repeat After Teacher' }).click();
    await page.getByRole('button', { name: 'Start', exact: false }).last().click();
    await expect.poll(async () => {
        expect(errors).toEqual([]);
        return page.locator('#session-status').textContent();
    }).toContain('Watch & Listen');
    await expect(page.locator('#session-status')).toContainText('Your turn!');
    const count = await page.evaluate(() => window.scoreTrace.notes.length);
    await expect.poll(() => page.evaluate(() => window.robotUI.robotSession.state)).toBe('response');
    await page.waitForTimeout(700);
    expect(await page.evaluate(() => window.scoreTrace.notes.length)).toBe(count);
    await page.getByRole('button', { name: 'Stop' }).click();
});
