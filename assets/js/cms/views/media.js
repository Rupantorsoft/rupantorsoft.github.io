// @ts-check
/** Media library and taxonomy. Authors can look; Editors and Super Admins can change. */

import { api } from '../api.js';
import { formatNumber, t } from '../text.js';
import { confirmDialog, emptyState, esc, icon, onAction, openDialog, pageHeader, toast } from '../ui.js';

/** @type {import('../app.js').ViewFactory} */
export default async function mediaView(root, ctx) {
  let library = await api.library();
  const refresh = async () => {
    library = await api.library();
    render();
  };

  const mediaCard = (/** @type {import('../api.js').Media} */ m) => `<li class="cms-panel overflow-hidden">
    <img src="${esc(m.url)}" alt="${esc(m.alt)}" loading="lazy" class="h-36 w-full bg-cms-raised object-contain">
    <div class="p-4"><p class="truncate font-semibold text-cms-strong" title="${esc(m.name)}">${esc(m.name)}</p><p class="truncate text-xs leading-5 text-cms-muted" title="${esc(m.url)}">${esc(m.url)}</p>
    <div class="mt-3 flex gap-4 text-sm font-medium">${ctx.has('media', 'update') ? `<button type="button" class="text-cms-accent hover:underline" data-do="editMedia" data-id="${m.id}">${t('Edit', 'এডিট')}</button>` : ''}${ctx.has('media', 'delete') ? `<button type="button" class="text-cms-bad hover:underline" data-do="deleteMedia" data-id="${m.id}">${t('Delete', 'ডিলিট')}</button>` : ''}</div></div></li>`;

  const termList = (/** @type {'category' | 'tag'} */ kind, /** @type {string} */ title) => `<section class="cms-panel p-5">
    <div class="mb-3 flex items-center justify-between"><h2 class="font-semibold">${title}</h2>${ctx.has('taxonomy', 'create') ? `<button type="button" class="cms-btn px-3 py-1.5" data-do="editTerm" data-kind="${kind}">${icon('plus')}${t('Add', 'যোগ করুন')}</button>` : ''}</div>
    <ul>${library.terms.filter((term) => term.kind === kind).map((term) => `<li class="flex items-center justify-between gap-3 border-t border-cms-line py-2.5 text-sm"><span><span class="font-medium text-cms-strong">${esc(term.name)}</span> <span class="text-cms-muted">· ${t(`used ${term.uses}×`, `${formatNumber(term.uses)}টিতে`)}</span></span>
      <span class="flex gap-4 font-medium">${ctx.has('taxonomy', 'update') ? `<button type="button" class="text-cms-accent hover:underline" data-do="editTerm" data-id="${term.id}" data-kind="${kind}">${t('Rename', 'নাম বদলান')}</button>` : ''}${ctx.has('taxonomy', 'delete') ? `<button type="button" class="text-cms-bad hover:underline" data-do="deleteTerm" data-id="${term.id}">${t('Delete', 'ডিলিট')}</button>` : ''}</span></li>`).join('') || `<li>${emptyState(t('Nothing here yet.', 'এখনো কিছু নেই।'))}</li>`}</ul></section>`;

  function render() {
    root.innerHTML = `${pageHeader(t('Media and tags', 'মিডিয়া ও ট্যাগ'), t('Images for covers and text, and the labels that group content.', 'কভার ও লেখার ছবি, আর কনটেন্ট সাজানোর ক্যাটাগরি ও ট্যাগ।'),
      ctx.has('media', 'create') ? `<button type="button" class="cms-btn-primary" data-do="editMedia">${icon('plus')}${t('Add image', 'ছবি যোগ করুন')}</button>` : '')}
      ${library.media.length ? `<ul class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">${library.media.map(mediaCard).join('')}</ul>` : `<div class="cms-panel">${emptyState(t('No images yet.', 'এখনো কোনো ছবি নেই।'))}</div>`}
      <div class="mt-8 grid items-start gap-6 lg:grid-cols-2">${termList('category', t('Categories', 'ক্যাটাগরি'))}${termList('tag', t('Tags', 'ট্যাগ'))}</div>`;
  }

  const input = (/** @type {string} */ name, /** @type {string} */ label, /** @type {string} */ value, attrs = '') =>
    `<label class="block"><span class="cms-label">${label}</span><input class="cms-input" name="${name}" value="${esc(value)}" ${attrs}></label>`;

  onAction(root, {
    editMedia: async (el) => {
      const m = library.media.find((x) => x.id === el.dataset.id);
      const done = await openDialog({
        title: m ? t('Edit image', 'ছবি এডিট') : t('Add image', 'ছবি যোগ করুন'),
        body: `${input('url', t('Address', 'ঠিকানা'), m?.url ?? '', m ? 'readonly' : 'required placeholder="/assets/img/… or https://…"')}
          ${m ? '' : `<p class="cms-hint">${t('An image already on this site, or an https:// link.', 'এই সাইটে থাকা ছবি, অথবা https:// লিংক।')}</p>`}
          ${input('name', t('Name', 'নাম'), m?.name ?? '', 'required maxlength="120"')}
          ${input('alt', t('Description for screen readers', 'স্ক্রিন রিডারের জন্য বিবরণ'), m?.alt ?? '', 'maxlength="300"')}`,
        submit: t('Save', 'সেভ করুন'),
        onSubmit: ({ url, name, alt }) => api.mediaSave(m?.id ?? null, url.trim(), name, alt),
      });
      if (!done) return;
      await refresh();
      toast(t('Saved.', 'সেভ হয়েছে।'));
    },
    deleteMedia: async (el) => {
      const m = library.media.find((x) => x.id === el.dataset.id);
      if (!m || !(await confirmDialog(t('Delete this image?', 'ছবিটি ডিলিট করবেন?'), t(`“${m.name}” leaves the library. The file itself is not touched.`, `“${m.name}” লাইব্রেরি থেকে সরে যাবে। মূল ফাইলটি থাকবে।`), t('Delete', 'ডিলিট')))) return;
      await api.mediaDelete(m.id);
      await refresh();
      toast(t('Deleted.', 'ডিলিট হয়েছে।'));
    },
    editTerm: async (el) => {
      const term = library.terms.find((x) => x.id === el.dataset.id);
      const kind = el.dataset.kind ?? 'tag';
      const done = await openDialog({
        title: term ? t('Rename', 'নাম বদলান') : kind === 'tag' ? t('New tag', 'নতুন ট্যাগ') : t('New category', 'নতুন ক্যাটাগরি'),
        body: input('name', t('Name', 'নাম'), term?.name ?? '', 'required maxlength="60"'),
        submit: t('Save', 'সেভ করুন'),
        onSubmit: ({ name }) => api.termSave(term?.id ?? null, kind, name),
      });
      if (!done) return;
      await refresh();
      toast(t('Saved.', 'সেভ হয়েছে।'));
    },
    deleteTerm: async (el) => {
      const term = library.terms.find((x) => x.id === el.dataset.id);
      if (!term || !(await confirmDialog(t(`Delete “${term.name}”?`, `“${term.name}” ডিলিট করবেন?`), t(`Content that uses it (${term.uses}) loses this label.`, `${formatNumber(term.uses)}টি কনটেন্ট থেকে সরে যাবে।`), t('Delete', 'ডিলিট')))) return;
      await api.termDelete(term.id);
      await refresh();
      toast(t('Deleted.', 'ডিলিট হয়েছে।'));
    },
  }, ctx.signal);

  render();
  return { render };
}
