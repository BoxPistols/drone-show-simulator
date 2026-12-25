import { expect, test } from '@playwright/test';

const html = 'html';

test.describe('明暗の切り替え', () => {
  test('はじめは端末の設定に合わせ、選んだ明暗は開き直しても残る', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/fleet');
    await expect(page.locator(html)).toHaveAttribute('data-theme', 'light');

    await page.getByRole('button', { name: /画面の明るさ/ }).click();
    await page.getByRole('menuitemradio', { name: '暗い' }).click();
    await expect(page.locator(html)).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#282a2b');

    await page.reload();
    await expect(page.locator(html)).toHaveAttribute('data-theme', 'dark');
  });

  test('逆の色が一瞬も出ないよう、本体の JS を待たずに明暗を決める', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    // 本体の JS を止めたまま、最初の画面（読み込み中の印）だけを見る
    await page.route('**/assets/*.js', () => {});
    await page.goto('/schedule', { waitUntil: 'commit' });
    await expect(page.locator('.boot-dot')).toBeVisible();
    await expect(page.locator(html)).toHaveAttribute('data-theme', 'dark');
    const background = await page
      .locator(html)
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(background).toBe('rgb(31, 33, 34)');
  });

  test('観賞ページは、明るい表示を選んでいても暗いまま', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(page.locator(html)).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('link', { name: /機体/ }).first().click();
    await expect(page.locator(html)).toHaveAttribute('data-theme', 'light');
  });
});
