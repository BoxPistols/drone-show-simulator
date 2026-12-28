import { expect, test } from '@playwright/test';

test.describe('Fleet operations', () => {
  test('search narrows the visible drone count', async ({ page }) => {
    await page.goto('/fleet');
    const counter = page.getByRole('status').first();
    await expect(counter).toContainText('660 / 660');

    await page.getByRole('searchbox').fill('AS-042');
    await expect(counter).toContainText('1 / 660');
  });

  test('clicking a drone opens the drawer with its id', async ({ page }) => {
    await page.goto('/fleet');
    await page
      .getByRole('option', { name: /AS-001|001/ })
      .first()
      .click();
    const drawer = page.getByRole('complementary', { name: /AS-/ });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('heading', { name: /AS-/ })).toBeVisible();
  });

  test('view-mode radio toggles between grid and table', async ({ page }) => {
    await page.goto('/fleet');
    await expect(page.getByRole('listbox', { name: /格子表示/ })).toBeVisible();

    await page.getByRole('radio', { name: '一覧' }).click();
    await expect(page.getByRole('table')).toBeVisible();
    await expect(page.getByRole('listbox', { name: /格子表示/ })).toBeHidden();
  });

  test('the grid is a single tab stop and moves with the arrow keys', async ({ page }) => {
    await page.goto('/fleet');
    await expect(page.locator('[role="option"][tabindex="0"]')).toHaveCount(1);
    await page.getByRole('option', { name: /^AS-001 / }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('option', { name: /^AS-002 / })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('complementary', { name: /AS-002/ })).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('complementary', { name: /AS-003/ })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('complementary')).toBeHidden();
    await expect(page.getByRole('option', { name: /^AS-003 / })).toBeFocused();
  });

  test('the search box uses the full width on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/fleet');
    const box = await page.getByRole('searchbox').boundingBox();
    expect(box!.width).toBeGreaterThan(300);
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
});
