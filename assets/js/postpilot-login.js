/**
 * Post Pilot uses the shared login (/auth), so its old login and signup pages only lead there. The Android app and
 * old email links still open them. Post Pilot's own switch is NEXT_PUBLIC_SHARED_SESSION in its Vercel project: set
 * this to false together with it.
 */
export const SHARED_SESSION = true;

/** Goes to the shared page and never returns, or returns at once while Post Pilot has its own login. */
export async function leaveForSharedLogin(/** @type {'login' | 'signup'} */ page) {
  if (!SHARED_SESSION) return;
  const next = new URLSearchParams(location.search).get('next') ?? '';
  // Only paths inside the app. Without one, the app picks the first screen.
  const path = /^\/(?![/\\])[^\r\n]*$/.test(next) ? next : '/auth/continue';
  // Replacing the address also drops a session an old link left in it.
  location.replace(`/auth/${page}?next=${encodeURIComponent(`/postpilot${path}`)}`);
  await new Promise(() => {});
}
