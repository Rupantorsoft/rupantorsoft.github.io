/**
 * Post Pilot product page: interactive Studio demo.
 * - Prompt chips swap the chat, post preview (caption, image overlay,
 *   auto first comment) and the BST calendar slots.
 * - Below the lg breakpoint, tabs show one panel at a time.
 * All content is static sample data; nothing is sent anywhere.
 */
(() => {
  'use strict';

  const demo = document.querySelector('[data-demo]');
  if (!demo) return;

  const SCENARIOS = {
    hoodie: {
      prompt: 'আগামী ৩০ দিনের জন্য শীতের হুডি কালেকশনের পোস্ট বানাও। দিনে ২টা, পুরোটা বাংলায়, অফারগুলো হাইলাইট করো।',
      reply:
        'হয়ে গেছে! ✅ আপনার Brand DNA অনুযায়ী ৬০টি পোস্ট তৈরি করেছি — প্রোডাক্ট শোকেস, কাস্টমার রিভিউ আর অফার মিলিয়ে। আপনার অডিয়েন্স দুপুর ও রাতে বেশি অ্যাক্টিভ, তাই প্রতিদিন 12:30 PM ও 8:15 PM BST-তে শিডিউল করেছি।',
      page: 'Shitkal Fashion BD',
      initials: 'SF',
      avatar: ['from-sky-500', 'to-indigo-600'],
      when: 'আজ 8:15 PM BST',
      caption:
        'শীত এসে গেছে, আপনি রেডি তো? 🧣\n\nআমাদের নতুন প্রিমিয়াম ফ্লিস হুডি — নরম, গরম আর একদম ট্রেন্ডি। ৬টি রঙে, M থেকে XXL সাইজ।\n\n💰 দাম মাত্র ১,২৫০ টাকা\n🚚 সারা দেশে ক্যাশ অন ডেলিভারি\n\nঅর্ডার করতে এখনই ইনবক্স করুন 📩',
      overlay: 'শীতের অফার\n১,২৫০ টাকায় প্রিমিয়াম হুডি',
      image: ['from-sky-700', 'via-indigo-700', 'to-slate-900'],
      comment: '📦 সব রঙের ছবি আর সাইজ চার্ট দেখুন 👇 অর্ডার করতে পেজে মেসেজ দিন, ২৪ ঘণ্টার মধ্যে কনফার্ম।',
      campaign: 'শীতের হুডি ক্যাম্পেইন',
      total: '60',
      perDay: 2,
      lang: 'বাংলা',
      slots: [
        ['আজ', '12:30 PM', 'নতুন কালার লঞ্চ'],
        ['আজ', '8:15 PM', '১,২৫০ টাকার হুডি অফার'],
        ['কাল', '12:30 PM', 'কাস্টমার রিভিউ'],
        ['কাল', '8:15 PM', 'সাইজ গাইড ও কম্বো অফার'],
      ],
    },
    eid: {
      prompt: 'Eid flash sale er jonno next 7 din er post banao, din e 3ta, Banglish e. Urgency rakho.',
      reply:
        'Done! ✅ 21ta post ready — countdown, flash deal ar last-call mix kore. Eid er ager raat gulay apnar page e engagement beshi, tai 11:00 AM, 4:00 PM ar 9:30 PM BST te schedule korsi.',
      page: 'Eid Bazar Express',
      initials: 'EB',
      avatar: ['from-emerald-500', 'to-teal-700'],
      when: 'আজ 9:30 PM BST',
      caption:
        'Eid er age LAST CHANCE! 🌙✨\n\nSob panjabi te FLAT 30% OFF — shudhu ajker jonno. Stock limited, tai deri korben na!\n\n🛍️ Order korte comment e "EID" likhun\n🚚 Dhakay 24 ghontay delivery',
      overlay: 'FLAT 30% OFF\nEid Flash Sale',
      image: ['from-emerald-600', 'via-teal-700', 'to-slate-900'],
      comment: '⏰ Offer sesh hobe raat 11:59 e! Size ar color jante inbox korun 👉',
      campaign: 'ঈদ ফ্ল্যাশ সেল',
      total: '21',
      perDay: 3,
      lang: 'বাংলিশ',
      slots: [
        ['আজ', '11:00 AM', 'Countdown শুরু'],
        ['আজ', '4:00 PM', 'Panjabi 30% OFF'],
        ['আজ', '9:30 PM', 'Last call অফার'],
        ['কাল', '11:00 AM', 'Customer unboxing'],
      ],
    },
    tech: {
      prompt: 'Plan my tech page posts for the next 30 days. 1 post a day in English — reviews, quick tips and polls.',
      reply:
        'All set! ✅ 30 posts planned: 12 reviews, 10 quick tips and 8 polls. Your followers engage most late at night, so every post goes out at 9:00 PM BST.',
      page: 'Tech with Rafi',
      initials: 'TR',
      avatar: ['from-violet-500', 'to-fuchsia-600'],
      when: 'আজ 9:00 PM BST',
      caption:
        "I tested 5 budget earbuds under ৳3,000 so you don't have to 🎧\n\nThe winner might surprise you. Battery, mic and bass — all tested side by side.\n\nWhich pair are you using right now? 👇",
      overlay: 'TOP 5 EARBUDS\nUnder ৳3,000',
      image: ['from-violet-700', 'via-fuchsia-800', 'to-slate-900'],
      comment: '🔗 Full comparison table + where to buy: link in the page bio. Save this post for later!',
      campaign: 'টেক ক্রিয়েটর প্ল্যান',
      total: '30',
      perDay: 1,
      lang: 'ইংরেজি',
      slots: [
        ['আজ', '9:00 PM', 'Budget earbuds review'],
        ['কাল', '9:00 PM', 'Battery saving tip'],
        ['পরশু', '9:00 PM', 'Poll: iPhone vs Pixel'],
        ['শুক্র', '9:00 PM', 'Weekend desk setup tour'],
      ],
    },
  };

  const $ = (selector) => demo.querySelector(selector);
  const els = {
    chips: demo.querySelectorAll('[data-scenario]'),
    tabs: demo.querySelectorAll('[data-demo-tab]'),
    panels: demo.querySelectorAll('[data-demo-panel]'),
    messages: $('[data-demo-messages]'),
    avatar: $('[data-demo-avatar]'),
    page: $('[data-demo-page]'),
    when: $('[data-demo-when]'),
    caption: $('[data-demo-caption]'),
    image: $('[data-demo-image]'),
    overlay: $('[data-demo-overlay]'),
    comment: $('[data-demo-comment]'),
    card: $('[data-demo-card]'),
    summary: $('[data-demo-summary]'),
    campaign: $('[data-demo-campaign]'),
    total: $('[data-demo-total]'),
    perDay: $('[data-demo-perday]'),
    lang: $('[data-demo-lang]'),
    dots: demo.querySelectorAll('[data-demo-dots]'),
    slots: $('[data-demo-slots]'),
  };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GREETING = els.messages.firstElementChild?.cloneNode(true);
  const BUBBLE_USER =
    'ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-md bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-white';
  const BUBBLE_AI = 'w-fit max-w-[90%] rounded-2xl rounded-bl-md bg-white/10 px-4 py-2.5 text-slate-200';
  const AVATAR_GRADIENTS = Object.values(SCENARIOS).flatMap((s) => s.avatar);
  const IMAGE_GRADIENTS = Object.values(SCENARIOS).flatMap((s) => s.image);

  let renderToken = 0;

  const bubble = (text, className, extra = '') => {
    const p = document.createElement('p');
    p.className = `${className} ${extra}`.trim();
    p.textContent = text;
    return p;
  };

  const typingBubble = () => {
    const p = document.createElement('p');
    p.className = `${BUBBLE_AI} inline-flex items-center gap-1`;
    p.setAttribute('aria-label', 'AI লিখছে…');
    p.innerHTML =
      '<span class="typing-dot h-2 w-2 rounded-full bg-slate-300"></span><span class="typing-dot h-2 w-2 rounded-full bg-slate-300"></span><span class="typing-dot h-2 w-2 rounded-full bg-slate-300"></span>';
    return p;
  };

  const swapGradient = (el, all, next) => {
    el.classList.remove(...all);
    el.classList.add(...next);
  };

  const fadeIn = (...nodes) => {
    if (reducedMotion) return;
    nodes.forEach((node) => {
      node.classList.remove('demo-fade');
      void node.offsetWidth; // restart the animation
      node.classList.add('demo-fade');
    });
  };

  function renderPreview(s) {
    els.avatar.textContent = s.initials;
    swapGradient(els.avatar, AVATAR_GRADIENTS, s.avatar);
    els.page.textContent = s.page;
    els.when.textContent = s.when;
    els.caption.textContent = s.caption;
    els.overlay.textContent = s.overlay;
    swapGradient(els.image, IMAGE_GRADIENTS, s.image);
    els.comment.textContent = s.comment;
    fadeIn(els.card, els.comment.parentElement);
  }

  function renderCalendar(s) {
    els.campaign.textContent = s.campaign;
    els.total.textContent = s.total;
    els.perDay.textContent = String(s.perDay);
    els.lang.textContent = s.lang;
    els.dots.forEach((dots) => {
      dots.innerHTML = '<span class="h-1.5 w-1.5 rounded-full bg-violet-400"></span>'.repeat(s.perDay);
    });
    els.slots.replaceChildren(
      ...s.slots.map(([day, time, title]) => {
        const li = document.createElement('li');
        li.className = 'flex items-center justify-between gap-3 rounded-xl bg-white/5 px-3 py-2.5';
        li.innerHTML = `
          <span class="min-w-0"><span class="block truncate text-slate-200"></span><span class="text-xs text-slate-400"><span></span> · <span class="font-head"></span></span></span>
          <span class="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-400">শিডিউলড</span>`;
        const [titleEl, metaEl] = li.firstElementChild.children;
        titleEl.textContent = title;
        metaEl.children[0].textContent = day;
        metaEl.children[1].textContent = `${time} BST`;
        return li;
      })
    );
    fadeIn(els.summary, els.slots);
  }

  async function select(key) {
    const s = SCENARIOS[key];
    if (!s) return;
    const token = ++renderToken;

    els.chips.forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.scenario === key)));

    // Chat: greeting, the chosen prompt, a short "typing" pause, then the AI reply.
    els.messages.replaceChildren();
    if (GREETING) els.messages.append(GREETING.cloneNode(true));
    els.messages.append(bubble(s.prompt, BUBBLE_USER, reducedMotion ? '' : 'demo-fade'));

    if (!reducedMotion) {
      const typing = typingBubble();
      els.messages.append(typing);
      await new Promise((resolve) => setTimeout(resolve, 900));
      if (token !== renderToken) return; // another chip was clicked meanwhile
      typing.remove();
    }

    els.messages.append(bubble(s.reply, BUBBLE_AI, reducedMotion ? '' : 'demo-fade'));
    renderPreview(s);
    renderCalendar(s);
  }

  function showPanel(name, focusTab = false) {
    els.tabs.forEach((tab) => {
      const active = tab.dataset.demoTab === name;
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      if (active && focusTab) tab.focus();
    });
    els.panels.forEach((panel) => panel.classList.toggle('is-active', panel.dataset.demoPanel === name));
  }

  els.chips.forEach((chip) => chip.addEventListener('click', () => select(chip.dataset.scenario)));

  els.tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => showPanel(tab.dataset.demoTab));
    tab.addEventListener('keydown', (event) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const next = els.tabs[(index + step + els.tabs.length) % els.tabs.length];
      showPanel(next.dataset.demoTab, true);
    });
  });
})();
