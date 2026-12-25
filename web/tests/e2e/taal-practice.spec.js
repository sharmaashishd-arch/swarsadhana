import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

test('Taal & Laya supports fractional notation, live audio and tab cleanup on mobile', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Taal & Laya', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Taal & Laya Practice' })).toBeVisible();
    await page.getByText('Practice settings', { exact: true }).click();
    await page.getByLabel('Taal', { exact: true }).selectOption('rupak');
    await page.getByLabel('Layakari', { exact: true }).selectOption('1/2');
    await expect(page.locator('[data-laya=page]')).toHaveText('1 / 2');
    await page.getByRole('button', { name: 'Next avartan' }).click();
    await expect(page.locator('[data-laya=grid] .laya-cell').first()).toContainText('↳ Dhi');
    await page.getByLabel('Taal', { exact: true }).selectOption('jhaptaal');
    await page.getByLabel('Layakari', { exact: true }).selectOption('custom');
    await page.getByLabel('Bol units').fill('3');
    await page.getByLabel('Matras', { exact: true }).fill('2');
    await page.getByLabel('Hand tempo (BPM)').first().fill('150');
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.locator('[data-laya=phase]')).toHaveText('Speak along');
    await expect(page.locator('[data-laya=bol]')).not.toHaveText('—');
    await expect(page.locator('[data-laya=active]')).toContainText('3/2');
    expect(await page.locator('body').evaluate(body => body.scrollWidth)).toBeLessThanOrEqual(375);
    await page.getByRole('button', { name: 'Ear Practice', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Taal & Laya Practice' })).toBeHidden();
    await page.getByRole('button', { name: 'Taal & Laya', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
    await expect(page.getByLabel('Taal', { exact: true })).toHaveValue('jhaptaal');
});
