import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test.describe('Show page keyboard shortcuts', () => {
  test('? opens the keyboard hints dialog and Esc closes it', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('toolbar', { name: '再生コントロール' })).toBeVisible();

    await page.keyboard.press('?');
    const dialog = page.getByRole('dialog', { name: '操作の一覧' });
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });

  test('T toggles the tweaks panel', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('toolbar', { name: '再生コントロール' })).toBeVisible();

    const panel = page.locator('#tweaks-panel');
    await expect(panel).not.toHaveClass(/open/);

    await page.keyboard.press('t');
    await expect(panel).toHaveClass(/open/);

    await page.keyboard.press('Escape');
    await expect(panel).not.toHaveClass(/open/);
  });

  test('settings button opens the tweaks panel and the lite toggle persists', async ({ page }) => {
    await page.goto('/');
    const panel = page.locator('#tweaks-panel');
    await page.getByRole('button', { name: /演出設定/ }).click();
    await expect(panel).toHaveClass(/open/);

    const lite = page.getByRole('switch', { name: /軽量モード/ });
    await expect(lite).toHaveAttribute('aria-checked', 'false');
    await lite.click();
    await expect(lite).toHaveAttribute('aria-checked', 'true');
    // 保存は描画後の effect で行われるので、書き込みを待ってから再読み込みする
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('astra-flock-prefs') ?? ''))
      .toContain('"lite":true');

    await page.reload();
    await page.getByRole('button', { name: /演出設定/ }).click();
    await expect(page.getByRole('switch', { name: /軽量モード/ })).toHaveAttribute(
      'aria-checked',
      'true'
    );
  });

  test('Space switches the play button between 一時停止 and 再生', async ({ page }) => {
    await page.goto('/');
    const pause = page.getByRole('button', { name: '一時停止 (Space)' });
    await expect(pause).toBeVisible();
    await page.keyboard.press(' ');
    await expect(pause).toHaveCount(0);
    await page.keyboard.press(' ');
    await expect(pause).toBeVisible();
  });

  test('the skip link goes past the menu, straight to the controls', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('toolbar', { name: '再生コントロール' })).toBeVisible();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: '操作欄へスキップ' })).toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: /前の演目/ })).toBeFocused();
    // 押すだけのボタンの上では、矢印は演目の移動に使える
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('button', { name: /演目を選ぶ/ })).toContainText('2/9');
  });

  test('C cycles camera modes and the view pill offers a way back', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('toolbar', { name: '再生コントロール' })).toBeVisible();
    await expect(page.locator('.view-pill')).toHaveCount(0);

    await page.keyboard.press('c');
    const pill = page.locator('.view-pill');
    await expect(pill).toContainText('機体目線');
    await expect(pill).toContainText(/AS-\d{3}/);

    await page.getByRole('button', { name: '観客席に戻る' }).click();
    await expect(pill).toHaveCount(0);

    // 観客席 → 機体 → 一周 → 観客席。機体の操作は機体目線のときだけ出る
    await page.keyboard.press('c');
    await page.keyboard.press('c');
    await expect(page.getByRole('radio', { name: '一周' })).toBeChecked();
    await expect(pill).toHaveCount(0);
    await page.keyboard.press('c');
    await expect(page.getByRole('radio', { name: '観客席' })).toBeChecked();
  });

  test('V switches to another drone and M toggles the ambient music', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('toolbar', { name: '再生コントロール' })).toBeVisible();
    await page.keyboard.press('v');
    const pill = page.locator('.view-pill');
    const first = await pill.locator('.vp-id').textContent();
    await page.getByRole('button', { name: /別の機体の目線へ/ }).click();
    await expect(pill.locator('.vp-id')).not.toHaveText(first ?? '');

    await page.keyboard.press('m');
    await page.keyboard.press('t');
    const music = page.getByRole('switch', { name: 'アンビエント音楽' });
    await expect(music).toHaveAttribute('aria-checked', 'true');
    await music.click();
    await expect(music).toHaveAttribute('aria-checked', 'false');
  });

  test('controls fade out after 4 quiet seconds, and Tab brings them back', async ({ page }) => {
    await page.goto('/');
    const stage = page.locator('.show-page');
    await expect(stage).toHaveAttribute('data-hud', 'idle', { timeout: 20_000 });
    // 消えていても DOM には残り、キーボードで届く
    await page.getByRole('button', { name: /一時停止/ }).focus();
    await expect(stage).toHaveAttribute('data-hud', 'shown');
    // 部品にフォーカスがある Space は、その部品だけが受ける（二重に切り替わらない）
    await page.keyboard.press(' ');
    await expect(page.getByRole('button', { name: '再生 (Space)' })).toBeVisible();
  });

  test('横向きの小さい携帯でも、演目名を押して好きな演目へ移れる', async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    await page.goto('/?f=0');
    const pick = page.getByRole('button', { name: /演目を選ぶ/ });
    await expect(pick).toContainText('球体');
    await pick.click();
    const list = page.getByRole('menu', { name: '演目の一覧' });
    await expect(list.getByRole('menuitemradio')).toHaveCount(9);
    const axe = await new AxeBuilder({ page })
      .include('.show-bar')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(axe.violations).toEqual([]);
    await list.getByRole('menuitemradio', { name: /銀河/ }).click();
    await expect(list).toBeHidden();
    await expect(pick).toContainText('銀河');
    await expect(pick).toContainText('9/9');
  });

  test('H hides and shows the controls', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('toolbar', { name: '再生コントロール' })).toBeVisible();
    const stage = page.locator('.show-page');
    await page.keyboard.press('h');
    await expect(stage).toHaveAttribute('data-hud', 'off');
    await page.keyboard.press('h');
    await expect(stage).toHaveAttribute('data-hud', 'shown');
  });

  test('the dark stage style does not follow to the other pages', async ({ page }) => {
    await page.goto('/fleet');
    const look = () =>
      page.evaluate(() => {
        const s = getComputedStyle(document.body);
        return [s.backgroundColor, s.color, s.fontFamily, s.fontSize].join(' / ');
      });
    const direct = await look();
    await page.goto('/');
    await expect(page.getByRole('toolbar', { name: '再生コントロール' })).toBeVisible();
    await page.getByRole('link', { name: '機体' }).click();
    await expect(page).toHaveURL(/\/fleet/);
    await expect.poll(look).toBe(direct);
  });
});
