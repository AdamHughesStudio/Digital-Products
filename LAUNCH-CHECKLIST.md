# PlusFore launch checklist

Everything that has to happen before PlusFore goes live, in order. Items marked **You** need a
person with the accounts; everything else is done and pushed. Last updated 2 December 2026.

## 1. Must do before anyone outside the team signs up

1. **You: check sign-in emails can reach real people.** Supabase's built-in email only delivers to
   the project's own team members, a few an hour. Real golfers would never get their sign-in code.
   Supabase dashboard, Authentication, Emails, SMTP Settings: connect a sending service (for example
   Resend, Postmark or Amazon SES) using a getplusfore.app address, and check the sign-in code email
   template reads well. Then sign up with an email outside the team to confirm the code arrives.
2. **You: add the notifications secret to Vercel.** Supabase SQL editor:
   `select decrypted_secret from vault.decrypted_secrets where name = 'notify_secret';` then Vercel,
   findfore-app project, Settings, Environment Variables: add `NOTIFY_SECRET` with that value for
   Production, and redeploy. Until then the notifications endpoint stays open, as before.
3. **You: name the person responsible for online safety** and who reviews appeals, and fill in
   `legal-drafts/online-safety-assessments.md` (illegal content risk assessment, children's access
   assessment). Check whether the National Crime Agency reporting duty applies yet (see
   `legal-drafts/moderation-playbook.md`).
4. **You: have the terms and privacy policy read by someone qualified.** Drafts are in
   `legal-drafts/`; the website and app copies are built from them.

## 1b. Finish the move from FindFore to PlusFore

The code and website now say PlusFore throughout. Two places users still see the old name, both in
dashboards rather than the code:

1. **You: sign-in emails.** Supabase dashboard, for the PlusFore project:
   - Authentication, Emails, SMTP Settings: sender name **PlusFore** and a sender address on
     getplusfore.app (for example hello@getplusfore.app), through a sending service with the
     getplusfore.app domain verified (see item 1 above). Remove any findfore address or domain there,
     and in the sending service itself.
   - Authentication, Emails, Templates: check every template (Magic link and OTP code especially,
     plus Confirm signup, Change email and Reauthentication) for "FindFore" in the subject or body.
   - Authentication, URL Configuration: Site URL https://getplusfore.app, and remove any findfore
     addresses from the Redirect URLs list.
   Then send yourself a code and check the sender, subject and wording.
2. **You: the web app's address.** It's served at findfore-app.vercel.app, which people see in the
   address bar and in every link from the website. Vercel, findfore-app project, Settings, Domains:
   add **app.getplusfore.app** (getplusfore.app's DNS is already on Vercel, so it connects by itself).
   When it shows as valid, run `python3 findfore/set-app-host.py app.getplusfore.app` (or ask me to),
   then commit and push. That points the website's links and the phone apps at the new address, and
   forwards pages at the old address to it so existing links keep working. Also add the new address
   under Supabase, Authentication, URL Configuration. People signed in to the web app at the old address will
   need to log in once on the new one. Optionally rename the Vercel projects too; nobody outside sees
   those names.

## 2. Phone apps

5. **You (decision): version 1.0.0?** The app is still 0.1.0 (`findfore-app/app.json`). Say the word
   and it's changed.
6. **You: Android map key.** Google Cloud: create an API key for Maps SDK for Android, restricted to
   package `studio.adamhughes.plusfore` and the app signing certificate. Expo dashboard, PlusFore,
   Environment variables: add `GOOGLE_MAPS_ANDROID_API_KEY` for production. Without it Android shows
   "The map is coming to Android soon". iPhone uses Apple Maps and needs nothing.
7. **You: production builds** with EAS (`npx eas-cli@latest build --profile production`), then test
   on a real iPhone and Android phone (see section 4).
8. **You: KLIPY production access** for GIFs. The test plan allows 100 searches an hour across
   everyone.

## 3. Store listings

9. **You: App Store Connect.** Copy from `app-store/listing.md`: name, subtitle, description,
   keywords, support URL (getplusfore.app/support), privacy URL (getplusfore.app/app-privacy),
   screenshots (`app-store/export/6.9in` and `6.5in`), App Privacy answers
   (`legal-drafts/app-store-privacy-answers.md`), age rating 18+ (answer honestly, then use the
   override), review notes and the review account (code given separately, not in the repository).
10. **You: Google Play Console.** Same listing; Data safety from the same answers; IARC questionnaire
    answered for an 18+ service with messaging and meeting strangers; target audience 18 and over.

## 4. Test on real phones before submitting

Things the web checks can't cover:

- Sign up with a new email: age question, code arrives, profile, photo, location prompt on "Where do
  you play?" (while using the app only), notifications prompt.
- Notifications arrive for a game request, a message and a friend request, and tapping one opens
  the right screen.
- Choosing a profile photo, on both phones.
- The map (Android only after step 6).
- Links from the website open the app (getplusfore.app/open/..., /u/username).
- Larger text and VoiceOver or TalkBack on two or three main screens.
- `npm run e2e` in `findfore-app` passes on the build you submit (13 journey checks).

## 5. Data and content, any time

- **You:** phone the seven clubs we couldn't confirm are open (Highbullen, Clowance, Essington,
  Belford, Sawdon Pines, Wessex Downs, Cabra Castle +353 42 966 7030), and decide Ratcliffe on Soar.
- **You:** decide four possible duplicates: Royal Lytham & St Annes (9 and 18 hole entries),
  Stepaside, Thorney, Allhallows (`data-checks/README.md`).
- **You:** send the club email (`findfore-pages/club-email.md`).
- When England Golf and Golf Ireland publish 2027 championship entry dates, add them (app and the
  championships table) so saved-championship reminders start.
- Clonakilty's 18 holes open next summer: update its hole count then.

## Done (for reference)

Age gate before any account exists; full-page terms and age check for existing members; profile
privacy enforced by the database; verified handicaps admin only; reports with evidence, message and
photo removal, bans that take content down; language filter; complaints and appeals process;
moderation playbook; account sync for saved games, entries and feedback; server search; lighter
data loading; accessibility pass; iOS privacy manifest and Android permission tidy; 13 automated
journey checks; database security and performance tidy; App Store screenshots and reviewer notes.
