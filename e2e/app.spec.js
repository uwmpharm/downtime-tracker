import { test, expect } from '@playwright/test';
import { mockNetwork, scan, UPC_TRULICITY, UPC_LISINOPRIL, TRULICITY } from './helpers.js';
import { readFile } from 'node:fs/promises';

// Most tests block the service worker so network mocks are deterministic;
// the offline-reload test below enables it.
test.use({ serviceWorkers: 'block' });

const history = (page) => page.getByRole('region', { name: 'Scan History' }).or(page.locator('section[aria-labelledby="history-title"]'));
const status = (page) => page.getByRole('status');

test('offline drug list names scans with no network', async ({ page, context }) => {
  const net = await mockNetwork(context);
  await page.goto('/');
  await expect(page.getByText(/Offline drug list: 1 packages/)).toBeVisible();
  await expect(page.getByText(/FDA data from Dec 8, 2026/)).toBeVisible(); // calendar day, not shifted by time zone
  expect(net.calls.snapshot).toBe(1);

  await context.setOffline(true);
  await expect(status(page)).toContainText('Local mode: offline');
  await scan(page, UPC_TRULICITY);
  const item = history(page).getByRole('listitem').first();
  await expect(item.getByRole('textbox', { name: 'Drug name' })).toHaveValue('Trulicity');
  await expect(item).toContainText('From offline drug list');
  await expect(item).toContainText('4 syringes (0.5 mL each) per package');
  expect(net.calls.ndc).toBe(0);
});

test('connected mode looks up drugs missing from the offline list', async ({ page, context }) => {
  const net = await mockNetwork(context);
  await page.goto('/');
  await expect(page.getByText(/Offline drug list: 1 packages/)).toBeVisible();
  await scan(page, UPC_LISINOPRIL, { qty: 3 });
  const item = history(page).getByRole('listitem').first();
  await expect(item).toContainText('From FDA NDC Directory');
  await expect(item.getByRole('textbox', { name: 'Drug name' })).toHaveValue('Lisinopril');
  await expect(page.locator('section[aria-labelledby="summary-title"]')).toContainText('300 tablets');
  expect(net.calls.ndc).toBeGreaterThan(0);
});

test('scans made while the service is unreachable are looked up once it returns', async ({ page, context }) => {
  const net = await mockNetwork(context, { snapshotProducts: [TRULICITY] });
  net.blocked = true;
  await page.clock.install();
  await page.goto('/');
  await expect(status(page)).toContainText('can’t be reached');
  await scan(page, UPC_LISINOPRIL);
  await expect(history(page)).toContainText('FDA lookup waiting for connection');

  net.blocked = false;
  await page.clock.runFor(61_000);
  await expect(status(page)).toContainText('Connected mode');
  await expect(history(page).getByRole('textbox', { name: 'Drug name' }).first()).toHaveValue('Lisinopril');
});

test('scanning: Pulled From is kept, Tab records only with text', async ({ page, context }) => {
  await mockNetwork(context);
  await page.goto('/');
  await page.getByLabel('Pulled From', { exact: true }).selectOption('WMS');
  const box = page.getByLabel('Scan Barcode');
  await box.fill(UPC_TRULICITY);
  await box.press('Tab');
  await expect(history(page).getByRole('listitem')).toHaveCount(1);
  await expect(box).toBeFocused();
  await expect(page.getByLabel('Pulled From', { exact: true })).toHaveValue('WMS');

  await box.press('Tab'); // empty field: focus moves on
  await expect(box).not.toBeFocused();
  await expect(history(page).getByRole('listitem')).toHaveCount(1);
});

test('delete uses a native dialog that starts on Cancel and closes with Esc', async ({ page, context }) => {
  await mockNetwork(context);
  await page.goto('/');
  await scan(page, UPC_TRULICITY);
  await history(page).getByRole('button', { name: /Delete scan/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete scan?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(history(page).getByRole('listitem')).toHaveCount(1);

  await history(page).getByRole('button', { name: /Delete scan/ }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(history(page).getByRole('listitem')).toHaveCount(0);
});

test('handoff: unexported warning, safe CSV export, backup and restore', async ({ page, context, browser }) => {
  await mockNetwork(context);
  await page.goto('/');
  await scan(page, UPC_TRULICITY, { qty: 2 });
  await expect(page.getByText('1 scan not exported yet.')).toBeVisible();
  await history(page).getByRole('textbox', { name: 'Drug name' }).fill('=Trulicity');

  const csvDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export' }).click();
  const csv = await readFile(await (await csvDownload).path(), 'utf8');
  expect(csv).toContain(`"'=Trulicity"`);
  expect(csv).toContain('"8 syringes (0.5 mL each)"');
  await page.getByRole('dialog', { name: 'Next steps' }).getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByText(/not exported yet/)).toBeHidden();

  const backupDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Save Backup' }).click();
  const backupPath = await (await backupDownload).path();

  // Another computer: a fresh browser profile.
  const other = await browser.newContext({ serviceWorkers: 'block' });
  await mockNetwork(other);
  const page2 = await other.newPage();
  await page2.goto('/');
  await page2.locator('input[type=file]').setInputFiles(backupPath);
  await expect(page2.getByText('Restored 1 scan from the backup.')).toBeVisible();
  await expect(history(page2).getByRole('textbox', { name: 'Drug name' })).toHaveValue('=Trulicity');
  await other.close();
});

test('scans saved by the previous version are kept (v1 data migrates)', async ({ page, context }) => {
  await mockNetwork(context);
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('dt.scans', JSON.stringify([{ id: 1.23, barcode: '300021433802', ndc: '0002-1433-80', ndc11: '00002143380', drugName: 'Old scan', qty: 1, pulledFrom: 'SMS', pharmacy: 'Harborview', timestamp: '2026-12-11T10:00:00.000Z', displayTime: '10:00', lookup: 'local', warnings: [] }]));
    }
  });
  await page.goto('/');
  await expect(history(page).getByRole('textbox', { name: 'Drug name' })).toHaveValue('Old scan');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dt.scans')));
  expect(saved.version).toBe(2);
});

test.describe('offline app', () => {
  test.use({ serviceWorkers: 'allow' });
  test('opens with no network after the first visit, with scans kept', async ({ page, context }) => {
    await mockNetwork(context);
    await page.goto('/');
    await page.evaluate(() => navigator.serviceWorker.ready);
    await scan(page, UPC_TRULICITY);
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Pharmacy Downtime Tracker' })).toBeVisible();
    await expect(history(page).getByRole('listitem')).toHaveCount(1);
  });

  test('a week later with no network, the saved drug list still names scans', async ({ context }) => {
    const net = await mockNetwork(context);
    const first = await context.newPage();
    await first.goto('/');
    await first.evaluate(() => navigator.serviceWorker.ready);
    await expect(first.getByText(/Offline drug list: 1 packages/)).toBeVisible();
    await first.close();

    // A week later, offline: open the app fresh.
    await context.setOffline(true);
    const later = await context.newPage();
    await later.clock.install({ time: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) });
    await later.goto('/');
    await expect(later.getByRole('status')).toContainText('Local mode: offline');
    await expect(later.getByText(/Offline drug list: 1 packages/)).toBeVisible();
    await scan(later, UPC_TRULICITY);
    await expect(history(later).getByRole('textbox', { name: 'Drug name' })).toHaveValue('Trulicity');
    expect(net.calls.snapshot).toBe(1); // downloaded once, never again
  });
});
