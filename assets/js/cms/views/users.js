// @ts-check
/** User directory (Super Admin): invite people, change roles, turn access on or off, see signed-in devices. */

import { api } from '../api.js';
import { ROLES, STATUSES, TYPES } from '../schema.js';
import { formatDate, formatDateTime, formatNumber, t } from '../text.js';
import { confirmDialog, emptyState, esc, icon, onAction, openDialog, optionsHtml, pageHeader, roleBadge, toast, toastError } from '../ui.js';

/** @type {Record<import('../api.js').Member['status'], { label: () => string, tone: string }>} */
const STATUS = {
  active: { label: () => t('Active', 'সক্রিয়'), tone: 'text-cms-ok' },
  invited: { label: () => t('Invited', 'আমন্ত্রিত'), tone: 'text-cms-warn' },
  inactive: { label: () => t('Inactive', 'নিষ্ক্রিয়'), tone: 'text-cms-muted' },
};

const roleOptions = (/** @type {string} */ selected) => optionsHtml(Object.entries(ROLES).map(([key, role]) => [key, role.label()]), selected);

/** "Chrome on macOS" from a user agent. @param {string | null} ua */
function device(ua) {
  const find = (/** @type {[RegExp, string][]} */ list) => list.find(([re]) => re.test(ua ?? ''))?.[1];
  const browser = find([[/Edg\//, 'Edge'], [/OPR\//, 'Opera'], [/Firefox\//, 'Firefox'], [/Chrome\//, 'Chrome'], [/Safari\//, 'Safari']]);
  const os = find([[/iPhone|iPad/, 'iOS'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X/, 'macOS'], [/Linux/, 'Linux']]);
  return browser || os ? [browser, os].filter(Boolean).join(' · ') : t('Unknown device', 'অজানা ডিভাইস');
}

/** @type {import('../app.js').ViewFactory} */
export default async function usersView(root, ctx) {
  let { members } = await api.users();
  let search = '';
  const refresh = async () => {
    ({ members } = await api.users());
    renderRows();
  };
  const find = (/** @type {HTMLElement} */ el) => /** @type {import('../api.js').Member} */ (members.find((m) => m.id === el.dataset.id));

  const row = (/** @type {import('../api.js').Member} */ m) => {
    const self = m.id === ctx.me.id;
    return `<tr class="${m.status === 'inactive' ? 'opacity-70' : ''}">
      <td class="min-w-52"><span class="font-semibold text-cms-strong">${esc(m.name)}</span>${self ? ` <span class="text-xs text-cms-muted">(${t('you', 'আপনি')})</span>` : ''}<span class="block text-xs text-cms-muted">${esc(m.email)}</span></td>
      <td>${self ? roleBadge(m.role) : `<select class="cms-input w-40 py-1.5" data-role data-id="${m.id}" aria-label="${t('Role of', 'রোল:')} ${esc(m.name)}">${roleOptions(m.role)}</select>`}</td>
      <td><span class="cms-badge ${STATUS[m.status].tone}">${STATUS[m.status].label()}</span></td>
      <td class="whitespace-nowrap">${m.sessions ? `<button type="button" class="font-medium text-cms-accent hover:underline" data-do="sessions" data-id="${m.id}">${t(`${m.sessions} active`, `${formatNumber(m.sessions)}টি চালু`)}</button>` : '<span class="text-cms-muted">—</span>'}</td>
      <td class="whitespace-nowrap text-cms-muted">${m.last_seen_at ? formatDateTime(m.last_seen_at) : `${t('Added', 'যোগ')} ${formatDate(m.created_at)}`}</td>
      <td class="whitespace-nowrap text-right">${m.role === 'client' ? `<button type="button" class="cms-btn mr-2 px-3 py-1.5" data-do="pages" data-id="${m.id}">${t('Pages', 'পেজ')}</button>` : ''}${self ? '' : m.status === 'inactive'
        ? `<button type="button" class="cms-btn px-3 py-1.5" data-do="activate" data-id="${m.id}">${t('Activate', 'সক্রিয় করুন')}</button>`
        : `<button type="button" class="cms-btn-danger px-3 py-1.5" data-do="deactivate" data-id="${m.id}">${m.status === 'invited' ? t('Revoke invite', 'আমন্ত্রণ বাতিল') : t('Deactivate', 'নিষ্ক্রিয় করুন')}</button>`}</td>
    </tr>`;
  };

  function renderRows() {
    const shown = members.filter((m) => `${m.name} ${m.email} ${ROLES[m.role].label()}`.toLowerCase().includes(search.toLowerCase()));
    /** @type {HTMLElement} */ (root.querySelector('[data-table]')).innerHTML = shown.length
      ? `<table class="cms-table"><thead><tr>${[t('Person', 'ব্যক্তি'), t('Role', 'রোল'), t('Status', 'অবস্থা'), t('Sessions', 'সেশন'), t('Last seen', 'শেষ দেখা')].map((h) => `<th scope="col">${h}</th>`).join('')}<th><span class="sr-only">${t('Actions', 'কাজ')}</span></th></tr></thead><tbody>${shown.map(row).join('')}</tbody></table>`
      : emptyState(t('Nobody matches this search.', 'এই নামে কাউকে পাওয়া যায়নি।'));
  }

  function render() {
    root.innerHTML = `${pageHeader(t('Users', 'ইউজার'), t('People with a CMS role. A change applies from their next click.', 'যাঁদের CMS রোল আছে। বদল করলে তাঁদের পরের ক্লিক থেকেই কার্যকর হয়।'),
      `<button type="button" class="cms-btn-primary" data-do="invite">${icon('plus')}${t('Invite user', 'ইউজার আমন্ত্রণ')}</button>`)}
      <input class="cms-input mb-4 max-w-sm" type="search" data-search value="${esc(search)}" placeholder="${t('Search by name, email or role', 'নাম, ইমেইল বা রোল দিয়ে খুঁজুন')}" aria-label="${t('Search', 'খুঁজুন')}">
      <div class="cms-panel overflow-x-auto" data-table></div>`;
    renderRows();
  }

  root.addEventListener('input', (event) => {
    const el = /** @type {HTMLInputElement} */ (event.target);
    if (!el.matches('[data-search]')) return;
    search = el.value.trim();
    renderRows();
  }, { signal: ctx.signal });

  root.addEventListener('change', async (event) => {
    const el = /** @type {HTMLSelectElement} */ (event.target);
    if (!el.matches('[data-role]')) return;
    const m = find(el);
    const role = ROLES[/** @type {import('../api.js').Role} */ (el.value)];
    try {
      if (await confirmDialog(t(`Make ${m.name} ${role.label()}?`, `${m.name}-কে ${role.label()} করবেন?`), role.hint(), t('Change role', 'রোল বদলান'), false)) {
        await api.userUpdate(m.id, { role: el.value });
        toast(t('Role changed.', 'রোল বদলানো হয়েছে।'));
      }
      await refresh();
    } catch (error) {
      toastError(error);
      renderRows();
    }
  }, { signal: ctx.signal });

  onAction(root, {
    invite: async () => {
      const done = await openDialog({
        title: t('Invite user', 'ইউজার আমন্ত্রণ'),
        body: `<label class="block"><span class="cms-label">${t('Name', 'নাম')}</span><input class="cms-input" name="name" required maxlength="120" autocomplete="off"></label>
          <label class="block"><span class="cms-label">${t('Email', 'ইমেইল')}</span><input class="cms-input" name="email" type="email" required autocomplete="off"></label>
          <label class="block"><span class="cms-label">${t('Role', 'রোল')}</span><select class="cms-input" name="role">${roleOptions('author')}</select></label>
          <ul class="space-y-1 text-xs text-cms-muted">${Object.values(ROLES).map((r) => `<li><strong class="text-cms-text">${r.label()}:</strong> ${r.hint()}</li>`).join('')}</ul>`,
        submit: t('Add invitation', 'আমন্ত্রণ যোগ করুন'),
        onSubmit: ({ email, name, role }) => api.userInvite(email, name, role),
      });
      if (!done) return;
      await refresh();
      const link = `${location.origin}/admin/cms/`;
      await openDialog({
        title: t('Now send them the link', 'এবার লিংকটি পাঠান'),
        body: `<p>${t(`No email is sent automatically. Ask ${esc(done.name)} to open this link and sign in, or sign up, with ${esc(done.email)}.`, `কোনো ইমেইল নিজে থেকে যায় না। ${esc(done.name)}-কে এই লিংক খুলে ${esc(done.email)} দিয়ে লগইন বা সাইন আপ করতে বলুন।`)}</p>
          <input class="cms-input" readonly value="${esc(link)}" aria-label="${t('Link', 'লিংক')}">`,
        onOpen: (dialog) => /** @type {HTMLInputElement} */ (dialog.querySelector('input')).select(),
      });
    },
    activate: async (el) => {
      await api.userUpdate(find(el).id, { active: true });
      await refresh();
      toast(t('Access is on.', 'অ্যাক্সেস চালু হয়েছে।'));
    },
    deactivate: async (el) => {
      const m = find(el);
      if (!(await confirmDialog(t(`Turn off access for ${m.name}?`, `${m.name}-এর অ্যাক্সেস বন্ধ করবেন?`), t('They lose the CMS and client-only pages at once. Their content stays, and other Rupantorsoft products are not affected.', 'সাথে সাথে CMS আর ক্লায়েন্ট পেজের অ্যাক্সেস চলে যাবে। কনটেন্ট থেকে যাবে, অন্য Rupantorsoft সফটওয়্যারে প্রভাব পড়বে না।'), t('Turn off', 'বন্ধ করুন')))) return;
      await api.userUpdate(m.id, { active: false });
      await refresh();
      toast(t('Access is off.', 'অ্যাক্সেস বন্ধ হয়েছে।'));
    },
    pages: async (el) => {
      const m = find(el);
      const pages = await api.clientPages(m.id);
      void openDialog({
        title: t(`Pages for ${m.name}`, `${m.name} যেসব পেজ দেখতে পারবেন`),
        body: `${pages.length ? `<ul>${pages.map((p) => `<li class="border-t border-cms-line py-3 first:border-0"><a class="font-medium text-cms-accent hover:underline" href="#/content/${p.id}">${esc(p.title)}</a><p class="text-xs leading-5 text-cms-muted">${TYPES[p.type].label()} · ${p.live ? t('Live', 'লাইভ') : p.preview_shared ? t('Preview shared', 'প্রিভিউ দেওয়া') : `${STATUSES[p.status].label()}, ${t('not visible yet', 'এখনো দেখা যাচ্ছে না')}`}</p></li>`).join('')}</ul>` : `<p>${t('Nothing is assigned yet.', 'এখনো কিছু দেওয়া হয়নি।')}</p>`}
          <p class="cms-hint">${t('To give access, open a client-only item and press Choose clients.', 'অ্যাক্সেস দিতে একটি “শুধু ক্লায়েন্ট” কনটেন্ট খুলে “ক্লায়েন্ট বাছুন” চাপুন।')}</p>`,
        onOpen: (dialog) => dialog.addEventListener('click', (event) => {
          if (/** @type {Element} */ (event.target).closest('a')) dialog.close();
        }),
      });
    },
    sessions: async (el) => {
      const m = find(el);
      const sessions = await api.userSessions(m.id);
      void openDialog({
        title: t(`Active sessions: ${m.name}`, `চালু সেশন: ${m.name}`),
        body: `<ul>${sessions.map((s) => `<li class="border-t border-cms-line py-3 first:border-0"><p class="font-medium text-cms-strong">${esc(device(s.user_agent))}</p><p class="text-xs leading-5 text-cms-muted">${t('Last active', 'শেষ সক্রিয়')} ${formatDateTime(s.last_active_at)}<br>${t('Signed in', 'লগইন')} ${formatDateTime(s.created_at)}${s.ip ? ` · IP ${esc(s.ip)}` : ''}</p></li>`).join('')}</ul>
          <p class="cms-hint">${t('Includes sign-ins to Post Pilot, ReachFlow and BazarOS, because they share one account.', 'Post Pilot, ReachFlow ও BazarOS-এর লগইনও এখানে থাকে, কারণ সবগুলোর অ্যাকাউন্ট একই।')}</p>`,
      });
    },
  }, ctx.signal);

  render();
  return { render };
}
