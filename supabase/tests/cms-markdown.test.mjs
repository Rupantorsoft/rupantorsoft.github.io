/** The CMS text renderer: supported formatting, and nothing an author types can become HTML. */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderMarkdown, safeUrl } from '../../assets/js/cms/markdown.js';

test('renders headings, lists, emphasis, links and images', () => {
  assert.equal(renderMarkdown('# A\n\n### B\ntext **bold** *it*\nnext\n\n- one\n- two\n1. x'),
    '<h2>A</h2>\n<h3>B</h3>\n<p>text <strong>bold</strong> <em>it</em><br>next</p>\n<ul><li>one</li><li>two</li></ul>\n<ol><li>x</li></ol>');
  assert.equal(renderMarkdown('[a](/#contact) ![b](https://x.example/a.png)'),
    '<p><a href="/#contact">a</a> <img src="https://x.example/a.png" alt="b" loading="lazy"></p>');
  assert.equal(renderMarkdown('`**not bold** 0`'), '<p><code>**not bold** 0</code></p>');
});

test('escapes HTML and refuses unsafe links', () => {
  const out = renderMarkdown('<img src=x onerror=alert(1)> [x](javascript:alert(1)) [y](//evil.example) [z](https://a.example/"onclick="b) `<b>` \uE0000\uE000');
  assert.doesNotMatch(out, /<(?!\/?(p|a|code)\b)/);
  assert.doesNotMatch(out, /href="(javascript|\/\/)/);
  assert.match(out, /href="https:\/\/a\.example\/&quot;onclick=&quot;b"/);
  assert.equal(safeUrl('/\\evil.example'), '');
  assert.equal(safeUrl('/'), '/');
});
