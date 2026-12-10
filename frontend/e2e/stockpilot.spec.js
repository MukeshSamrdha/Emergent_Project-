import { test, expect } from '@playwright/test';

test.describe('StockPilot Full-Stack E2E Workflows', () => {
  test('1. Complete business registration and onboarding flow', async ({ page }) => {
    const uniqueSuffix = Date.now();
    await page.goto('/register');

    await page.fill('#organizationName', `Playwright Supply ${uniqueSuffix}`);
    await page.fill('#firstName', 'Test');
    await page.fill('#lastName', 'Owner');
    await page.fill('#email', `pw_${uniqueSuffix}@example.com`);
    await page.fill('#password', 'StrongPass@2026!');
    await page.click('button[type="submit"]');

    await expect(page).toHaveURL(/\/onboarding/);
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Business Operations Dashboard')).toBeVisible();
  });

  test('2. Order creation, AI assistant PO proposal, Approval Centre execution, and Invoice viewing', async ({ page }) => {
    // Sign in using seeded Apex Owner quick button
    await page.goto('/login');
    await page.getByRole('button', { name: 'Apex Electricals Owner' }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText('Business Operations Dashboard')).toBeVisible();

    // Create a structured order via /orders
    await page.goto('/orders');
    await expect(page.getByText('ORD-2026-00001')).toBeVisible();
    await page.getByRole('button', { name: 'Create Order' }).click();
    await page.locator('.sp-modal button[type="submit"]').click();
    await expect(page).toHaveURL(/\/orders\/[0-9a-f]{24}/);
    await expect(page.getByText('Order Line Items')).toBeVisible();

    // Interact with AI Assistant -> generate PO draft requiring approval
    await page.goto('/ai-assistant');
    await page
      .getByRole('button', {
        name: 'Prepare a purchase order for products below their reorder threshold.',
      })
      .click();
    await expect(page.getByText(/Review \d+ Proposal\(s\) in Approval Centre/)).toBeVisible({
      timeout: 30000,
    });

    // Navigate to Approval Centre and approve the pending PO proposal
    await page.getByRole('link', { name: /Review \d+ Proposal\(s\) in Approval Centre/ }).click();
    await expect(page).toHaveURL(/\/approvals/);
    const approveBtn = page.getByRole('button', { name: 'Approve & Execute' }).first();
    await expect(approveBtn).toBeVisible();
    await approveBtn.click();
    await expect(page.getByText(/approved & executed/i)).toBeVisible();

    // Check Agent Activity Centre shows execution trace
    await page.goto('/agents/activity');
    await expect(page.getByText('Agent Activity Centre')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Tool Trace' }).first()).toBeVisible();

    // Check Invoices page displays real seeded invoices
    await page.goto('/finance/invoices');
    await expect(page.getByText(/INV-\d{4}-\d{5}/).first()).toBeVisible();
  });
});
