/**
 * Sends one push notification to the phone that asked for it, so the whole chain can be checked
 * end to end. It only ever sends to the subscription in the request, and only to the browser push
 * services, never an arbitrary address.
 *
 * Not open to anyone: the caller must send the shared secret (x-plusfore-secret, matching
 * NOTIFY_SECRET), or a sign in token (Authorization: Bearer) for an admin, or for the golfer whose
 * account this phone's subscription is saved to.
 */
const crypto = require('crypto');
const webpush = require('web-push');
const { createClient } = require('@supabase/supabase-js');

function secretMatches(req) {
  const expected = process.env.NOTIFY_SECRET;
  const given = req.headers['x-plusfore-secret'];
  if (!expected || typeof given !== 'string') return false;
  // hashed first, so both sides are the same length and the comparison takes the same time
  const hash = (v) => crypto.createHash('sha256').update(v).digest();
  return crypto.timingSafeEqual(hash(given), hash(expected));
}

/** Whether the signed in caller is an admin, or owns the subscription they want a test sent to */
async function signedInAllowed(req, endpoint) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!url || !serviceKey || !token) return false;
  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) return false;
  const id = data.user.id;
  const { data: admin } = await db.from('admins').select('user_id').eq('user_id', id).maybeSingle();
  if (admin) return true;
  const { data: mine } = await db.from('push_subscriptions').select('endpoint').eq('endpoint', endpoint).eq('user_id', id).maybeSingle();
  return !!mine;
}

const PUSH_HOSTS = ['web.push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com'];
const allowed = (endpoint) => {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && (PUSH_HOSTS.includes(u.hostname) || u.hostname.endsWith('.notify.windows.com') || u.hostname.endsWith('.push.apple.com'));
  } catch {
    return false;
  }
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return res.status(503).json({ error: 'Push keys are not set up on the server yet' });

  let body;
  try {
    body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  } catch {
    return res.status(400).json({ error: 'That request wasn’t understood' });
  }
  const sub = body.subscription;
  if (!sub || !sub.endpoint || !sub.keys || !allowed(sub.endpoint)) return res.status(400).json({ error: 'Missing or unexpected subscription' });
  if (!secretMatches(req) && !(await signedInAllowed(req, sub.endpoint).catch(() => false))) return res.status(401).json({ error: 'Sign in first' });

  webpush.setVapidDetails('https://getplusfore.app', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  const payload = JSON.stringify({
    title: String(body.title || 'PlusFore').slice(0, 80),
    body: String(body.body || 'Notifications are working.').slice(0, 200),
    url: typeof body.url === 'string' && body.url.startsWith('/') ? body.url : '/',
    tag: 'findfore-test',
  });
  try {
    await webpush.sendNotification(sub, payload, { TTL: 60 });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(e.statusCode === 410 || e.statusCode === 404 ? 410 : 502).json({ error: 'The push service refused the message', status: e.statusCode });
  }
};
