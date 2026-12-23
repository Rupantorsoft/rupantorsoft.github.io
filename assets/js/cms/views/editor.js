// @ts-check
/** Editor for one item: fields, workflow buttons, live preview and version history. */

import { api } from '../api.js';
import { renderMarkdown } from '../markdown.js';
import { currencyToggle, onCurrency, tierCard } from '../pricing.js';
import { TYPES, VISIBILITY } from '../schema.js';
import { formatDateTime, formatNumber, t } from '../text.js';
import { confirmDialog, esc, icon, onAction, openDialog, optionsHtml, pageHeader, statusBadge, toast } from '../ui.js';

/** @typedef {import('../api.js').ContentInput} ContentInput */

/** @param {string} title */
const slugify = (title) => title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80).replace(/-+$/, '');

/** @type {import('../app.js').ViewFactory} */
export default async function editorView(root, ctx, params) {
  const isNew = params[0] === 'new';
  const newType = /** @type {import('../api.js').ContentType} */ (params[1] in TYPES ? params[1] : 'page');
  /** @type {import('../api.js').Content | null} */
  let item = isNew ? null : await api.contentGet(params[0]);
  /** @type {import('../api.js').Version[]} */
  let versions = item ? await api.versions(item.id) : [];
  const library = await api.library();
  const managesClients = ctx.has('content', 'publish');
  let clients = item && managesClients ? await api.clientAccess(item.id) : [];

  /** @returns {ContentInput} */
  const fromItem = () => item
    ? structuredClone({ type: item.type, slug: item.slug, title: item.title, excerpt: item.excerpt, body: item.body, visibility: item.visibility, data: item.data, term_ids: item.term_ids })
    : { type: newType, slug: '', title: '', excerpt: '', body: '', visibility: 'public', data: {}, term_ids: [] };
  let form = fromItem();
  let saved = JSON.stringify(form);
  let slugTouched = !isNew;
  let previewing = false;
  const isDirty = () => JSON.stringify(form) !== saved;
  const canEdit = () => (item ? item.can.edit : ctx.has('content', 'create'));

  /** @param {import('../api.js').Content} next */
  async function use(next) {
    item = next;
    form = fromItem();
    saved = JSON.stringify(form);
    versions = await api.versions(next.id);
    if (isNew) return ctx.go(`#/content/${next.id}`);
    render();
  }

  async function save() {
    return await api.contentSave(item?.id ?? null, form, item?.revision ?? null);
  }

  /* ---------- markup ---------- */

  /** @param {import('../schema.js').Field} field */
  function fieldHtml(field) {
    const value = form.data[field.key];
    const id = `f-${field.key}`;
    const attrs = `id="${id}" class="cms-input" data-field="${field.key}" data-kind="${field.kind}"`;
    if (field.kind === 'checkbox') {
      return `<label class="flex items-center gap-2.5 text-sm sm:col-span-2"><input type="checkbox" class="h-4 w-4 accent-brand-400" data-field="${field.key}" data-kind="checkbox"${value ? ' checked' : ''}>${field.label()}</label>`;
    }
    const control = field.kind === 'textarea' ? `<textarea ${attrs} rows="5">${esc(value)}</textarea>`
      : field.kind === 'select' ? `<select ${attrs}>${optionsHtml([['', '—'], ...(field.options ?? []).map(([key, label]) => /** @type {[string, string]} */ ([key, label()]))], String(value ?? ''))}</select>`
      : field.kind === 'number' ? `<input ${attrs} type="number" min="0" step="any" value="${esc(value)}">`
      : `<input ${attrs} type="text" value="${esc(value)}"${field.kind === 'url' ? ' placeholder="/… or https://…"' : ''}>`;
    return `<div class="${field.kind === 'textarea' ? 'sm:col-span-2' : ''}"><label class="cms-label" for="${id}">${field.label()}</label>${control}${field.hint ? `<p class="cms-hint">${field.hint()}</p>` : ''}</div>`;
  }

  function previewHtml() {
    if (form.type === 'pricing') {
      const { price_usd, price_bdt } = form.data;
      const data = price_bdt === undefined && price_usd !== undefined ? { ...form.data, price_bdt: Math.round(Number(price_usd) * Number(ctx.settings.usd_to_bdt)) } : form.data;
      return `<div class="space-y-4">${currencyToggle()}<div class="max-w-sm">${tierCard({ title: form.title, excerpt: form.excerpt, data })}</div></div>`;
    }
    return `<h2 class="text-3xl font-bold">${esc(form.title)}</h2><p class="mt-2 text-cms-muted">${esc(form.excerpt)}</p><div class="cms-prose mt-6">${renderMarkdown(form.body)}</div>`;
  }

  function fieldsHtml() {
    const cover = String(form.data.cover_url ?? '');
    const { fields } = TYPES[form.type];
    const locked = Boolean(item?.published_at);
    return `<fieldset class="space-y-5"${canEdit() ? '' : ' disabled'}>
      <div><label class="cms-label" for="f-title">${t('Title', 'শিরোনাম')}</label><input id="f-title" class="cms-input text-base font-semibold" data-key="title" maxlength="200" value="${esc(form.title)}"></div>
      <div><label class="cms-label" for="f-slug">${t('Address (slug)', 'ঠিকানা (slug)')}</label><input id="f-slug" class="cms-input" data-key="slug" maxlength="100" value="${esc(form.slug)}"${locked ? ' disabled' : ''}>
        <p class="cms-hint">${locked ? t('Fixed since the first publish, so links keep working.', 'লিংক ঠিক রাখতে প্রথম পাবলিশের পর এটি আর বদলায় না।') : t('Lowercase English letters, numbers and hyphens.', 'ছোট হাতের ইংরেজি অক্ষর, সংখ্যা আর হাইফেন।')}</p></div>
      <div><label class="cms-label" for="f-excerpt">${t('Short summary', 'ছোট সারাংশ')}</label><textarea id="f-excerpt" class="cms-input" rows="2" maxlength="500" data-key="excerpt">${esc(form.excerpt)}</textarea></div>
      ${fields.length ? `<div class="grid gap-5 sm:grid-cols-2">${fields.map(fieldHtml).join('')}</div>` : ''}
      ${form.type === 'pricing' ? '' : `<div><div class="flex items-center justify-between"><label class="cms-label" for="f-body">${t('Text', 'মূল লেখা')}</label>${canEdit() ? `<button type="button" class="mb-1.5 text-sm font-medium text-cms-accent hover:underline" data-do="insertImage">${t('Insert image', 'ছবি বসান')}</button>` : ''}</div>
        <textarea id="f-body" class="cms-input min-h-80 font-mono leading-6" data-key="body">${esc(form.body)}</textarea>
        <p class="cms-hint">${t('## Heading, **bold**, - list, [link](https://…)', '## শিরোনাম, **বোল্ড**, - তালিকা, [লিংক](https://…)')}</p></div>
      <div><span class="cms-label">${t('Cover image', 'কভার ছবি')}</span><div class="flex items-center gap-3">
        ${cover ? `<img src="${esc(cover)}" alt="" class="h-16 w-24 rounded-lg border border-cms-line object-cover">` : ''}
        ${canEdit() ? `<button type="button" class="cms-btn" data-do="pickCover">${t('Choose image', 'ছবি বাছুন')}</button>${cover ? `<button type="button" class="cms-btn" data-do="clearCover">${t('Remove', 'সরান')}</button>` : ''}` : cover ? '' : '—'}</div></div>`}
      <div><label class="cms-label" for="f-seo">${t('Search description', 'সার্চের বিবরণ')}</label><input id="f-seo" class="cms-input" data-field="seo_description" data-kind="text" maxlength="300" value="${esc(form.data.seo_description)}"></div>
    </fieldset>`;
  }

  /** What this person can do next with the item. */
  function actionsHtml() {
    const can = item?.can;
    const button = (/** @type {string} */ action, /** @type {string} */ label, kind = 'cms-btn') => `<button type="button" class="${kind} w-full" data-do="${action}">${label}</button>`;
    return [
      can?.publish && button('publish', t('Approve and publish', 'অনুমোদন ও পাবলিশ'), 'cms-btn-primary'),
      can?.submit && button('submit', t('Send for review', 'রিভিউতে পাঠান'), 'cms-btn-primary'),
      canEdit() && button('save', item?.status === 'published' ? t('Save as new draft', 'নতুন ড্রাফট হিসেবে সেভ') : item ? t('Save', 'সেভ করুন') : t('Save draft', 'ড্রাফট সেভ করুন'), item ? 'cms-btn' : 'cms-btn-primary'),
      can?.request_changes && button('requestChanges', t('Ask for changes', 'বদলাতে বলুন')),
      can?.withdraw && !can.request_changes && button('withdraw', t('Move back to draft', 'ড্রাফটে ফেরান')),
      can?.share_preview && item?.status !== 'published' && button('share_preview', t('Share preview with clients', 'ক্লায়েন্টদের প্রিভিউ দিন')),
      can?.unshare_preview && button('unshare_preview', t('Stop sharing preview', 'প্রিভিউ বন্ধ করুন')),
      can?.unpublish && button('unpublish', t('Unpublish', 'আনপাবলিশ')),
      can?.restore && button('restore', t('Restore', 'ফিরিয়ে আনুন'), 'cms-btn-primary'),
      can?.delete && button('delete', t('Delete', 'ডিলিট'), 'cms-btn-danger'),
    ].filter(Boolean).join('');
  }

  function sideHtml() {
    const disabled = canEdit() ? '' : ' disabled';
    const read = item && `/content/?type=${item.type}&slug=${item.slug}`;
    return `
      <section class="cms-panel p-5"><div class="flex flex-wrap items-center gap-2">${item ? statusBadge(item.status) : statusBadge('draft')}${item?.live_version && item.status !== 'published' ? `<span class="cms-badge text-cms-ok">${t('Live', 'লাইভ')}</span>` : ''}<span class="text-xs font-medium text-cms-warn" data-dirty></span></div>
        ${item ? `<p class="mt-3 text-xs leading-5 text-cms-muted">${t('By', 'লেখক')} ${esc(item.author)}<br>${t('Last change', 'শেষ বদল')}: ${esc(item.updated_by)}, ${formatDateTime(item.updated_at)}</p>` : ''}
        ${item?.live_version && item.status !== 'published' ? `<p class="mt-3 text-sm leading-6">${t('Visitors see the last approved version until this one is approved.', 'এটি অনুমোদন না হওয়া পর্যন্ত ভিজিটররা আগের অনুমোদিত ভার্সন দেখবেন।')}</p>` : ''}
        ${item?.review_note ? `<p class="mt-3 rounded-xl border border-cms-warn px-3 py-2 text-sm leading-6"><strong class="text-cms-warn">${t('Changes requested:', 'যা বদলাতে হবে:')}</strong> ${esc(item.review_note)}</p>` : ''}
        <div class="mt-4 space-y-2">${actionsHtml()}</div>
        ${item && !item.deleted_at ? `<p class="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-sm">${item.live_version ? `<a class="inline-flex items-center gap-1.5 text-cms-accent hover:underline" href="${read}" target="_blank" rel="noopener">${icon('external-link', 'h-3.5 w-3.5')}${t('Live page', 'লাইভ পেজ')}</a>` : ''}${item.status === 'published' ? '' : `<a class="inline-flex items-center gap-1.5 text-cms-accent hover:underline" href="${read}&preview=1" target="_blank" rel="noopener">${icon('eye', 'h-3.5 w-3.5')}${t('Preview page', 'প্রিভিউ পেজ')}</a>`}</p>` : ''}
      </section>
      <section class="cms-panel p-5"><h2 class="mb-3 text-sm font-semibold">${t('Who can read it', 'কারা পড়তে পারবেন')}</h2><div class="space-y-2.5">${Object.entries(VISIBILITY).map(([key, v]) => `
        <label class="flex items-start gap-2.5 text-sm"><input type="radio" name="visibility" class="mt-1 accent-brand-400" value="${key}" data-key="visibility"${form.visibility === key ? ' checked' : ''}${disabled}><span><span class="font-medium text-cms-strong">${v.label()}</span><span class="block text-xs leading-5 text-cms-muted">${v.hint()}</span></span></label>`).join('')}</div>
        <p class="cms-hint">${t('Applies when the item is next published.', 'পরের বার পাবলিশ করলে কার্যকর হবে।')}</p></section>
      <div data-clients></div>
      ${library.terms.length ? `<section class="cms-panel p-5"><h2 class="mb-3 text-sm font-semibold">${t('Categories and tags', 'ক্যাটাগরি ও ট্যাগ')}</h2><div class="flex flex-wrap gap-2">${library.terms.map((term) => `<button type="button" class="cms-chip px-2.5 py-1 text-xs" data-term="${term.id}" aria-pressed="${form.term_ids.includes(term.id)}"${disabled}>${term.kind === 'tag' ? '#' : ''}${esc(term.name)}</button>`).join('')}</div></section>` : ''}
      ${versions.length ? `<section class="cms-panel p-5"><h2 class="mb-3 flex items-center gap-2 text-sm font-semibold">${icon('history')}${t('Version history', 'ভার্সন হিস্ট্রি')}</h2><ol class="max-h-96 space-y-3 overflow-y-auto">${versions.map(versionHtml).join('')}</ol></section>` : ''}`;
  }

  /** @param {import('../api.js').Version} v @param {number} index */
  function versionHtml(v, index) {
    const kind = { save: t('Saved', 'সেভ'), publish: t('Published', 'পাবলিশড'), rollback: t('Rolled back', 'রোলব্যাক') }[v.kind];
    return `<li class="flex items-start justify-between gap-3 text-sm"><div class="min-w-0"><p class="font-medium text-cms-strong">v${formatNumber(v.version_no)} · ${kind}${v.live ? ` <span class="cms-badge text-cms-ok">${t('Live', 'লাইভ')}</span>` : ''}</p><p class="text-xs leading-5 text-cms-muted">${esc(v.created_by)}, ${formatDateTime(v.created_at)}</p></div>
      <span class="flex shrink-0 gap-2 text-xs font-medium"><button type="button" class="text-cms-accent hover:underline" data-do="viewVersion" data-version="${v.version_no}">${t('View', 'দেখুন')}</button>${index > 0 && item?.can.rollback ? `<button type="button" class="text-cms-accent hover:underline" data-do="rollback" data-version="${v.version_no}">${t('Roll back', 'রোলব্যাক')}</button>` : ''}</span></li>`;
  }

  /** Who among the clients can open it. Matters for client-only items and shared previews. */
  function clientsHtml() {
    if (!item || !managesClients || !(form.visibility === 'client' || item.preview_shared)) return '';
    const assigned = clients.filter((c) => c.assigned);
    return `<section class="cms-panel p-5"><h2 class="mb-3 flex items-center gap-2 text-sm font-semibold">${icon('users')}${t('Clients with access', 'যেসব ক্লায়েন্ট দেখতে পারবেন')}</h2>
      ${assigned.length ? `<ul class="space-y-1.5 text-sm">${assigned.map((c) => `<li><span class="font-medium text-cms-strong">${esc(c.name)}</span> <span class="text-xs text-cms-muted">${esc(c.email)}</span></li>`).join('')}</ul>` : `<p class="text-sm leading-6 text-cms-warn">${t('No client can open this yet.', 'এখনো কোনো ক্লায়েন্ট এটি দেখতে পারবেন না।')}</p>`}
      <button type="button" class="cms-btn mt-4 w-full" data-do="chooseClients">${t('Choose clients', 'ক্লায়েন্ট বাছুন')}</button></section>`;
  }

  function renderClients() {
    const el = /** @type {HTMLElement} */ (root.querySelector('[data-clients]'));
    el.innerHTML = clientsHtml();
    el.classList.toggle('hidden', !el.innerHTML);
  }

  function markDirty() {
    const el = root.querySelector('[data-dirty]');
    if (el) el.textContent = isDirty() ? t('Unsaved changes', 'সেভ করা হয়নি') : '';
  }

  function renderMain() {
    /** @type {HTMLElement} */ (root.querySelector('[data-form]')).innerHTML = previewing ? previewHtml() : fieldsHtml();
    root.querySelectorAll('[data-tab]').forEach((tab) => tab.setAttribute('aria-pressed', String((/** @type {HTMLElement} */ (tab).dataset.tab === 'preview') === previewing)));
  }

  function render() {
    root.innerHTML = `<a class="mb-4 inline-flex items-center gap-1.5 text-sm text-cms-muted hover:text-cms-strong" href="#/content">${icon('arrow-left')}${t('All content', 'সব কনটেন্ট')}</a>
      ${pageHeader(item ? item.title : `${t('New', 'নতুন')}: ${TYPES[form.type].label()}`, TYPES[form.type].label())}
      <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section class="cms-panel p-5 sm:p-6"><div class="mb-5 flex gap-2"><button type="button" class="cms-chip" data-tab="write">${t('Write', 'লিখুন')}</button><button type="button" class="cms-chip" data-tab="preview">${t('Preview', 'প্রিভিউ')}</button></div><div data-form></div></section>
        <aside class="space-y-6">${sideHtml()}</aside>
      </div>`;
    renderMain();
    renderClients();
    markDirty();
  }

  /* ---------- events ---------- */

  root.addEventListener('input', (event) => {
    const el = /** @type {HTMLInputElement} */ (event.target);
    const { key, field, kind } = el.dataset;
    if (key) {
      /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (form))[key] = el.value;
      if (key === 'visibility') renderClients();
      if (key === 'slug') slugTouched = true;
      if (key === 'title' && !slugTouched) {
        form.slug = slugify(el.value);
        /** @type {HTMLInputElement} */ (root.querySelector('#f-slug')).value = form.slug;
      }
    } else if (field) {
      const value = kind === 'checkbox' ? el.checked : kind === 'number' ? (el.value === '' ? '' : Number(el.value)) : el.value;
      if (value === '' || value === false) delete form.data[field];
      else form.data[field] = value;
    }
    markDirty();
  }, { signal: ctx.signal });

  root.addEventListener('click', (event) => {
    const target = /** @type {Element} */ (event.target);
    const tab = /** @type {HTMLElement | null} */ (target.closest('[data-tab]'));
    if (tab) {
      previewing = tab.dataset.tab === 'preview';
      renderMain();
    }
    const term = /** @type {HTMLElement | null} */ (target.closest('[data-term]'));
    if (term?.dataset.term) {
      const id = term.dataset.term;
      form.term_ids = form.term_ids.includes(id) ? form.term_ids.filter((x) => x !== id) : [...form.term_ids, id].sort();
      term.setAttribute('aria-pressed', String(form.term_ids.includes(id)));
      markDirty();
    }
  }, { signal: ctx.signal });
  onCurrency(root, renderMain, ctx.signal);

  /** @returns {Promise<import('../api.js').Media | null>} */
  async function pickMedia() {
    /** @type {import('../api.js').Media | null} */
    let picked = null;
    await openDialog({
      title: t('Choose an image', 'একটি ছবি বাছুন'),
      body: library.media.length
        ? `<div class="grid max-h-96 grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">${library.media.map((m) => `<button type="button" class="rounded-xl border border-cms-line p-2 text-left text-xs hover:border-brand-400" data-media="${m.id}"><img src="${esc(m.url)}" alt="${esc(m.alt)}" loading="lazy" class="mb-2 h-20 w-full rounded-lg object-cover">${esc(m.name)}</button>`).join('')}</div>`
        : `<p>${t('The media library is empty. An Editor can add images under Media and tags.', 'মিডিয়া লাইব্রেরি খালি। একজন Editor “মিডিয়া ও ট্যাগ” থেকে ছবি যোগ করতে পারেন।')}</p>`,
      onOpen: (dialog) => dialog.addEventListener('click', (event) => {
        const el = /** @type {HTMLElement | null} */ (/** @type {Element} */ (event.target).closest('[data-media]'));
        if (!el) return;
        picked = library.media.find((m) => m.id === el.dataset.media) ?? null;
        dialog.close();
      }),
    });
    return picked;
  }

  /**
   * Saves pending edits first, so the step applies to what is on screen.
   * @param {import('../api.js').WorkflowAction} action
   * @param {string} done
   */
  async function step(action, done, note = '') {
    if (!item) return;
    // Kept even if the step fails, so a retry does not look like someone else's change.
    if (canEdit() && isDirty()) await use(await save());
    await use(await api.contentAction(item, action, note));
    toast(done);
  }

  onAction(root, {
    save: async () => {
      if (item && !isDirty()) return toast(t('Nothing has changed.', 'কোনো কিছু বদলায়নি।'));
      await use(await save());
      toast(t('Saved.', 'সেভ হয়েছে।'));
    },
    submit: () => step('submit', t('Sent for review.', 'রিভিউতে পাঠানো হয়েছে।')),
    withdraw: () => step('withdraw', t('Moved back to draft.', 'ড্রাফটে ফেরানো হয়েছে।')),
    publish: () => step('publish', t('Approved and published.', 'অনুমোদন করে পাবলিশ করা হয়েছে।')),
    share_preview: () => step('share_preview', t('Preview shared. Choose which clients can open it.', 'প্রিভিউ শেয়ার হয়েছে। কোন ক্লায়েন্ট দেখবেন তা বেছে নিন।')),
    unshare_preview: () => step('unshare_preview', t('The preview is no longer shared.', 'প্রিভিউ আর শেয়ার করা নেই।')),
    restore: () => step('restore', t('Restored as a draft.', 'ড্রাফট হিসেবে ফিরিয়ে আনা হয়েছে।')),
    chooseClients: async () => {
      if (!item) return;
      const { id } = item;
      const done = await openDialog({
        title: t('Choose clients', 'ক্লায়েন্ট বাছুন'),
        body: clients.length
          ? `<p>${t('Only these clients can open the page and its preview. The change applies at once.', 'শুধু এই ক্লায়েন্টরা পেজ ও প্রিভিউ দেখতে পারবেন। বদল সাথে সাথে কার্যকর হয়।')}</p><div class="max-h-80 space-y-3 overflow-y-auto">${clients.map((c) => `<label class="flex items-start gap-2.5"><input type="checkbox" class="mt-1 h-4 w-4 accent-brand-400" name="${c.id}"${c.assigned ? ' checked' : ''}><span><span class="font-medium text-cms-strong">${esc(c.name)}</span><span class="block text-xs text-cms-muted">${esc(c.email)}${c.status === 'invited' ? ` · ${t('invited', 'আমন্ত্রিত')}` : c.status === 'inactive' ? ` · ${t('inactive', 'নিষ্ক্রিয়')}` : ''}</span></span></label>`).join('')}</div>`
          : `<p>${t('There are no clients yet. A Super Admin can invite them under Users.', 'এখনো কোনো ক্লায়েন্ট নেই। একজন Super Admin “ইউজার” থেকে আমন্ত্রণ দিতে পারেন।')}</p>`,
        submit: clients.length ? t('Save access', 'অ্যাক্সেস সেভ করুন') : undefined,
        onSubmit: (values) => api.clientAccessSave(id, Object.keys(values)),
      });
      if (!done) return;
      clients = await api.clientAccess(id);
      renderClients();
      toast(t('Client access saved.', 'ক্লায়েন্ট অ্যাক্সেস সেভ হয়েছে।'));
    },
    requestChanges: async () => {
      await openDialog({
        title: t('Ask for changes', 'বদলাতে বলুন'),
        body: `<label class="block"><span class="cms-label">${t('What should the author change?', 'লেখককে কী বদলাতে হবে?')}</span><textarea class="cms-input" name="note" rows="4" maxlength="1000" required></textarea></label>`,
        submit: t('Send back to draft', 'ড্রাফটে ফেরত দিন'),
        onSubmit: ({ note }) => step('request_changes', t('Sent back to the author.', 'লেখকের কাছে ফেরত পাঠানো হয়েছে।'), note),
      });
    },
    unpublish: async () => {
      if (await confirmDialog(t('Unpublish this item?', 'আনপাবলিশ করবেন?'), t('Visitors will no longer be able to open it. The text stays here as a draft.', 'ভিজিটররা আর এটি খুলতে পারবেন না। লেখাটি এখানে ড্রাফট হিসেবে থাকবে।'), t('Unpublish', 'আনপাবলিশ'))) {
        await step('unpublish', t('Unpublished.', 'আনপাবলিশ করা হয়েছে।'));
      }
    },
    delete: async () => {
      if (!item || !(await confirmDialog(t('Delete this item?', 'ডিলিট করবেন?'), t('It is taken offline at once. You can restore it from the Deleted filter.', 'এটি সাথে সাথে সাইট থেকে সরে যাবে। “ডিলিট করা” ফিল্টার থেকে ফিরিয়ে আনা যাবে।'), t('Delete', 'ডিলিট')))) return;
      await api.contentAction(item, 'delete');
      saved = JSON.stringify(form);
      toast(t('Deleted.', 'ডিলিট হয়েছে।'));
      ctx.go('#/content');
    },
    pickCover: async () => {
      const media = await pickMedia();
      if (!media) return;
      form.data.cover_url = media.url;
      renderMain();
      markDirty();
    },
    clearCover: () => {
      delete form.data.cover_url;
      renderMain();
      markDirty();
    },
    insertImage: async () => {
      const at = /** @type {HTMLTextAreaElement} */ (root.querySelector('#f-body')).selectionEnd;
      const media = await pickMedia();
      if (!media) return;
      form.body = `${form.body.slice(0, at)}\n\n![${(media.alt || media.name).replace(/[[\]]/g, '')}](${media.url})\n\n${form.body.slice(at)}`;
      renderMain();
      markDirty();
    },
    viewVersion: (el) => {
      const v = versions.find((x) => x.version_no === Number(el.dataset.version));
      if (v) void openDialog({ title: `v${v.version_no}: ${v.title}`, body: `<p class="text-cms-muted">${esc(v.excerpt)}</p><p class="text-xs">${VISIBILITY[v.visibility].label()}</p><div class="cms-prose max-h-96 overflow-y-auto">${renderMarkdown(v.body)}</div>` });
    },
    rollback: async (el) => {
      const v = versions.find((x) => x.version_no === Number(el.dataset.version));
      if (!v || !item) return;
      const goesLive = v.approved && item.live_version !== null && item.can.unpublish;
      const lost = isDirty() ? ` ${t('Your unsaved changes will be lost.', 'সেভ না করা বদলগুলো মুছে যাবে।')}` : '';
      const text = goesLive
        ? t('This version was approved before, so it goes live right away.', 'এই ভার্সনটি আগে অনুমোদিত, তাই সাথে সাথে লাইভ হবে।')
        : t('It becomes the current draft. Nothing changes for visitors until it is approved.', 'এটি বর্তমান ড্রাফট হবে। অনুমোদন না হওয়া পর্যন্ত ভিজিটরদের জন্য কিছু বদলাবে না।');
      if (!(await confirmDialog(t(`Roll back to v${v.version_no}?`, `v${v.version_no}-এ ফিরবেন?`), text + lost, t('Roll back', 'রোলব্যাক'), false))) return;
      await use(await api.rollback(item, v.version_no));
      toast(goesLive ? t('Rolled back and live.', 'রোলব্যাক করে লাইভ করা হয়েছে।') : t('Rolled back to a draft.', 'রোলব্যাক করে ড্রাফট করা হয়েছে।'));
    },
  }, ctx.signal);

  render();
  return { render, isDirty };
}
