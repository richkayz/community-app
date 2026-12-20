import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

const backendRequire = createRequire(resolve(process.cwd(), '../backend/package.json'))
const dotenv = backendRequire('dotenv') as { config(options: { path: string; quiet: boolean }): void }
dotenv.config({ path: resolve(process.cwd(), '../backend/.env'), quiet: true })
const { Pool } = backendRequire('pg') as { Pool: new (options: { connectionString: string }) => { query(sql: string, values: string[]): Promise<unknown>; end(): Promise<void> } }

const testEmail = `communitylink-e2e-${randomUUID()}@example.test`
const opportunityApplicantEmail = `communitylink-opportunity-applicant-${randomUUID()}@example.test`
const originalPassword = 'E2e-only-password-8391!'
const changedPassword = 'Changed-e2e-password-2846!'
const seededTestPassword = process.env.COMMUNITYLINK_TEST_PASSWORD
let communityId: string | null = null
let opportunityId: string | null = null
let pool: InstanceType<typeof Pool>

test.beforeAll(() => {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('Backend DATABASE_URL is required for the local authentication browser test.')
  pool = new Pool({ connectionString })
})

test.afterAll(async () => {
  if (!pool) return
  if (communityId) {
    await pool.query('DELETE FROM "CommunityAnnouncement" WHERE "communityId" = $1', [communityId])
    await pool.query('DELETE FROM "CommunityInvitation" WHERE "communityId" = $1', [communityId])
    await pool.query('DELETE FROM "MembershipHistory" WHERE "communityId" = $1', [communityId])
    await pool.query('DELETE FROM "MembershipApplication" WHERE "communityId" = $1', [communityId])
    await pool.query('DELETE FROM "CommunityMembership" WHERE "communityId" = $1', [communityId])
    await pool.query('DELETE FROM "Community" WHERE id = $1', [communityId])
  }
  if (opportunityId) {
    await pool.query('DELETE FROM "OpportunityApplication" WHERE "opportunityId" = $1', [opportunityId])
    await pool.query('DELETE FROM "SavedOpportunity" WHERE "opportunityId" = $1', [opportunityId])
    await pool.query('DELETE FROM "Opportunity" WHERE id = $1', [opportunityId])
  }
  await pool.query('DELETE FROM "User" WHERE email = $1', [testEmail])
  await pool.query('DELETE FROM "User" WHERE email = $1', [opportunityApplicantEmail])
  await pool.end()
})

async function noBrowserTokenStorage(page: Page) {
  const values = await page.evaluate(() => ({ local: localStorage.length, session: sessionStorage.length }))
  expect(values).toEqual({ local: 0, session: 0 })
}

