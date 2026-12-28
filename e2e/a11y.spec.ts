import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const ROUTES = [
  { path: '/', label: 'Show', anchor: { role: 'toolbar' as const, name: '再生コントロール' } },
  { path: '/fleet', label: 'Fleet', anchor: { role: 'heading' as const, name: '機体管理' } },
  {
    path: '/choreography',
    label: 'Choreography',
    anchor: { role: 'heading' as const, name: '振付エディタ' },
  },
  {
    path: '/schedule',
    label: 'Schedule',
    anchor: { role: 'heading' as const, name: '運航スケジュール' },
  },
  {
    path: '/this-route-does-not-exist',
    label: '404',
    anchor: { role: 'heading' as const, name: '見つかりません' },
  },
] as const;

/**
 * Rules excluded from the gate (still scanned, still printed to the console, but don't fail the build).
 *   - region: parts of the show overlay aren't wrapped in landmarks
 */
const ALLOWED_DEBT = new Set<string>(['region']);

const CASES = ROUTES.flatMap((route) =>
  (['light', 'dark'] as const).map((colorScheme) => ({ ...route, colorScheme }))
);

for (const route of CASES) {
  test(`${route.label} (${route.colorScheme}) has no critical a11y violations (axe)`, async ({
    page,
  }) => {
    test.slow(route.path === '/fleet', '660 マスの対比を 1 つずつ計算するので時間がかかる');
    await page.emulateMedia({ colorScheme: route.colorScheme });
    await page.goto(route.path);
    await expect(page.getByRole(route.anchor.role, { name: route.anchor.name })).toBeVisible();

    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .exclude('#canvas-root canvas')
      .analyze();

    // color-contrast の深刻度は serious なので、critical だけを止めると素通りする
    const blocking = results.violations.filter(
      (v) => (v.impact === 'critical' || v.impact === 'serious') && !ALLOWED_DEBT.has(v.id)
    );
    const warnings = results.violations.filter((v) => ALLOWED_DEBT.has(v.id));

    if (warnings.length > 0) {
      console.warn(
        `${route.label}: ${String(warnings.length)} non-blocking a11y warnings (${warnings.map((w) => w.id).join(', ')})`
      );
    }
    if (blocking.length > 0) {
      console.error(JSON.stringify(blocking, null, 2));
    }
    expect(blocking).toEqual([]);
  });
}
