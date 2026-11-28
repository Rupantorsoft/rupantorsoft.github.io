/**
 * Post Pilot landing page behaviour.
 * - Studio demo: prompt chips switch the chat, post preview, first comment and BST slots
 * - Studio demo: mobile tabs (AI chat / post preview / calendar)
 * - Sticky mobile CTA bar, shown once the hero CTA scrolls out of view
 *
 * Shared behaviour (mobile menu, scroll reveal, year) comes from main.js.
 */
(() => {
  'use strict';

  /** Demo scenarios. All copy here is user-facing, so it is written in Bangla. */
  const SCENARIOS = {
    hoodie: {
      prompt:
        'আমার অনলাইন শপের জন্য শীতের হুডি ক্যাম্পেইন বানাও। দাম ৮৫০ টাকা, ঢাকায় ফ্রি ডেলিভারি। পুরো মাসের পোস্ট বাংলায় লিখো।',
      reply:
        'হয়ে গেছে! ✅ ৩০ দিনের জন্য ৩০টি বাংলা পোস্ট রেডি। প্রতিটি পোস্টের সাথে অটো ফার্স্ট কমেন্ট আছে, আর আপনার অডিয়েন্সের সক্রিয় সময় অনুযায়ী শিডিউল করা হয়েছে।',
      page: 'উষ্ণ ফ্যাশন হাউস',
      initial: 'উ',
      visual: { emoji: '🧥', label: 'শীতের কালেকশন', gradient: 'from-sky-400 to-indigo-500' },
      post:
        'শীত চলে এসেছে, আপনি রেডি তো? 🧥\n\nপ্রিমিয়াম ফ্লিস হুডি — নরম, গরম আর স্টাইলিশ। সাইজ M থেকে XXL, ৫টি কালারে।\n\n💰 দাম মাত্র ৳৮৫০\n🚚 ঢাকার ভেতরে ডেলিভারি ফ্রি\n\nঅর্ডার করতে কমেন্টে লিখুন "হুডি" 👇',
      tags: '#শীতের_কালেকশন #হুডি #অনলাইন_শপিং',
      comment:
        '📏 সাইজ চার্ট আর সব কালার দেখতে ইনবক্সে "SIZE" লিখে পাঠান। ক্যাশ অন ডেলিভারি সুবিধা আছে ✅',
      slots: [
        ['দিন ১', 'শনিবার', 'রাত ৮:৩০', 'নতুন কালেকশন লঞ্চ'],
        ['দিন ২', 'রবিবার', 'দুপুর ১:০০', 'কাস্টমার রিভিউ শেয়ার'],
        ['দিন ৩', 'সোমবার', 'রাত ৯:০০', 'সাইজ গাইড'],
        ['দিন ৪', 'মঙ্গলবার', 'সন্ধ্যা ৭:৩০', 'কালার ভোটিং পোল'],
      ],
      days: 'daily',
    },
    eid: {
      prompt:
        'ঈদের আগে ৪৮ ঘণ্টার ফ্ল্যাশ সেল। সব পাঞ্জাবিতে ৩০% ছাড়। পোস্টগুলো বাংলিশে লিখো, যেন তরুণরা সহজে পড়ে।',
      reply:
        'রেডি! 🔥 সেলের আগে টিজার, সেল চলাকালীন কাউন্টডাউন আর শেষ মুহূর্তের রিমাইন্ডার — সব মিলিয়ে বাংলিশে পুরো ক্যাম্পেইন সাজানো হয়েছে।',
      page: 'রঙ্গিলা পাঞ্জাবি',
      initial: 'র',
      visual: { emoji: '🌙', label: 'EID FLASH SALE', gradient: 'from-amber-400 to-rose-500' },
      post:
        'Eid er age FLASH SALE 🔥\n\nSob panjabi te flat 30% OFF — sudhu 48 ghonta!\n\n✅ Cash on delivery\n✅ Sara Bangladesh e delivery\n\nOrder korte comment e "EID" likhun 👇',
      tags: '#EidSale #Panjabi #FlashSale',
      comment:
        'Offer sesh hobe Friday raat 11:59 e ⏰ Size ar color jante inbox korun — stock limited!',
      slots: [
        ['দিন ১', 'বুধবার', 'রাত ৯:০০', 'সেল টিজার'],
        ['দিন ২', 'বৃহস্পতিবার', 'সকাল ১০:০০', 'সেল শুরু 🔥'],
        ['দিন ২', 'বৃহস্পতিবার', 'রাত ১০:০০', 'কাউন্টডাউন: ২৪ ঘণ্টা বাকি'],
        ['দিন ৩', 'শুক্রবার', 'সন্ধ্যা ৬:০০', 'শেষ সুযোগ রিমাইন্ডার'],
      ],
      days: 'burst',
    },
    tech: {
      prompt:
        'আমি একজন টেক কনটেন্ট ক্রিয়েটর। ফ্রিল্যান্সারদের জন্য কাজের AI টুল নিয়ে পুরো মাসের পোস্ট বানাও — ইংরেজিতে।',
      reply:
        'চমৎকার! 🚀 টিপস, টুল রিভিউ আর প্রশ্নোত্তর মিলিয়ে ৩০টি ইংরেজি পোস্ট তৈরি। আলোচনা জমাতে প্রতিটি পোস্টে প্রশ্নসহ ফার্স্ট কমেন্ট যোগ করা হয়েছে।',
      page: 'Tech Bangla Daily',
      initial: 'T',
      visual: { emoji: '🤖', label: 'AI TOOLS 2026', gradient: 'from-emerald-400 to-cyan-500' },
      post:
        '5 free AI tools every freelancer should try this week 🚀\n\n1. A writing assistant for client proposals\n2. An image tool for quick thumbnails\n3. A meeting note-taker\n4. A code helper for small scripts\n5. A planner that schedules your week\n\nWhich one do you already use? 👇',
      tags: '#Freelancing #AITools #Productivity',
      comment:
        'Want the full list with my honest rating for each tool? Comment "LIST" and I\'ll send it 📩',
      slots: [
        ['দিন ১', 'শনিবার', 'সন্ধ্যা ৭:০০', 'AI টুল লিস্ট'],
        ['দিন ২', 'রবিবার', 'রাত ৮:০০', 'ফ্রিল্যান্সিং টিপস'],
        ['দিন ৪', 'মঙ্গলবার', 'রাত ৯:৩০', 'টুল রিভিউ'],
        ['দিন ৫', 'বুধবার', 'সন্ধ্যা ৭:৩০', 'প্রশ্নোত্তর সেশন'],
      ],
      days: 'alternate',
    },
  };

  const BENGALI_DIGITS = '০১২৩৪৫৬৭৮৯';
  const toBn = (n) => String(n).replace(/\d/g, (d) => BENGALI_DIGITS[Number(d)]);

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  /** Which of the 30 calendar days get a highlighted (busier) marker per scenario. */
  function isHighlighted(pattern, day) {
    if (pattern === 'burst') return day >= 1 && day <= 3;
    if (pattern === 'alternate') return day % 2 === 1;
    return day % 7 === 1;
  }

  function renderCalendar(grid, pattern) {
    grid.replaceChildren();
    for (let day = 1; day <= 30; day += 1) {
      const cell = document.createElement('div');
      const busy = isHighlighted(pattern, day);
      cell.className = `flex aspect-square flex-col items-center justify-center rounded-md text-[11px] ${
        busy ? 'bg-indigo-500/30 text-white' : 'bg-white/5 text-slate-300'
      }`;
      cell.textContent = toBn(day);
      const dot = document.createElement('span');
      dot.className = `mt-0.5 h-1 w-1 rounded-full ${busy ? 'bg-emerald-400' : 'bg-indigo-400'}`;
      dot.setAttribute('aria-hidden', 'true');
      cell.append(dot);
      grid.append(cell);
    }
  }

  function renderSlots(list, slots) {
    list.replaceChildren(
      ...slots.map(([day, weekday, time, topic]) => {
        const li = document.createElement('li');
        li.className = 'flex items-center justify-between gap-3 rounded-lg bg-white/5 px-3 py-2';

        const left = document.createElement('div');
        left.className = 'min-w-0';
        const when = document.createElement('p');
        when.className = 'text-xs text-slate-400';
        when.textContent = `${day} · ${weekday}`;
        const what = document.createElement('p');
        what.className = 'truncate text-sm font-medium text-slate-100';
        what.textContent = topic;
        left.append(when, what);

        const badge = document.createElement('span');
        badge.className =
          'shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-semibold text-emerald-300';
        badge.textContent = `${time} BST`;

        li.append(left, badge);
        return li;
      })
    );
  }

  function initStudio() {
    const studio = $('[data-studio]');
    if (!studio) return;

    const chips = $$('[data-scenario]', studio);
    const fields = {
      prompt: $('[data-field="prompt"]', studio),
      reply: $('[data-field="reply"]', studio),
      page: $('[data-field="page"]', studio),
      initial: $('[data-field="initial"]', studio),
      visual: $('[data-field="visual"]', studio),
      visualEmoji: $('[data-field="visual-emoji"]', studio),
      visualLabel: $('[data-field="visual-label"]', studio),
      post: $('[data-field="post"]', studio),
      tags: $('[data-field="tags"]', studio),
      comment: $('[data-field="comment"]', studio),
      slots: $('[data-field="slots"]', studio),
      calendar: $('[data-field="calendar"]', studio),
    };
    const typing = $('[data-typing]', studio);
    const replyWrap = $('[data-reply]', studio);
    let timer;

    const show = (key, animate) => {
      const s = SCENARIOS[key];
      if (!s) return;

      chips.forEach((chip) => chip.setAttribute('aria-pressed', String(chip.dataset.scenario === key)));

      fields.prompt.textContent = s.prompt;
      fields.reply.textContent = s.reply;
      fields.page.textContent = s.page;
      fields.initial.textContent = s.initial;
      fields.visual.className = fields.visual.className.replace(/from-\S+ to-\S+/, `${s.visual.gradient}`);
      fields.visualEmoji.textContent = s.visual.emoji;
      fields.visualLabel.textContent = s.visual.label;
      fields.post.textContent = s.post;
      fields.tags.textContent = s.tags;
      fields.comment.textContent = s.comment;
      renderSlots(fields.slots, s.slots);
      renderCalendar(fields.calendar, s.days);

      // Brief "AI is typing" moment before the reply appears.
      window.clearTimeout(timer);
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (animate && !reduceMotion) {
        replyWrap.hidden = true;
        typing.hidden = false;
        timer = window.setTimeout(() => {
          typing.hidden = true;
          replyWrap.hidden = false;
        }, 650);
      } else {
        typing.hidden = true;
        replyWrap.hidden = false;
      }
    };

    chips.forEach((chip) => chip.addEventListener('click', () => show(chip.dataset.scenario, true)));

    // Mobile tabs
    const tabs = $$('[role="tab"]', studio);
    const panels = $$('[role="tabpanel"]', studio);
    const selectTab = (tab, focus = false) => {
      tabs.forEach((t) => {
        const selected = t === tab;
        t.setAttribute('aria-selected', String(selected));
        t.tabIndex = selected ? 0 : -1;
      });
      panels.forEach((panel) => panel.classList.toggle('is-active', panel.id === tab.getAttribute('aria-controls')));
      if (focus) tab.focus();
    };

    tabs.forEach((tab, index) => {
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', (event) => {
        const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
        if (!step) return;
        event.preventDefault();
        selectTab(tabs[(index + step + tabs.length) % tabs.length], true);
      });
    });

    // "See preview" shortcut inside the chat (useful on mobile, where only one panel shows).
    $$('[data-goto-tab]', studio).forEach((button) =>
      button.addEventListener('click', () => {
        const tab = tabs.find((t) => t.getAttribute('aria-controls') === button.dataset.gotoTab);
        if (tab) selectTab(tab, true);
      })
    );

    show(chips.find((c) => c.getAttribute('aria-pressed') === 'true')?.dataset.scenario ?? 'hoodie', false);
  }

  function initStickyCta() {
    const bar = $('[data-sticky-cta]');
    const heroCta = $('[data-hero-cta]');
    if (!bar || !heroCta || !('IntersectionObserver' in window)) {
      bar?.classList.remove('translate-y-full');
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      const hidden = entry.isIntersecting || entry.boundingClientRect.top > 0;
      bar.classList.toggle('translate-y-full', hidden);
      bar.toggleAttribute('inert', hidden);
    });
    observer.observe(heroCta);
  }

  initStudio();
  initStickyCta();
})();