test('registration, login, session restore and refresh, account security, logout and recovery UI', async ({ page, context }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '[TEST DATA] Kampala Digital Skills Circle' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /\[TEST DATA\].*test listing/ }).first()).toBeVisible()
  await page.goto('/join')
  await page.getByLabel('Full name').fill('CommunityLink E2E Member')
  await page.getByLabel(/Email address/).fill(testEmail)
  await page.getByLabel(/Phone number/).fill('')
  await page.locator('input[name="new-password"]').fill(originalPassword)
  await page.locator('input[name="confirm-password"]').fill(originalPassword)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('status')).toContainText('account was created')
  await expect(page.getByRole('status')).toContainText('delivery is not configured')

  await page.goto('/login')
  await page.getByLabel('Email address or phone number').fill(testEmail)
  await page.locator('input[autocomplete="current-password"]').fill('incorrect-password')
  await page.getByRole('button', { name: 'Log In' }).click()
  await expect(page.getByRole('alert')).toContainText('incorrect')

  await page.locator('input[autocomplete="current-password"]').fill(originalPassword)
  await page.getByRole('button', { name: 'Log In' }).click()
  await expect(page).toHaveURL(/\/member\/home$/)
  await expect(page.getByRole('heading', { name: /Welcome back, CommunityLink/ })).toBeVisible()
  await expect(page.locator('.latest-item').filter({ hasText: /\[TEST DATA\].*test listing/ }).first()).toBeVisible()
  await expect(page.getByText('You have not joined a community yet. Explore communities to find a good fit.')).toBeVisible()
  await expect(page.getByText('No announcements have been shared in your communities yet.')).toBeVisible()
  for (const width of [375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `dashboard horizontal overflow at ${width}px`).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `test-results/dashboard-${width}.png`, fullPage: true })
  }
  await page.setViewportSize({ width: 1440, height: 1000 })
  await noBrowserTokenStorage(page)

  const sessionCookies = await context.cookies()
  const cookie = sessionCookies.find(({ name }) => name.toLowerCase().includes('access'))
  const refreshCookie = sessionCookies.find(({ name }) => name.toLowerCase().includes('refresh'))
  expect(refreshCookie?.path).toBe('/api/auth')
  expect(cookie).toBeTruthy()
  expect(cookie?.httpOnly).toBe(true)
  await page.reload()
  await expect(page).toHaveURL(/\/member\/home$/)
  await expect(page.getByText('CommunityLink E2E Member', { exact: true }).first()).toBeVisible()

  await context.clearCookies({ name: cookie!.name })
  const refreshUrlCookies = await context.cookies('http://127.0.0.1:4010/api/auth/refresh')
  expect(refreshUrlCookies.some(({ name }) => name === refreshCookie?.name)).toBe(true)
  const automaticRefreshStatuses: number[] = []
  const recordRefreshStatus = (response: { url(): string; status(): number }) => {
    if (response.url().endsWith('/api/auth/refresh')) automaticRefreshStatuses.push(response.status())
  }
  page.on('response', recordRefreshStatus)
  const refreshResponsePromise = page.waitForResponse((response) => response.url().endsWith('/api/auth/refresh'))
  await page.reload()
  const refreshResponse = await refreshResponsePromise
  await page.waitForTimeout(250)
  page.off('response', recordRefreshStatus)
  expect(automaticRefreshStatuses).toEqual([200])
  expect(refreshResponse.status(), await refreshResponse.text()).toBe(200)
  await expect(page).toHaveURL(/\/member\/home$/)
  await expect(page.getByText('CommunityLink E2E Member', { exact: true }).first()).toBeVisible()

  await page.goto('/member/communities')
  await expect(page.getByRole('heading', { name: 'Discover communities' })).toBeVisible()
  const communityName = `E2E Community ${randomUUID().slice(0, 8)}`
  await page.getByRole('link', { name: 'Create a community' }).first().click()
  await page.getByLabel('Community name').fill(communityName)
  await page.getByLabel('Description').fill('A real integration test community for frontend discovery and management.')
  const createResponsePromise = page.waitForResponse((response) => response.url().endsWith('/api/communities') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Create community' }).click()
  const createResponse = await createResponsePromise
  expect(createResponse.status()).toBe(201)
  communityId = (await createResponse.json()).data.id as string
  await expect(page.getByRole('heading', { name: communityName })).toBeVisible()
  await page.getByRole('link', { name: 'Community settings' }).click()
  await expect(page.getByRole('heading', { name: 'Manage community' })).toBeVisible()
  await page.getByLabel('Title').fill('E2E welcome')
  await page.getByLabel('Message').fill('This announcement was created through the authenticated CommunityLink interface.')
  await page.getByRole('button', { name: 'Publish announcement' }).click()
  await expect(page.getByRole('status')).toContainText('Announcement published')
  await page.goto(`/member/communities/${communityId}`)
  await expect(page.getByRole('heading', { name: 'E2E welcome' })).toBeVisible()
  for (const width of [375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
    await page.goto(`/member/communities/${communityId}`)
    await expect(page.getByRole('heading', { name: communityName })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `community detail horizontal overflow at ${width}px`).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `test-results/community-${width}.png`, fullPage: true })
  }

  await page.goto('/member/opportunities/new')
  const opportunityTitle = `Community designer ${randomUUID().slice(0, 8)}`
  await page.getByLabel('Opportunity title').fill(opportunityTitle)
  await page.getByLabel('Category').selectOption({ label: 'Employment and jobs' })
  await page.getByLabel('Organisation or provider').fill('CommunityLink E2E Studio')
  await page.getByLabel('Location').fill('Kampala')
  await page.getByLabel('Description').fill('Help a local team make trusted community services easier to use across Uganda.')
  const invalidOpportunityFields = await page.locator('.op-publish-form').evaluate((form) => Array.from(form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select')).filter((field) => !field.checkValidity()).map((field) => ({ label: field.closest('label')?.textContent?.trim(), name: field.name, type: field.type, value: field.value, message: field.validationMessage })))
  expect(invalidOpportunityFields, 'opportunity form should be valid before submission').toEqual([])
  const opportunityCreateResponse = page.waitForResponse((response) => response.url().endsWith('/api/opportunities') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Save draft' }).click()
  const opportunityCreated = await opportunityCreateResponse
  expect(opportunityCreated.status()).toBe(201)
  const createdOpportunityId = (await opportunityCreated.json() as { data: { id: string } }).data.id
  opportunityId = createdOpportunityId
  await expect(page.getByRole('heading', { name: 'Edit opportunity' })).toBeVisible()
  await page.getByRole('button', { name: 'Submit for review' }).click()
  await expect(page.getByRole('status')).toContainText('Submitted for review')
  await page.goto('/opportunities')
  await page.getByRole('textbox', { name: 'Search opportunities' }).fill(opportunityTitle)
  await expect(page.getByText('No opportunities match those filters')).toBeVisible()
  for (const width of [375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
    await page.goto('/opportunities')
    await expect(page.getByRole('heading', { name: 'Opportunities for what comes next.' })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `opportunity discovery horizontal overflow at ${width}px`).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `test-results/opportunities-${width}.png`, fullPage: true })
  }
  await pool.query('UPDATE "Opportunity" SET status = $1, "approvalStatus" = $2, "reviewedAt" = CURRENT_TIMESTAMP WHERE id = $3', ['OPEN', 'APPROVED', createdOpportunityId])

  const applicantContext = await context.browser()!.newContext()
  const applicantPage = await applicantContext.newPage()
  await applicantPage.goto('/join')
  await applicantPage.getByLabel('Full name').fill('CommunityLink E2E Applicant')
  await applicantPage.getByLabel(/Email address/).fill(opportunityApplicantEmail)
  await applicantPage.getByLabel(/Phone number/).fill('')
  await applicantPage.locator('input[name="new-password"]').fill(originalPassword)
  await applicantPage.locator('input[name="confirm-password"]').fill(originalPassword)
  await applicantPage.getByRole('button', { name: 'Create account' }).click()
  await expect(applicantPage.getByRole('status')).toContainText('account was created')
  await applicantPage.goto('/login')
  await applicantPage.getByLabel('Email address or phone number').fill(opportunityApplicantEmail)
  await applicantPage.locator('input[autocomplete="current-password"]').fill(originalPassword)
  await applicantPage.getByRole('button', { name: 'Log In' }).click()
  await expect(applicantPage).toHaveURL(/\/member\/home$/)
  await applicantPage.goto(`/opportunities/${createdOpportunityId}`)
  await applicantPage.getByRole('link', { name: 'Apply through CommunityLink' }).click()
  await applicantPage.getByLabel('Application message').fill('I have product design experience and would be glad to contribute to this team.')
  await applicantPage.getByRole('button', { name: 'Submit application' }).click()
  await expect(applicantPage).toHaveURL(/\/member\/applications$/)
  await expect(applicantPage.getByText('submitted', { exact: true })).toBeVisible()
  await page.goto('/member/opportunities/manage')
  await expect(page.getByRole('heading', { name: 'Your opportunities' })).toBeVisible()
  await page.getByRole('button', { name: 'Review applications' }).click()
  await page.getByRole('combobox', { name: 'Update application from CommunityLink E2E Applicant' }).selectOption('ACCEPTED')
  await expect(page.getByRole('status')).toContainText('Application status updated')
  await applicantPage.reload()
  await expect(applicantPage.getByText('accepted', { exact: true })).toBeVisible()
  await applicantContext.close()

  await page.goto('/member/settings')
  await page.locator('.change-password-form input[autocomplete="current-password"]').fill(originalPassword)
  await page.locator('.change-password-form input[autocomplete="new-password"]').nth(0).fill(changedPassword)
  await page.locator('.change-password-form input[autocomplete="new-password"]').nth(1).fill(changedPassword)
  await page.getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByRole('status')).toContainText('Password updated')

  for (const width of [375, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
    await page.goto('/member/home')
    await expect(page.getByRole('heading', { name: /Welcome back, CommunityLink/ })).toBeVisible()
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `member dashboard horizontal overflow at ${width}px`).toBeLessThanOrEqual(0)
    await page.screenshot({ path: `test-results/member-${width}.png`, fullPage: true })
  }

  const publicPage = await context.newPage()
  await publicPage.goto('/member/home')
  await expect(publicPage).toHaveURL(/\/member\/home$/)
  await expect(publicPage.getByText('CommunityLink E2E Member', { exact: true }).first()).toBeVisible()
  await publicPage.getByRole('button', { name: 'Sign out' }).click()
  await expect(publicPage).toHaveURL(/\/login$/)
  await publicPage.goto('/communities')
  await expect(publicPage.getByRole('heading', { name: 'Discover communities' })).toBeVisible()
  await publicPage.getByRole('textbox', { name: 'Search communities' }).fill(`No result ${randomUUID()}`)
  await expect(publicPage.getByRole('heading', { name: 'No communities found yet' })).toBeVisible()
  await publicPage.getByRole('textbox', { name: 'Search communities' }).fill(communityName)
  await expect(publicPage.getByRole('heading', { name: communityName })).toBeVisible()
  await publicPage.getByRole('article').filter({ hasText: communityName }).getByRole('link', { name: 'View community' }).click()
  await expect(publicPage.getByRole('heading', { name: communityName })).toBeVisible()
  await expect(publicPage.getByRole('link', { name: 'Sign in to apply' })).toBeVisible()
  await publicPage.goto('/member/home')
  await expect(publicPage).toHaveURL(/\/login$/)
  await publicPage.getByLabel('Email address or phone number').fill(testEmail)
  await publicPage.locator('input[autocomplete="current-password"]').fill(changedPassword)
  await publicPage.getByRole('button', { name: 'Log In' }).click()
  await expect(publicPage).toHaveURL(/\/member\/home$/)
  await publicPage.goto('/forgot-password')
  await publicPage.getByLabel('Email address or phone number').fill(testEmail)
  await publicPage.getByRole('button', { name: 'Request password reset' }).click()
  await expect(publicPage.getByRole('status')).toContainText('delivery provider is configured')
  await publicPage.goto('/reset-password?token=not-a-real-token')
  await expect(publicPage.locator('input[autocomplete="new-password"]').nth(0)).toBeVisible()
  await expect(publicPage).not.toHaveURL(/token=/)
  await publicPage.locator('input[autocomplete="new-password"]').nth(0).fill(changedPassword)
  await publicPage.locator('input[autocomplete="new-password"]').nth(1).fill(changedPassword)
  await publicPage.getByRole('button', { name: 'Update password' }).click()
  await expect(publicPage.getByRole('alert')).toContainText(/token|expired|invalid/i)
  await publicPage.goto('/verify/email')
  await expect(publicPage.getByRole('alert')).toContainText('verification token')

  const layoutContext = await context.browser()!.newContext()
  const layoutPage = await layoutContext.newPage()
  for (const width of [375, 390, 768, 1440]) {
    await layoutPage.setViewportSize({ width, height: width === 1440 ? 1000 : 844 })
    await layoutPage.goto('/login')
    await expect(layoutPage.getByRole('button', { name: 'Log In' })).toBeVisible()
    const overflow = await layoutPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0)
    await layoutPage.screenshot({ path: `test-results/login-${width}.png`, fullPage: true })
    await layoutPage.goto('/')
    await layoutPage.evaluate(async () => {
      const images = Array.from(document.images)
      images.forEach((image) => { image.loading = 'eager' })
      await Promise.all(images.map((image) => image.decode().catch(() => undefined)))
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
    const homeOverflow = await layoutPage.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(homeOverflow, `homepage horizontal overflow at ${width}px`).toBeLessThanOrEqual(0)
    if (width <= 390) {
      const nav = layoutPage.getByRole('navigation', { name: 'Public navigation' })
      await expect(nav).toBeVisible()
      await layoutPage.locator('.category-card').last().evaluate((element) => {
        document.documentElement.style.scrollBehavior = 'auto'
        element.scrollIntoView({ block: 'center', behavior: 'instant' })
      })
      const cardBottom = await layoutPage.locator('.category-card').last().evaluate((element) => element.getBoundingClientRect().bottom)
      const navTop = await nav.evaluate((element) => element.getBoundingClientRect().top)
      expect(cardBottom, `category card covered by bottom navigation at ${width}px`).toBeLessThan(navTop)
      await layoutPage.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    }
    await layoutPage.screenshot({ path: `test-results/home-${width}.png`, fullPage: true })
  }
  await layoutContext.close()
  await publicPage.close()
})

test('synthetic seed records appear in member communities, saved opportunities and applications', async ({ page }) => {
  test.skip(!seededTestPassword, 'Set COMMUNITYLINK_TEST_PASSWORD to test seeded account sign-in.')
  await page.goto('/login')
  await page.getByLabel('Email address or phone number').fill('seed-member1@communitylink.test')
  await page.locator('input[autocomplete="current-password"]').fill(seededTestPassword!)
  await page.getByRole('button', { name: 'Log In' }).click()
  await expect(page).toHaveURL(/\/member\/home$/)
  await page.goto('/member/communities/mine')
  await expect(page.getByRole('heading', { name: '[TEST DATA] Wakiso Small Enterprise Network' })).toBeVisible()
  await page.goto('/member/opportunities/saved')
  await expect(page.getByRole('heading', { name: 'Saved opportunities' })).toBeVisible()
  await expect(page.getByRole('heading', { name: /\[TEST DATA\].*test listing/ }).first()).toBeVisible()
  await page.goto('/member/applications')
  await expect(page.getByRole('heading', { name: 'My applications' })).toBeVisible()
  await expect(page.getByRole('link', { name: /\[TEST DATA\].*test listing/ }).first()).toBeVisible()
})

