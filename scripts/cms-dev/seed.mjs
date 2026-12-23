/**
 * Sample data for local work. It exists only in the in-memory database of
 * `npm run cms:dev` and in the tests, and is never sent to Supabase.
 *
 * Content goes in through the same API the dashboard uses, so its versions,
 * workflow states and audit log are real.
 */

import { callRpc } from './db.mjs';

const uuid = (/** @type {number} */ n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Accounts the Role Switcher can act as. `outsider` has an account but no CMS role. */
export const USERS = {
  super_admin: { id: uuid(1), email: 'superadmin@example.com', name: 'Nusrat Jahan' },
  editor: { id: uuid(2), email: 'editor@example.com', name: 'Tanvir Hasan' },
  author: { id: uuid(3), email: 'author@example.com', name: 'Mim Akter' },
  client: { id: uuid(4), email: 'client@example.com', name: 'Arif Chowdhury' },
  client_two: { id: uuid(6), email: 'client.two@example.com', name: 'Farzana Islam' },
  outsider: { id: uuid(5), email: 'visitor@example.com', name: 'Sadia Rahman' },
};

const ASSETS = [
  ['/assets/img/logo-720.webp', 'Rupantorsoft logo', 'Rupantorsoft logo'],
  ['/assets/img/games/tong-er-adda/feature.webp', 'Tong-er Adda feature graphic', 'Tong-er Adda, a tea-stall merge game'],
  ['/assets/img/games/tong-er-adda/01-stall.webp', 'Tong-er Adda: stall', 'The tea stall in Tong-er Adda'],
  ['/assets/img/games/tong-er-adda/02-monsoon.webp', 'Tong-er Adda: monsoon', 'The stall during the monsoon'],
  ['/assets/img/games/tong-er-adda/05-sylhet.webp', 'Tong-er Adda: Sylhet', 'The Sylhet tea garden level'],
];

/**
 * `by` writes the item; `state` is how far it has moved through the workflow.
 * @type {{ by: 'super_admin' | 'editor' | 'author', state: 'draft' | 'review' | 'published', terms?: string[], share?: boolean, clients?: ('client' | 'client_two')[], edit?: Record<string, unknown>, item: Record<string, unknown> }[]}
 */
const CONTENT = [
  {
    by: 'editor', state: 'published', terms: ['Company'],
    item: {
      type: 'page', slug: 'about', title: 'About Rupantorsoft', excerpt: 'A small software team from Bangladesh that turns ideas into working products.',
      body: '## What we do\n\nWe design, build and launch software: **MVPs**, mobile apps, web apps and workflow automation.\n\n- Free first consultation\n- Clear, written pricing\n- A progress update every week\n- The source code is yours\n\n[Talk to us](/#contact)',
      data: { seo_description: 'Rupantorsoft designs and builds software for businesses in Bangladesh and abroad.' },
    },
    edit: { excerpt: 'A software team from Bangladesh that turns ideas into working products.' },
  },
  {
    by: 'editor', state: 'published', terms: ['Company'],
    item: { type: 'page', slug: 'how-we-work', title: 'How we work', excerpt: 'From first call to launch in three steps.', body: '## 1. Understand the idea\n\nWe start with a free call and write down what the product must do.\n\n## 2. Design and plan\n\nYou see clickable screens and a fixed plan before we build.\n\n## 3. Build and launch\n\nWe ship every week, launch together, and stay on for support.' },
  },
  {
    by: 'super_admin', state: 'published', terms: ['Client resources'], clients: ['client', 'client_two'],
    item: { type: 'page', slug: 'client-handbook', visibility: 'client', title: 'Client handbook', excerpt: 'How to report issues, request changes and reach us.', body: '## Reporting an issue\n\nSend a screenshot and the steps that led to it. We answer within 24 hours.\n\n## Change requests\n\nEvery change gets a short written estimate before work starts.' },
  },
  {
    by: 'super_admin', state: 'published', terms: ['Client resources'], clients: ['client'],
    item: { type: 'page', slug: 'project-dashboard', visibility: 'client', title: 'Project dashboard: sample shop app', excerpt: 'Current sprint, what is done and what comes next.', body: '## This week\n\n- Checkout screen finished\n- Stock sync in testing\n- Bangla receipts in design\n\n## Next milestone\n\nBeta build for five test shops.' },
  },
  {
    by: 'super_admin', state: 'published', terms: ['Client resources'], clients: ['client_two'],
    item: { type: 'page', slug: 'project-dashboard-booking', visibility: 'client', title: 'Project dashboard: sample booking site', excerpt: 'Design review and the plan for the first release.', body: '## This week\n\n- Home page design approved\n- Booking form in progress\n\n## Next milestone\n\nFirst clickable version for review.' },
  },
  {
    by: 'editor', state: 'published', terms: ['Case study', 'SaaS'],
    item: {
      type: 'case_study', slug: 'bazaros', title: 'BazarOS: a shop’s accounts on one screen', excerpt: 'POS, stock, credit book and cash for small shops in Bangladesh.',
      body: '## The problem\n\nMost small shops keep sales, stock and credit in separate notebooks.\n\n## What we built\n\nOne Bangla-first app for sales, stock, customer credit and the daily cash closing. It installs on a phone and keeps working on a slow connection.',
      data: { client: 'Rupantorsoft (own product)', industry: 'Retail', services: 'Product design, web app, billing', result: 'Sales, stock and credit in one place', live_url: '/saas/bazaros' },
    },
  },
  {
    by: 'editor', state: 'published', terms: ['Case study', 'Game'],
    item: {
      type: 'case_study', slug: 'tong-er-adda', visibility: 'authenticated', title: 'Tong-er Adda: a merge game from a tea stall', excerpt: 'How we designed a small Android game around a Bangladeshi tea stall.',
      body: '## The idea\n\nA merge game that feels like home: tea, rain and conversation.\n\n![The stall during the monsoon](/assets/img/games/tong-er-adda/02-monsoon.webp)\n\n## What we learned\n\nLocal detail kept testers playing longer than extra levels did.',
      data: { cover_url: '/assets/img/games/tong-er-adda/feature.webp', client: 'Rupantorsoft (own product)', industry: 'Games', services: 'Game design, Android', live_url: '/games/tong-er-adda' },
    },
  },
  {
    by: 'author', state: 'review', share: true, terms: ['Case study', 'SaaS'], clients: ['client'],
    item: { type: 'case_study', slug: 'post-pilot', visibility: 'client', title: 'Post Pilot: 30 days of posts in 5 minutes', excerpt: 'An AI autopilot for Facebook Pages.', body: '## The problem\n\nPage owners know they should post every day, and rarely have the time.\n\n## What we built\n\nA planner that writes a month of posts, which the owner reviews and schedules.', data: { client: 'Rupantorsoft (own product)', industry: 'Marketing', services: 'AI, web app' } },
  },
  {
    by: 'author', state: 'published', terms: ['Guides', 'MVP'],
    item: { type: 'post', slug: 'what-is-an-mvp', title: 'What is an MVP, and what should yours include?', excerpt: 'Build the smallest version that proves your idea.', body: 'An MVP is the smallest product that lets a real customer do the one thing they came for.\n\n## Start with one job\n\nWrite down the single task your customer must finish. Everything else can wait.\n\n## Leave these out\n\n- Admin reports nobody asked for\n- A second user type\n- Settings screens' },
  },
  {
    by: 'author', state: 'review', terms: ['Guides', 'Automation'],
    item: { type: 'post', slug: 'automate-your-workflow', title: 'Five office tasks worth automating first', excerpt: 'Start where the same copy and paste happens every day.', body: '## Look for repetition\n\nIf someone copies the same data twice a day, start there.\n\n1. Invoices\n2. Stock alerts\n3. Appointment reminders\n4. Weekly reports\n5. Customer follow-ups' },
  },
  {
    by: 'author', state: 'draft', terms: ['Guides'],
    item: { type: 'post', slug: 'choosing-a-software-partner', title: 'How to choose a software partner', excerpt: 'Questions to ask before you sign.', body: '## Ask who owns the code\n\nThe answer should be: you.' },
  },
  {
    by: 'editor', state: 'published',
    item: { type: 'pricing', slug: 'starter', title: 'Starter', excerpt: 'A landing page or a small website.', data: { price_usd: 300, price_bdt: 35000, billing: 'one_time', features: 'Up to 5 pages\nBangla and English\n1 month of support', cta_label: 'Get started', cta_url: '/#contact', sort_order: 1 } },
  },
  {
    by: 'editor', state: 'published',
    item: { type: 'pricing', slug: 'mvp-launch', title: 'MVP Launch', excerpt: 'A working first version of your product.', data: { price_usd: 2000, billing: 'one_time', features: 'Web or Android app\nLogin and admin dashboard\nWeekly updates\n3 months of support', cta_label: 'Plan your MVP', cta_url: '/#contact', highlighted: true, sort_order: 2 } },
  },
  {
    by: 'editor', state: 'draft',
    item: { type: 'pricing', slug: 'care-plan', title: 'Care plan', excerpt: 'Hosting, fixes and small changes.', data: { price_usd: 100, price_bdt: 12000, billing: 'monthly', features: 'Hosting and backups\nSecurity updates\n5 hours of changes', cta_label: 'Ask about it', cta_url: '/#contact', sort_order: 3 } },
  },
];

/** @param {import('@electric-sql/pglite').PGlite} db */
export async function seed(db) {
  for (const user of Object.values(USERS)) {
    await db.query('insert into auth.users (id, email, email_confirmed_at) values ($1, $2, now())', [user.id, user.email]);
  }
  await db.exec(`
    insert into auth.sessions (user_id, created_at, refreshed_at, user_agent, ip) values
      ('${USERS.super_admin.id}', now() - interval '2 days', (now() - interval '4 minutes') at time zone 'utc', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/143.0 Safari/537.36', '203.0.113.10'),
      ('${USERS.super_admin.id}', now() - interval '6 days', (now() - interval '1 day') at time zone 'utc', 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36', '203.0.113.24'),
      ('${USERS.editor.id}', now() - interval '1 day', (now() - interval '35 minutes') at time zone 'utc', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0', '198.51.100.7'),
      ('${USERS.client.id}', now() - interval '3 days', (now() - interval '2 hours') at time zone 'utc', 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 Version/19.1 Mobile/15E148 Safari/604.1', '192.0.2.44');
  `);

  // The first Super Admin is added by hand, exactly as in production (see the README).
  await db.query(`insert into cms.members (email, name, role) values ($1, $2, 'super_admin')`, [USERS.super_admin.email, USERS.super_admin.name]);
  const as = (/** @type {keyof typeof USERS} */ who, /** @type {string} */ fn, /** @type {Record<string, unknown>} */ args = {}) => callRpc(db, USERS[who].id, fn, args);
  await as('super_admin', 'cms_me');
  for (const role of /** @type {const} */ (['editor', 'author', 'client', 'client_two'])) {
    await as('super_admin', 'cms_user_invite', { p_email: USERS[role].email, p_name: USERS[role].name, p_role: role === 'client_two' ? 'client' : role });
    await as(role, 'cms_me');
  }
  await as('super_admin', 'cms_user_invite', { p_email: 'new.writer@example.com', p_name: 'Farhan Kabir', p_role: 'author' });
  await as('super_admin', 'cms_user_invite', { p_email: 'former.partner@example.com', p_name: 'Rezaul Karim', p_role: 'client' });
  const { rows } = await db.query(`select id from cms.members where email = 'former.partner@example.com'`);
  await as('super_admin', 'cms_user_update', { p_id: rows[0].id, p_active: false });

  for (const [url, name, alt] of ASSETS) await as('editor', 'cms_media_save', { p_id: null, p_url: url, p_name: name, p_alt: alt });
  for (const name of ['Company', 'Client resources', 'Case study', 'Guides']) await as('editor', 'cms_term_save', { p_id: null, p_kind: 'category', p_name: name });
  for (const name of ['SaaS', 'Game', 'MVP', 'Automation']) await as('editor', 'cms_term_save', { p_id: null, p_kind: 'tag', p_name: name });
  const { terms } = await as('editor', 'cms_library');

  for (const { by, state, terms: names = [], share, clients, edit, item } of CONTENT) {
    const term_ids = terms.filter((/** @type {{ name: string }} */ t) => names.includes(t.name)).map((/** @type {{ id: string }} */ t) => t.id);
    const payload = { ...item, term_ids };
    let saved = await as(by, 'cms_content_save', { p_id: null, p_item: payload });
    const act = async (/** @type {keyof typeof USERS} */ who, /** @type {string} */ action) => {
      saved = await as(who, 'cms_content_action', { p_id: saved.id, p_action: action, p_revision: saved.revision });
    };
    if (state !== 'draft') await act(by, 'submit');
    if (state === 'published') await act('editor', 'publish');
    if (edit) {
      saved = await as('editor', 'cms_content_save', { p_id: saved.id, p_item: { ...payload, ...edit }, p_revision: saved.revision });
      await act('editor', 'submit');
      await act('super_admin', 'publish');
    }
    if (share) await act('editor', 'share_preview');
    if (clients) {
      const { rows: members } = await db.query('select id from cms.members where email = any ($1)', [clients.map((c) => USERS[c].email)]);
      await as('editor', 'cms_client_access_save', { p_id: saved.id, p_members: members.map((m) => m.id) });
    }
  }

  // Spread the history over the past days so the dates look like real use.
  await db.exec(`
    alter table cms.audit_log disable trigger audit_append_only;
    update cms.audit_log set at = now() - ((select max(id) from cms.audit_log) - id) * interval '97 minutes' - interval '9 minutes';
    alter table cms.audit_log enable trigger audit_append_only;
    update cms.content c set created_at = x.first, updated_at = x.last,
        published_at = case when c.published_at is null then null else x.last end
      from (select entity_id, min(at) as first, max(at) as last from cms.audit_log group by entity_id) x
     where x.entity_id = c.id::text;
    update cms.versions v set created_at = x.at
      from (select entity_id, at, row_number() over (partition by entity_id order by id) as n
              from cms.audit_log where action in ('content.create', 'content.update', 'content.publish')) x
     where x.entity_id = v.content_id::text and x.n = v.version_no;
  `);
}
