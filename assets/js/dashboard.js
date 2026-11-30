/**
 * Post Pilot dashboard (/saas/postpilot/dashboard/).
 *
 * Reads the Supabase session that the login page saved in this site's
 * localStorage. Without a session it sends the visitor to the login page.
 * The publishable key is safe in client code; never put a secret or
 * service_role key in this file.
 */

const SUPABASE_URL = 'https://byekvckxvsqsxpsiefzl.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VwRu4JqHhKPxVYHYRCfQpA_146IWT-e';
const SUPABASE_JS_URL = 'https://esm.sh/@supabase/supabase-js@2';
const LOGIN_URL = '/saas/postpilot/login/';

const loading = document.querySelector('[data-dash-loading]');
const view = document.querySelector('[data-dash-view]');
const logoutButton = document.querySelector('[data-logout]');

function toLogin() {
  window.location.replace(LOGIN_URL);
}

let supabase;
try {
  const { createClient } = await import(SUPABASE_JS_URL);
  supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { flowType: 'implicit', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
} catch (error) {
  console.error('[dashboard] Could not load Supabase client', error);
  loading.textContent = 'ইন্টারনেট সংযোগে সমস্যা হচ্ছে। পেজটি রিফ্রেশ করুন।';
}

if (supabase) {
  const { data } = await supabase.auth.getSession();
  const user = data.session?.user;
  if (!user) {
    toLogin();
  } else {
    const email = user.email || '';
    document.querySelector('[data-dash-name]').textContent = user.user_metadata?.full_name || email.split('@')[0] || 'বন্ধু';
    document.querySelector('[data-dash-email]').textContent = email;
    loading.classList.add('hidden');
    view.classList.remove('hidden');
    logoutButton.disabled = false;
  }

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') toLogin();
  });

  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;
    await supabase.auth.signOut().catch((error) => console.error('[dashboard] Sign out failed', error));
    toLogin();
  });
}
