import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test.describe('運航スケジュール', () => {
  test('予定を足すとカレンダーに出て、開き直しても残る', async ({ page }) => {
    await page.goto('/schedule');
    await page.getByRole('button', { name: '予定を追加', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '予定を追加' });
    await dialog.getByLabel('名前').fill('港の夜');
    // 変換を確定する Enter と取り違えないよう、Enter だけでは保存しない
    await page.keyboard.press('Enter');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Control+Enter');
    await expect(dialog).toBeHidden();
    await expect(page.getByRole('gridcell', { name: /本番 港の夜/ })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('gridcell', { name: /本番 港の夜/ })).toBeVisible();
  });

  test('矢印で日を動かすと、月の見出しも一緒に変わる', async ({ page }) => {
    await page.goto('/schedule?date=2026-04-28');
    await expect(page.getByRole('heading', { name: '2026年 4月' })).toBeVisible();
    await page.getByRole('gridcell', { name: /4月28日/ }).focus();
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('heading', { name: '2026年 5月' })).toBeVisible();
    await expect(page.getByRole('gridcell', { name: /5月5日/ })).toBeFocused();
  });

  test('CSV は Excel で文字化けしない形で保存できる', async ({ page }) => {
    await page.goto('/schedule');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: 'CSV で保存' }).click();
    const text = await readFile(await (await download).path(), 'utf8');
    expect(text.startsWith('\uFEFF日付,開始,')).toBe(true);
    expect(text).toContain('東京湾の星座');
  });

  test('携帯では、カレンダーと予定の中身を 1 本で送れる', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/schedule');
    const grid = await page.getByRole('grid', { name: '日付グリッド' }).boundingBox();
    expect(grid!.height).toBeGreaterThan(250);
    const button = page.getByRole('button', { name: '招集の文面をコピー' });
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    // 横にはみ出さない
    const wide = await page.locator('main').evaluate((el) => el.scrollWidth > el.clientWidth);
    expect(wide).toBe(false);
  });

  test('整備に入れた機体は、運航と振付の飛ばせる数からも同じだけ減る', async ({ page }) => {
    // 次の予定が整備の日だと、機体の数が出ない。日によって結果が変わらないよう、今日を決めておく
    await page.clock.setFixedTime('2026-04-19T10:00:00+09:00');
    await page.goto('/schedule?date=2026-04-25');
    const ready = page.locator('.sc-ready');
    await expect(ready).toContainText('機体 650 / 660');

    // AS-001 は、見本のデータで稼働中の機体
    await page.goto('/fleet?id=AS-001');
    await page.getByRole('button', { name: '整備に入れる' }).click();
    await page.goto('/schedule?date=2026-04-25');
    await expect(ready).toContainText('機体 649 / 660');
    await page.goto('/choreography');
    await expect(page.locator('.ch-note').filter({ hasText: '飛ばせる' })).toContainText(
      '飛ばせる 649'
    );
  });
});
