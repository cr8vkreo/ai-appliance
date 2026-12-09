import * as assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  categoryOf,
  isListedPath,
  mimeTypeOf,
  orderOf,
  parseFrontmatter,
  parseRangeHeader,
  prettyName,
  resolveArticleUrl,
  resolveInside,
  sanitizeCategory,
  tutorialTypeOf,
} from '../../app/utils/tutorials.js'

test('file types: articles, PDFs, videos and images are tutorials; SVG and HTML are not', () => {
  assert.equal(tutorialTypeOf('a/Guide.MD'), 'article')
  assert.equal(tutorialTypeOf('x.pdf'), 'pdf')
  assert.equal(tutorialTypeOf('clip.webm'), 'video')
  assert.equal(tutorialTypeOf('p.JPEG'), 'image')
  assert.equal(tutorialTypeOf('logo.svg'), null)
  assert.equal(tutorialTypeOf('page.html'), null)
  assert.equal(tutorialTypeOf('noext'), null)
  assert.equal(mimeTypeOf('clip.mp4'), 'video/mp4')
})

test('supporting and hidden files are served but not listed', () => {
  assert.equal(isListedPath('Onboarding/01 Welcome.md'), true)
  assert.equal(isListedPath('Onboarding/images/step1.png'), false)
  assert.equal(isListedPath('Onboarding/Assets/x.png'), false)
  assert.equal(isListedPath('_drafts/x.md'), false)
  assert.equal(isListedPath('.hidden.md'), false)
  assert.equal(isListedPath('Sales/_notes.md'), false)
})

test('titles drop the order prefix and extension; order comes from the prefix', () => {
  assert.equal(prettyName('01 Welcome to the team.md'), 'Welcome to the team')
  assert.equal(prettyName('2-reset_your-password.pdf'), 'Reset your password')
  assert.equal(prettyName('Quarterly report.pdf'), 'Quarterly report')
  assert.equal(prettyName('2024.pdf'), '2024')
  assert.equal(orderOf('03_intro.md'), 3)
  assert.equal(orderOf('intro.md'), Number.MAX_SAFE_INTEGER)
  assert.equal(categoryOf('01 Onboarding/a.md'), 'Onboarding')
  assert.equal(categoryOf('a.md'), 'General')
  assert.equal(categoryOf('v1.2 Docs/a.md'), 'V1.2 Docs')
})

test('paths cannot escape the tutorials folder', () => {
  const root = '/srv/tutorials'
  assert.equal(resolveInside(root, 'Sales/a.pdf'), '/srv/tutorials/Sales/a.pdf')
  assert.equal(resolveInside(root, '../secrets.txt'), null)
  assert.equal(resolveInside(root, 'Sales/../../x'), null)
  assert.equal(resolveInside(root, '/etc/passwd'), null)
  assert.equal(resolveInside(root, 'a\\..\\b'), null)
  assert.equal(resolveInside(root, 'a\0b'), null)
  assert.equal(resolveInside(root, ''), null)
})

test('category names are cleaned of path characters', () => {
  assert.equal(sanitizeCategory('  Sales / Onboarding  '), 'Sales Onboarding')
  assert.equal(sanitizeCategory('../etc'), 'etc')
  assert.equal(sanitizeCategory('_private'), null)
  assert.equal(sanitizeCategory(''), null)
  assert.equal(sanitizeCategory('Équipe vente'), 'Équipe vente')
})

test('range header parsing for video seeking', () => {
  assert.equal(parseRangeHeader(undefined, 100), null)
  assert.deepEqual(parseRangeHeader('bytes=0-', 100), { start: 0, end: 99 })
  assert.deepEqual(parseRangeHeader('bytes=10-19', 100), { start: 10, end: 19 })
  assert.deepEqual(parseRangeHeader('bytes=90-500', 100), { start: 90, end: 99 })
  assert.deepEqual(parseRangeHeader('bytes=-10', 100), { start: 90, end: 99 })
  assert.equal(parseRangeHeader('bytes=100-', 100), 'unsatisfiable')
  assert.equal(parseRangeHeader('bytes=20-10', 100), 'unsatisfiable')
  assert.equal(parseRangeHeader('bytes=-0', 100), 'unsatisfiable')
  assert.equal(parseRangeHeader('bytes=0-1,5-6', 100), null)
  assert.equal(parseRangeHeader('items=0-1', 100), null)
})

test('article links and images resolve to the article folder; script URLs are neutralized', () => {
  const article = 'Onboarding/01 Welcome.md'
  assert.equal(
    resolveArticleUrl('images/step 1.png', article, 'image'),
    '/tutorials/files/Onboarding/images/step%201.png'
  )
  assert.equal(resolveArticleUrl('02 Next.md#top', article), '/tutorials/view/Onboarding/02%20Next.md#top')
  assert.equal(resolveArticleUrl('../Sales/deck.pdf', article), '/tutorials/view/Sales/deck.pdf')
  assert.equal(resolveArticleUrl('notes.txt', article), '/tutorials/files/Onboarding/notes.txt')
  assert.equal(resolveArticleUrl('../../etc/passwd', article), '#')
  assert.equal(resolveArticleUrl('https://example.com/a', article), 'https://example.com/a')
  assert.equal(resolveArticleUrl('/chat', article), '/chat')
  assert.equal(resolveArticleUrl('#section', article), '#section')
  assert.equal(resolveArticleUrl('javascript:alert(1)', article), '#')
  assert.equal(resolveArticleUrl(' JavaScript :alert(1)', article), '#')
  assert.equal(resolveArticleUrl('top.png', 'top.md', 'image'), '/tutorials/files/top.png')
})

test('front matter title and description', () => {
  assert.deepEqual(parseFrontmatter('title: "Welcome"\ndescription: First day guide\nother: x'), {
    title: 'Welcome',
    description: 'First day guide',
  })
  assert.deepEqual(parseFrontmatter(undefined), {})
})
