import assert from 'node:assert/strict'
import test from 'node:test'
import { editor, start } from '../app/admin/editor'
import seed from '../data/store.json'
import {
  embedded,
  readPublic,
  rawStore,
  readStore,
  writeStore,
} from '../lib/db'
import {
  indiaDate,
  scheduledHome,
  pieceColours,
  defaultPalette,
} from '../lib/model'
import { catalog } from '../lib/schema'

test('making details and process photos are optional and use trusted uploads', () => {
  const valid = catalog.parse(seed)
  assert.equal(valid.products[0].making, undefined)
  valid.products[0].making = {
    yarn: 'Cotton',
    hook: '4 mm',
    time: '2 hours',
    dimensions: '30 cm',
  }
  valid.stitches = [{ image: seed.images.hero, caption: 'First loop' }]
  assert.deepEqual(catalog.parse(valid), valid)
  valid.stitches[0].caption = '  '
  assert.ok(!catalog.safeParse(valid).success)
  valid.stitches[0] = {
    image: 'https://invalid.example/image.jpg',
    caption: 'Test',
  }
  assert.ok(!catalog.safeParse(valid).success)
})

test('typing coalesces and undo, redo and restore do not mutate saved content', () => {
  const saved = { content: seed, version: 1, localPreview: true }
  const field = new EventTarget()
  let state = start(saved)
  for (const [i, title] of ['a', 'ab', 'abc'].entries()) {
    state = editor(state, {
      type: 'edit',
      field,
      timestamp: i * 30,
      apply: (s) => {
        s.home.headline = title
      },
    })
  }
  assert.equal(state.past.length, 1)
  assert.equal(state.current?.home.headline, 'abc')
  state = editor(state, { type: 'undo' })
  assert.equal(state.current, seed)
  state = editor(state, { type: 'redo' })
  assert.equal(state.current?.home.headline, 'abc')
  state = editor(state, { type: 'restore', content: seed })
  state = editor(state, { type: 'undo' })
  assert.equal(state.current?.home.headline, 'abc')
  state = editor(state, {
    type: 'edit',
    field: null,
    timestamp: 100,
    apply: (s) => {
      s.products.splice(0, 1)
    },
  })
  assert.equal(state.future.length, 0)
  assert.equal(state.current?.products.length, seed.products.length - 1)
})

test('saved history is private, bounded and restores the absence of optional fields', async () => {
  const db = await embedded()
  const original = (await readStore(db.query)).content
  const copy = structuredClone(original)
  copy.banners = [
    {
      image: seed.images.hero,
      start: '2027-01-01',
      end: '2027-01-02',
      enabled: true,
      headline: 'Welcome',
      intro: '',
      subtitle: '',
    },
  ]
  copy.comparisons = [
    {
      before: seed.images.hero,
      after: seed.images.about,
      caption: 'First and last',
    },
  ]
  copy.settings.copyLink = false
  copy.settings.shareWhatsApp = false
  copy.products[0].shareText = 'A new creation'
  copy.products[0].colours = ['plum']
  copy.products[0].journey = [{ image: seed.images.hero, caption: 'First row' }]
  copy.palette = [{ id: 'plum', hex: '#882277', name: 'Plum' }]
  copy.bloom = {
    enabled: true,
    piece: copy.products[0].id,
    start: '2027-01-01',
    story: 'Spring',
  }
  copy.diaries = [
    { image: seed.images.hero, caption: 'Diary', approved: false },
  ]
  copy.settings.rememberCollection = false
  copy.stitches = [{ image: seed.images.hero, caption: 'Only in history' }]
  copy.products[0].making = { yarn: 'Test yarn' }
  const save = async (content: typeof original) =>
    db.transaction(async (q) => writeStore(q, content, await rawStore(q, true)))
  await save(copy)
  assert.deepEqual((await readStore(db.query)).content, copy)
  await save(original)
  const result = await readStore(db.query)
  assert.deepEqual(result.content, original)
  assert.ok(!JSON.stringify(result).includes('Only in history'))
  for (let i = 0; i < 5; i++) await save(original)
  const history = (await rawStore(db.query)).content._history!
  assert.deepEqual(
    history.map((entry) => entry.version),
    [7, 6, 5, 4, 3],
  )
  assert.ok(history.every((entry) => !('_history' in entry.content)))
})

