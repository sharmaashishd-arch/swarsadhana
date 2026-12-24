import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({ serviceWorkers: 'block' });

function toneWav() {
    const sampleRate = 12000;
    const dataSize = 2 * sampleRate * 2;
    const wav = Buffer.alloc(44 + dataSize);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(sampleRate, 24);
    wav.writeUInt32LE(2 * sampleRate, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(dataSize, 40);
    for (let i = 0; i < 2 * sampleRate; i++) {
        wav.writeInt16LE(Math.round(8000 * Math.sin(i * 2 * Math.PI * 220 / sampleRate)), 44 + 2 * i);
    }
    return wav;
}

test('decomposes a local recording and exports an edited score on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Song Decomposer' }).click();
    await expect(page.getByRole('heading', { name: 'Song Decomposer' })).toBeVisible();
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(375);
    const uploads = [];
    page.on('request', request => { if (request.method() !== 'GET') uploads.push(request.url()); });
    await page.getByLabel('Recording', { exact: true }).setInputFiles({
        name: 'reference.wav', mimeType: 'audio/wav', buffer: toneWav(),
    });
    await page.getByRole('button', { name: 'Analyze recording' }).click();
    await expect(page.locator('#notes')).toContainText('Sa');
    const sa = page.getByLabel('Sa (Hz)', { exact: true });
    await sa.fill('196');
    await expect(page.locator('#notes')).toContainText('Re');
    await page.getByRole('combobox', { name: 'Taal', exact: true }).selectOption('teentaal');
    await page.getByLabel('BPM', { exact: true }).fill('120');
    await page.getByLabel('Sam (seconds)', { exact: true }).fill('1');
    const downloaded = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download notation' }).click();
    const file = await downloaded;
    expect(await readFile(await file.path(), 'utf8')).toContain('120 BPM; Sam at 1 s');
    expect(uploads).toEqual([]);
});
