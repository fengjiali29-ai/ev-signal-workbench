import { expect, test } from '@playwright/test'

test.describe('EV Signal Workbench E2E', () => {
  test('loads built-in EV waveform, switches to 100K benchmark, and verifies LTTB & QA tabs', async ({
    page,
  }) => {
    await page.goto('/')

    await expect(page.getByRole('heading', { name: 'EV Signal Workbench' })).toBeVisible()
    await expect(page.getByTestId('timeseries-chart')).toBeVisible()

    // Switch to 100K synthetic benchmark preset
    await page.locator('#preset-synthetic-100k').click()
    await expect(page.getByTestId('kpi-points')).toHaveText('1,500')
    await expect(page.getByTestId('kpi-qa-status')).toHaveText('PASS')

    // Switch secondary tabs
    await page.locator('#tab-distribution').click()
    await expect(page.getByTestId('histogram-chart')).toBeVisible()

    await page.locator('#tab-qa').click()
    await expect(page.getByTestId('qa-panel')).toBeVisible()
  })

  test('uploads a dirty CSV and reports QA warnings cleanly', async ({ page }) => {
    await page.goto('/')

    const dirtyCsv = [
      'Time,Voltage,Current',
      '0,3.80,10.0',
      '2,3.82,10.2',
      '1,NaN,10.5',
      '3,3.85',
      '4,3.86,10.6',
      '5,3.87,10.7',
    ].join('\n')

    await page.locator('#csv-file-input').setInputFiles({
      name: 'dirty-sensor-sample.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(dirtyCsv, 'utf-8'),
    })

    await page.locator('#tab-qa').click()
    await expect(page.getByTestId('qa-panel')).toContainText('缺失')
    const scoreText = await page.getByTestId('kpi-qa-score').textContent()
    expect(Number(scoreText)).toBeLessThan(85)
  })
})