test('a transient fallback does not replace the next successful read', async () => {
  await readPublic(async () => {
    throw Error('offline')
  })
  const result = await readPublic(async () => ({
    store: { ...seed, products: [] },
  }))
  assert.equal(result.store.products.length, 0)
})

test('banners respect IST day boundaries, ordering and optional copy without exposing schedules', () => {
  const store = catalog.parse(seed)
  const day = '2027-01-01'
  const banner = {
    image: seed.images.about,
    start: day,
    end: day,
    headline: 'Happy New Year',
    intro: '',
    subtitle: '',
    enabled: true,
  }
  store.banners = [
    { ...banner, enabled: false, headline: 'Disabled' },
    banner,
    { ...banner, headline: 'Later' },
  ]
  const before = indiaDate(Date.parse('2026-12-31T18:29:59Z'))
  const start = indiaDate(Date.parse('2026-12-31T18:30:00Z'))
  assert.equal(start, day)
  assert.equal(scheduledHome(store, before).home.headline, seed.home.headline)
  const active = scheduledHome(store, start)
  assert.equal(active.home.headline, banner.headline)
  assert.equal(active.home.intro, store.home.intro)
  assert.equal(active.images.hero, banner.image)
  assert.ok(!('banners' in active))
  assert.equal(scheduledHome(store, '2027-01-02').images.hero, seed.images.hero)
  assert.ok(
    !catalog.safeParse({ ...store, banners: [{ ...banner, end: before }] })
      .success,
  )
})
test('comparisons require both trusted images and a caption', () => {
  const pair = {
    before: seed.images.about,
    after: seed.images.hero,
    caption: 'Wool to bloom',
  }
  for (const patch of [
    { before: '' },
    { after: 'https://invalid.example/img' },
    { caption: ' ' },
  ])
    assert.ok(
      !catalog.safeParse({ ...seed, comparisons: [{ ...pair, ...patch }] })
        .success,
    )
})

test('weekly spotlight rotates on Mondays and only shows an active published story', () => {
  const store = catalog.parse(seed)
  store.products = store.products
    .slice(0, 2)
    .map((p) => ({ ...p, featured: true, published: true }))
  const monday = scheduledHome(store, '2027-01-04').bloom
  assert.ok(monday)
  assert.equal(monday.piece, scheduledHome(store, '2027-01-10').bloom?.piece)
  assert.notEqual(monday.piece, scheduledHome(store, '2027-01-11').bloom?.piece)
  store.bloom = {
    enabled: true,
    start: '2027-01-05',
    piece: store.products[0].id,
    story: 'Private until Tuesday',
  }
  assert.equal(scheduledHome(store, '2027-01-04').bloom?.story, '')
  assert.equal(
    scheduledHome(store, '2027-01-11').bloom?.story,
    store.bloom.story,
  )
  assert.equal(scheduledHome(store, '2027-01-12').bloom?.story, '')
  store.products[0].published = false
  assert.equal(
    scheduledHome(store, '2027-01-10').bloom?.piece,
    store.products[1].id,
  )
  store.bloom.enabled = false
  assert.equal(scheduledHome(store, '2027-01-10').bloom, undefined)
})
test('diaries require permission and process photos use trusted sources', () => {
  const store = catalog.parse(seed)
  const entry = {
    image: seed.images.hero,
    caption: 'Unapproved',
    approved: false,
  }
  store.diaries = [entry, { ...entry, caption: 'Approved', approved: true }]
  assert.deepEqual(
    scheduledHome(store).diaries?.map((d) => d.caption),
    ['Approved'],
  )
  store.products[0].journey = [
    { image: 'https://invalid.example/test.jpg', caption: 'Step' },
  ]
  assert(!catalog.safeParse(store).success)
})
test('explicit colour choices override whole words from a title', () => {
  const piece = { ...seed.products[0], name: 'Pink and green with redwood' }
  assert.deepEqual(pieceColours(piece, defaultPalette), ['pink', 'green'])
  assert.deepEqual(pieceColours({ ...piece, colours: [] }, defaultPalette), [])
  assert.deepEqual(
    pieceColours({ ...piece, colours: ['blue'] }, defaultPalette),
    ['blue'],
  )
})
