// @ts-check
/**
 * A small, safe subset of Markdown: ## and ### headings, paragraphs, bold,
 * italic, `code`, lists, links and images. All input is escaped first, so
 * nothing an author types can become HTML of its own.
 */

/** @param {unknown} value */
export const esc = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => /** @type {Record<string, string>} */ ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * The address if it is a path on this site or an https link, otherwise ''.
 * @param {unknown} url
 */
export function safeUrl(url) {
  const value = String(url ?? '').trim();
  return /^(https:\/\/[^\s]+|\/([^/\\\s][^\s]*)?)$/.test(value) ? value : '';
}

/** @param {string} raw */
function inline(raw) {
  // Links, images and code are set aside first so their text is not styled again.
  // U+E000 (a private-use character no keyboard types) marks where each one goes back.
  /** @type {string[]} */
  const parts = [];
  const keep = (/** @type {string} */ html) => `\uE000${parts.push(html) - 1}\uE000`;
  const text = raw
    .replaceAll('\uE000', '')
    .replace(/`([^`]+)`/g, (_, code) => keep(`<code>${esc(code)}</code>`))
    .replace(/(!?)\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, bang, label, url) => {
      const href = safeUrl(url);
      if (!href) return whole;
      return keep(bang ? `<img src="${esc(href)}" alt="${esc(label)}" loading="lazy">` : `<a href="${esc(href)}">${esc(label)}</a>`);
    });
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\s](?:[^*]*[^*\s])?)\*/g, '<em>$1</em>')
    .replace(/\uE000(\d+)\uE000/g, (_, i) => parts[Number(i)]);
}

/** @param {string} source */
export function renderMarkdown(source) {
  /** @type {string[]} */
  const out = [];
  /** @type {{ tag: 'p' | 'ul' | 'ol', lines: string[] } | null} */
  let block = null;
  const flush = () => {
    if (!block) return;
    out.push(block.tag === 'p' ? `<p>${block.lines.join('<br>')}</p>` : `<${block.tag}>${block.lines.map((l) => `<li>${l}</li>`).join('')}</${block.tag}>`);
    block = null;
  };
  const add = (/** @type {'p' | 'ul' | 'ol'} */ tag, /** @type {string} */ text) => {
    if (block?.tag !== tag) flush();
    block ??= { tag, lines: [] };
    block.lines.push(inline(text));
  };
  for (const line of source.split(/\r?\n/)) {
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    if (heading) {
      flush();
      // The page title is the only h1.
      const tag = heading[1].length === 3 ? 'h3' : 'h2';
      out.push(`<${tag}>${inline(heading[2])}</${tag}>`);
    } else if (bullet) add('ul', bullet[1]);
    else if (numbered) add('ol', numbered[1]);
    else if (line.trim()) add('p', line.trim());
    else flush();
  }
  flush();
  return out.join('\n');
}
