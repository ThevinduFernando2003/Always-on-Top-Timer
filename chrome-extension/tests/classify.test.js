import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createModel, tokenize } from '../lib/model.js';
import { classify, overrideKey } from '../lib/classify.js';
import { CATEGORIES } from '../lib/categories.js';

const modelJson = JSON.parse(readFileSync(new URL('../lib/model.json', import.meta.url), 'utf8'));
const reference = JSON.parse(readFileSync(new URL('./model_reference.json', import.meta.url), 'utf8'));
const model = createModel(modelJson);
const cat = (url, title = '', overrides) => classify({ url, title }, { model, overrides }).category;

test('JavaScript model matches the Python model', () => {
  let worst = 0;
  for (const r of reference) {
    const p = model.probabilities(r.title);
    r.probs.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - p[k])); });
  }
  assert.ok(worst < 1e-3, `largest probability difference ${worst}`);
});

test('tokenizer follows scikit-learn (2+ word characters)', () => {
  assert.deepEqual(tokenize('A C++ intro: Café 2 go_to x'), ['intro', 'café', 'go_to']);
});

test('the app’s own hard cases', () => {
  assert.equal(cat('https://www.youtube.com/watch?v=1', 'Time Series Analysis Lecture 4 - YouTube'), 'educational');
  assert.equal(cat('https://www.netflix.com/watch/1', 'The Office Series Marathon - Netflix'), 'entertainment');
});

test('known sites land in clear categories', () => {
  const cases = {
    'https://www.coursera.org/learn/ml': 'educational', 'https://ocw.mit.edu/courses/': 'educational',
    'https://en.wikipedia.org/wiki/Photosynthesis': 'educational', 'https://arxiv.org/abs/1706.03762': 'research',
    'https://scholar.google.com/scholar?q=transformers': 'research', 'https://pubmed.ncbi.nlm.nih.gov/123/': 'research',
    'https://mail.google.com/mail/u/0/#inbox': 'work', 'https://docs.google.com/document/d/x': 'work',
    'https://github.com/x/y/pull/3': 'work', 'https://stackoverflow.com/questions/1': 'work',
    'https://www.bbc.com/news/world': 'news', 'https://www.instagram.com/': 'social', 'https://web.whatsapp.com/': 'social',
    'https://www.netflix.com/browse': 'entertainment', 'https://open.spotify.com/': 'entertainment',
    'https://store.steampowered.com/': 'entertainment', 'https://www.amazon.com/dp/B0': 'shopping',
    'https://www.daraz.lk/': 'shopping', 'https://www.linkedin.com/learning/python': 'educational',
    'https://www.linkedin.com/feed/': 'work',
  };
  for (const [url, expected] of Object.entries(cases)) assert.equal(cat(url, ''), expected, url);
});

test('YouTube is decided by the video title', () => {
  assert.equal(cat('https://www.youtube.com/watch?v=a', 'Calculus 1 - Full College Course - YouTube'), 'educational');
  assert.equal(cat('https://www.youtube.com/watch?v=b', 'Organic Chemistry Lecture 12 - YouTube'), 'educational');
  assert.equal(cat('https://www.youtube.com/watch?v=c', 'Funny Cat Compilation 2026 - YouTube'), 'entertainment');
  assert.equal(cat('https://www.youtube.com/watch?v=d', 'Taylor Swift - Official Music Video - YouTube'), 'entertainment');
  assert.equal(cat('https://www.youtube.com/', 'YouTube'), 'entertainment');
  assert.equal(cat('https://www.youtube.com/shorts/xyz', 'Python tutorial #shorts - YouTube'), 'entertainment');
});

test('searches are judged by what you searched for', () => {
  assert.equal(cat('https://www.google.com/search?q=python+list+comprehension+tutorial', 'python list comprehension tutorial - Google Search'), 'educational');
  assert.equal(cat('https://www.google.com/search?q=netflix+new+movies', 'netflix new movies - Google Search'), 'entertainment');
  assert.equal(cat('https://www.youtube.com/results?search_query=organic+chemistry+lecture', 'YouTube'), 'educational');
});

test('not suitable sites are flagged', () => {
  assert.equal(cat('https://www.bet365.com/', 'Sports betting'), 'not_suitable');
  assert.equal(cat('https://some-casino-online.net/', 'Welcome'), 'not_suitable');
  assert.equal(cat('https://unknown-site.com/x', 'Watch free movies online HD'), 'not_suitable');
  assert.equal(cat('https://www.reddit.com/r/something', 'NSFW pics : something'), 'not_suitable');
  assert.equal(cat('https://thepiratebay.org/search', ''), 'not_suitable');
});

test('no false alarms on ordinary names', () => {
  assert.equal(cat('https://www.essex.ac.uk/', 'University of Essex'), 'educational');
  assert.equal(cat('https://abc.xyz/', 'Alphabet'), 'other');
  assert.equal(cat('https://www.betterhealth.vic.gov.au/', 'Better Health Channel'), 'news');
});

test('domain endings and page titles for unknown sites', () => {
  assert.equal(cat('https://www.cs.ucla.edu/people', 'Faculty'), 'educational');
  assert.equal(cat('https://blog.example.com/x', 'A gentle introduction to linear algebra tutorial'), 'educational');
  assert.equal(cat('https://journal.example.org/a/1', 'Effects of sleep on memory: a systematic review | Journal of X'), 'research');
  assert.equal(cat('https://example.com/', 'Example Domain'), 'other');
  assert.equal(cat('http://localhost:3000/', 'My app'), 'work');
  assert.equal(cat('chrome://newtab/', 'New Tab'), 'other');
});

test('your corrections win, per site or per video', () => {
  assert.equal(cat('https://www.chess.com/play', 'Play chess', { 'chess.com': 'educational' }), 'educational');
  const key = overrideKey('https://www.youtube.com/watch?v=abc&t=10');
  assert.equal(key, 'youtube.com/watch?v=abc');
  assert.equal(cat('https://www.youtube.com/watch?v=abc', 'Some video - YouTube', { [key]: 'educational' }), 'educational');
  assert.equal(cat('https://www.youtube.com/watch?v=zzz', 'Some video - YouTube', { [key]: 'educational' }), 'entertainment');
});

test('every result has a reason and a known category', () => {
  const ids = new Set(CATEGORIES.map((c) => c.id));
  for (const url of ['https://x.com/', 'https://abc.xyz/', 'chrome://settings', 'not a url']) {
    const r = classify({ url, title: '' }, { model });
    assert.ok(ids.has(r.category));
    assert.ok(r.reason.length > 3);
  }
});
