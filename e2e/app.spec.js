import { test, expect } from '@playwright/test';
import { mockNetwork, scan, choose, UPC_TRULICITY, UPC_LISINOPRIL, TRULICITY, LISINOPRIL } from './helpers.js';
import { readFile } from 'node:fs/promises';

// Most tests block the service worker so network mocks are deterministic;
// the offline tests at the end enable it.
test.use({ serviceWorkers: 'block' });

const history = (page) => page.getByRole('main').getByRole('list');
const summary = (page) => page.getByRole('complementary', { name: 'Summary and settings' });
const drugNames = (page) => history(page).getByRole('textbox', { name: 'Drug name' });

test('offline drug list names scans with no network', async ({ page, context }) => {
  const net = await mockNetwork(context);
  await page.goto('/');
  await expect(page.getByText(/Offline list: 1 package \(FDA Dec 8, 2026\)/)).toBeVisible(); // calendar day, not shifted by time zone
  expect(net.calls.snapshot).toBe(1);

  await context.setOffline(true);
  await expect(page.getByText(/^Local mode: offline/)).toBeVisible();
  await scan(page, UPC_TRULICITY);
  const item = history(page).getByRole('listitem').first();
  await expect(item.getByRole('textbox', { name: 'Drug name' })).toHaveValue('Trulicity');
  await expect(item).not.toContainText('From offline drug list'); // source isn't shown once named
  await expect(page.getByRole('main').getByText(/^Recorded: Trulicity · 1 syringe · From SMS · Harborview Medical Center/)).toBeVisible(); // follows the lookup
  await expect(item).toContainText('4 syringes (0.5 mL each) per package');
  expect(net.calls.ndc).toBe(0);
});

test('connected mode looks up drugs missing from the offline list', async ({ page, context }) => {
  const net = await mockNetwork(context);
  await page.goto('/');
  await expect(page.getByText(/Offline list: 1 package/)).toBeVisible();
  await scan(page, UPC_LISINOPRIL, { qty: 3 });
  const item = history(page).getByRole('listitem').first();
  await expect(item).not.toContainText('FDA lookup waiting');
  await expect(item.getByRole('textbox', { name: 'Drug name' })).toHaveValue('Lisinopril');
  await page.getByRole('tab', { name: /By medication/ }).click();
  await expect(page.getByRole('row', { name: /Lisinopril/ })).toContainText('3 tablets');
  await expect(page.getByRole('row', { name: /Lisinopril/ })).toContainText('100 per package');
  expect(net.calls.ndc).toBeGreaterThan(0);
});

test('scans made while the service is unreachable are looked up once it returns', async ({ page, context }) => {
  const net = await mockNetwork(context, { snapshotProducts: [TRULICITY] });
  net.blocked = true;
  await page.clock.install();
  await page.goto('/');
  await expect(page.getByText(/can’t be reached/)).toBeVisible();
  await scan(page, UPC_LISINOPRIL);
  await expect(history(page)).toContainText('FDA lookup waiting for connection');

  net.blocked = false;
  await page.clock.runFor(61_000);
  await expect(page.getByText(/^Connected:/)).toBeVisible();
  await expect(drugNames(page).first()).toHaveValue('Lisinopril');
});

test('scanning: Pulled From is kept, Tab records only with text', async ({ page, context }) => {
  await mockNetwork(context);
  await page.goto('/');
  await choose(page, 'Pulled from', 'WMS');
  const box = page.getByRole('textbox', { name: 'Scan barcode' });
  await box.fill(UPC_TRULICITY);
  await box.press('Tab');
  await expect(history(page).getByRole('listitem')).toHaveCount(1);
  await expect(box).toBeFocused();
  await expect(page.getByRole('combobox', { name: 'Pulled from', exact: true })).toContainText('WMS');
  await expect(history(page).getByRole('combobox', { name: 'Pulled from for this scan' })).toContainText('WMS');

  await box.press('Tab'); // empty field: focus moves on
  await expect(box).not.toBeFocused();
  await expect(history(page).getByRole('listitem')).toHaveCount(1);
});

test('campus choice is remembered, shown by the title and saved with each scan', async ({ page, context }) => {
  await mockNetwork(context);
  await page.goto('/');
  await choose(page, 'Pharmacy', 'UW Medical Center – Montlake');
  await expect(page.getByRole('heading', { name: 'Pharmacy Downtime Dispense Tracker' }).locator('xpath=..').getByText('UW Medical Center – Montlake')).toBeVisible();
  await scan(page, UPC_TRULICITY);
  await expect(history(page).getByRole('listitem').first()).not.toContainText('Montlake'); // not repeated on each scan
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dt.scans')).scans[0]);
  expect(saved.pharmacy).toBe('Montlake'); // still recorded and exported
  await page.reload();
  await expect(page.getByRole('combobox', { name: 'Pharmacy' })).toContainText('UW Medical Center – Montlake');
});

