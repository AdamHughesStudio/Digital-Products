// Waitlist sign ups from the website form.
// Saves the sign up in Supabase (public.join_waitlist), then, for a new address only, asks
// Resend to send Adam's welcome email five minutes later and sends Adam a short notification.
// Needs RESEND_API_KEY in the Vercel project's environment variables.

const SUPABASE_URL = 'https://dmdpywaljmowdylkgrzp.supabase.co';
const SUPABASE_KEY = 'sb_publishable_qRXnkBeP_yV5ZTbEEj_Q2g_6EcXLXEt'; // public key, safe to ship
const FROM = 'Adam Hughes <adam@getplusfore.app>';
const REPLY_TO = 'adam@getplusfore.app';
const NOTIFY = 'adam@getplusfore.app';
const HANDICAPS = { none: 'No handicap yet', '0-9': '0 to 9', '10-18': '10 to 18', '19-28': '19 to 28', '29+': '29 and above' };

// Matches Adam's Zoho Mail signature, which Resend emails don't get automatically
const SIGNATURE_TEXT = 'Adam Hughes\nCo-Founder at PlusFore\nadam@getplusfore.app\nhttps://getplusfore.app';
const SIGNATURE_HTML =
  '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;border-collapse:collapse"><tr>' +
  '<td style="padding:0 14px 0 0;vertical-align:middle"><img src="https://getplusfore.app/assets/email/plusfore-mark.png" width="64" height="64" alt="PlusFore" style="display:block;border:0"></td>' +
  '<td style="vertical-align:middle;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.45;color:#555">' +
  '<strong style="font-size:15px;color:#033325">Adam Hughes</strong><br>Co-Founder at PlusFore<br>' +
  '<a href="mailto:adam@getplusfore.app" style="color:#555;text-decoration:none">adam@getplusfore.app</a><br>' +
  '<a href="https://getplusfore.app" style="color:#033325">getplusfore.app</a></td></tr></table>';

const escape =(s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function firstName(name) {
  const first = String(name || '').trim().split(/\s+/)[0] || '';
  if (!/^[\p{L}'-]{1,30}$/u.test(first)) return '';
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function welcome(name) {
  const hi = firstName(name) ? `Hi ${firstName(name)},` : 'Hi there,';
  const paras = [
    hi,
    "Thanks for joining the PlusFore waitlist. I'm Adam, one of the founders.",
    "We're building PlusFore because finding people to play with, getting on good courses and keeping track of opens all felt harder than they should. The app is coming together now, and you'll be one of the first to get access when it's ready.",
    'One quick question if you have a second: where do you play most of your golf? Just hit reply. I read every answer, and it helps us decide which courses and opens to cover first.',
    'Thanks again,\nAdam',
  ];
  const footer = "You're getting this because you joined the waitlist at getplusfore.app. If that wasn't you, or you'd rather not hear from us, just reply and I'll take you off the list.";
  const text = paras.join('\n\n') + '\n\n' + SIGNATURE_TEXT + '\n\n--\n' + footer + '\n';
  const html =
    '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#222;max-width:560px">' +
    paras.map((p) => `<p style="margin:0 0 16px">${escape(p).replace(/\n/g, '<br>')}</p>`).join('') +
    SIGNATURE_HTML +
    `<p style="margin:24px 0 0;font-size:12px;color:#777">${escape(footer)}</p></div>`;
  return { subject: 'Thanks for joining PlusFore', text, html };
}

async function resend(body) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
  return res.json();
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let b = req.body || {};
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { b = {}; }
  }
  // Honeypot: real people never fill this hidden field
  if (b.company) return res.status(200).json({ ok: true });

  const email = String(b.email || '').trim().toLowerCase();
  const name = String(b.name || '').trim().slice(0, 80);
  const handicap = String(b.handicap || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/join_waitlist`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, name, handicap, source: String(b.source || 'website').slice(0, 40) }),
  });
  if (!rpc.ok) {
    const detail = await rpc.json().catch(() => ({}));
    console.error('join_waitlist failed', rpc.status, detail);
    return res.status(400).json({ error: detail.message || 'Something went wrong. Please try again in a moment.' });
  }
  const isNew = (await rpc.json()) === true;

  if (isNew && process.env.RESEND_API_KEY) {
    const w = welcome(name);
    const jobs = [
      resend({ from: FROM, to: [email], reply_to: REPLY_TO, subject: w.subject, text: w.text, html: w.html, scheduled_at: 'in 5 min',
        // lets Gmail and others show an Unsubscribe link, which they treat as a sign of a trustworthy sender
        headers: { 'List-Unsubscribe': '<mailto:adam@getplusfore.app?subject=Unsubscribe%20from%20PlusFore>' },
        tags: [{ name: 'type', value: 'waitlist_welcome' }] }),
      resend({
        from: 'PlusFore <hello@getplusfore.app>',
        to: [NOTIFY],
        reply_to: email,
        subject: 'New PlusFore waitlist sign up',
        text: `${name || 'No name given'} <${email}>\nHandicap: ${HANDICAPS[handicap] || 'Not given'}\n\nTheir welcome email goes out in five minutes. Reply to this to email them directly.`,
      }),
    ];
    const results = await Promise.allSettled(jobs);
    results.forEach((r) => r.status === 'rejected' && console.error(r.reason));
  }

  return res.status(200).json({ ok: true });
};
