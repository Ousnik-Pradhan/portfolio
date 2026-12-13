import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAspectCrop,
  computeSquareCrop,
  cubicBezier,
  esc,
  filterProjects,
  hashStr,
  makeRng,
  normText,
  parseAsciiPortrait,
  poolGrid,
  quantizeRgbaToGrid,
  type ProjectItem,
} from './portfolioLogic';

test('esc escapes HTML special characters safely', () => {
  assert.equal(esc('<script>"a & b"</script>'), '&lt;script&gt;&quot;a &amp; b&quot;&lt;/script&gt;');
});

test('normText normalizes diacritics and case', () => {
  assert.equal(normText('Tomás Calderón'), 'tomas calderon');
});

test('makeRng is deterministic for a given hashStr seed', () => {
  const a = makeRng(hashStr('nik-portrait'));
  const b = makeRng(hashStr('nik-portrait'));
  assert.equal(a(), b());
  assert.equal(a(), b());
});

test('cubicBezier bounds 0 and 1 cleanly', () => {
  const ease = cubicBezier(0.7, 0, 0.3, 1);
  assert.equal(ease(0), 0);
  assert.equal(ease(1), 1);
  assert.ok(ease(0.5) > 0.4 && ease(0.5) < 0.6);
});

test('poolGrid reduces 32x32 and 40x45 grids into pooled blocks by majority vote', () => {
  const rows32 = Array.from({ length: 32 }, (_, y) =>
    y < 16 ? '1'.repeat(16) + '0'.repeat(16) : '2'.repeat(32)
  );
  const pooled32 = poolGrid(rows32, 4);
  assert.equal(pooled32.length, 32);
  assert.equal(pooled32[0].slice(0, 4), '1111');
  assert.equal(pooled32[0].slice(16, 20), '0000');
  assert.equal(pooled32[20].slice(0, 4), '2222');

  const rows45 = Array.from({ length: 45 }, () => '1'.repeat(40));
  const pooled45 = poolGrid(rows45, 4);
  assert.equal(pooled45.length, 45);
  assert.equal(pooled45[44].length, 40);
});

test('parseAsciiPortrait converts ., o, # characters into 0, 1, 2 tones', () => {
  assert.deepEqual(parseAsciiPortrait(['..oo##', '#o.#']), ['001122', '2102']);
});

test('quantizeRgbaToGrid maps dark, midtone, backdrop, and highlight pixels', () => {
  const rgba = [
    20, 25, 30, 255,    // dark -> 2
    160, 110, 90, 255,  // warm skin midtone -> 1
    210, 210, 205, 255, // light neutral wall -> 0
    250, 250, 250, 255, // bright highlight -> 3
  ];
  const grid = quantizeRgbaToGrid(rgba, 4, 1);
  assert.deepEqual(grid, ['2103']);
});

test('computeSquareCrop and computeAspectCrop preserve head room cleanly', () => {
  const sq = computeSquareCrop(800, 1000);
  assert.equal(sq.sSize, 800);
  assert.equal(sq.sx, 0);
  assert.equal(sq.sy, 40);

  const asp = computeAspectCrop(800, 1000, 40 / 45);
  assert.equal(asp.sw, 800);
  assert.equal(asp.sh, 900);
  assert.equal(asp.sx, 0);
  assert.equal(asp.sy, 20);
});

test('filterProjects filters by tag and search query accurately', () => {
  const sample: ProjectItem[] = [
    { id: 'p1', title: 'Laser Projection Plankton Microscope', tags: ['Hardware', 'Instrumentation'], description: 'Laser projection.', status: 'in development' },
    { id: 'p2', title: 'PDF-to-Markdown', tags: ['Python', 'Developer Tool'], description: 'Academic PDFs into Markdown.', link: 'https://github.com/Ousnik-Pradhan/pdf-to-markdown' },
  ];
  assert.equal(filterProjects(sample, ['Hardware'], '').length, 1);
  assert.equal(filterProjects(sample, [], 'markdown')[0].id, 'p2');
  assert.equal(filterProjects(sample, ['Python'], 'plankton').length, 0);
});