test('by medication: one row per drug, search, and jump to a drug\u2019s scans', async ({ page, context }) => {
  await mockNetwork(context, { snapshotProducts: [TRULICITY, LISINOPRIL] });
  await page.goto('/');
  await expect(page.getByText(/Offline list: 2 packages/)).toBeVisible();
  await scan(page, UPC_TRULICITY, { qty: 2 });
  await scan(page, UPC_LISINOPRIL);
  await scan(page, UPC_TRULICITY);
  await expect(drugNames(page)).toHaveCount(3);

  await page.getByRole('tab', { name: /By medication/ }).click();
  const table = page.getByRole('table');
  await expect(table.getByRole('row')).toHaveCount(3); // header + 2 drugs
  await expect(table.getByRole('row', { name: /Trulicity/ })).toContainText('3 syringes');

  const search = page.getByRole('searchbox', { name: 'Search scans' });
  await search.fill('0002-1433');
  await expect(table.getByRole('row')).toHaveCount(2);
  await expect(page.getByRole('tab', { name: /By medication/ })).toContainText('1 of 2');
  await search.fill('');

  await table.getByRole('button', { name: 'Lisinopril' }).click();
  await expect(page.getByRole('tab', { name: /^Scans/ })).toHaveAttribute('aria-selected', 'true');
  await expect(drugNames(page)).toHaveCount(1);
  await expect(drugNames(page)).toHaveValue('Lisinopril');

  // A new scan clears the search so it's never hidden.
  await scan(page, UPC_TRULICITY);
  await expect(search).toHaveValue('');
  await expect(drugNames(page)).toHaveCount(4);
});

test('delete asks first, starts on Cancel and closes with Esc', async ({ page, context }) => {
  await mockNetwork(context);
  await page.goto('/');
  await scan(page, UPC_TRULICITY);
  await history(page).getByRole('button', { name: /Delete scan/ }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Delete scan?' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(history(page).getByRole('listitem')).toHaveCount(1);

  await history(page).getByRole('button', { name: /Delete scan/ }).click();
  await dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { name: 'No scans recorded yet' })).toBeVisible();
});

test('handoff: unexported warning, safe CSV export, backup and restore', async ({ page, context, browser }) => {
  await mockNetwork(context);
  await page.goto('/');
  await scan(page, UPC_TRULICITY, { qty: 2 });
  await expect(page.getByText(/1 scan not exported yet/)).toBeVisible();
  await drugNames(page).fill('=Trulicity');

  const csvDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  const csv = await readFile(await (await csvDownload).path(), 'utf8');
  expect(csv).toContain(`"'=Trulicity"`);
  expect(csv).toContain('"\'=Trulicity","2","syringe"');
  await page.getByRole('dialog', { name: 'Next steps' }).getByRole('button', { name: 'Got it' }).click();
  await expect(page.getByText(/not exported yet/)).toBeHidden();

  await summary(page).getByRole('button', { name: 'Backup' }).click();
  const backupDownload = page.waitForEvent('download');
  await summary(page).getByRole('button', { name: 'Save backup' }).click();
  const download = await backupDownload;
  expect(download.suggestedFilename()).toMatch(/^downtime_backup_Harborview_\d{4}-\d{2}-\d{2}\.json$/);
  const backupPath = test.info().outputPath(download.suggestedFilename());
  await download.saveAs(backupPath);

  // Another computer: a fresh browser profile.
  const other = await browser.newContext({ serviceWorkers: 'block', timezoneId: 'America/Los_Angeles' });
  await mockNetwork(other);
  const page2 = await other.newPage();
  await page2.goto('/');
  await summary(page2).getByRole('button', { name: 'Backup' }).click();
  await page2.locator('input[type=file]').setInputFiles(backupPath);
  await expect(page2.getByRole('main').getByText('Restored 1 scan from the backup.')).toBeVisible();
  await expect(drugNames(page2)).toHaveValue('=Trulicity');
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
  await expect(drugNames(page)).toHaveValue('Old scan');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('dt.scans')));
  expect(saved.version).toBe(3);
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
    await expect(page.getByRole('heading', { name: 'Pharmacy Downtime Dispense Tracker' })).toBeVisible();
    await expect(history(page).getByRole('listitem')).toHaveCount(1);
  });

  test('a week later with no network, the saved drug list still names scans', async ({ context }) => {
    const net = await mockNetwork(context);
    const first = await context.newPage();
    await first.goto('/');
    await first.evaluate(() => navigator.serviceWorker.ready);
    await expect(first.getByText(/Offline list: 1 package/)).toBeVisible();
    await first.close();

    // A week later, offline: open the app fresh.
    await context.setOffline(true);
    const later = await context.newPage();
    await later.clock.install({ time: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000) });
    await later.goto('/');
    await expect(later.getByText(/^Local mode: offline/)).toBeVisible();
    await expect(later.getByText(/Offline list: 1 package/)).toBeVisible();
    await scan(later, UPC_TRULICITY);
    await expect(drugNames(later)).toHaveValue('Trulicity');
    expect(net.calls.snapshot).toBe(1); // downloaded once, never again
  });
});
