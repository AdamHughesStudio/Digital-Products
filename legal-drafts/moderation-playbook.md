# PlusFore moderation playbook (draft)

> Draft for the owner to check and adopt. Not legal advice. Where it says "check", confirm the
> current rule before relying on it.

How to handle reports and complaints, written for whoever reviews them. Keep it short enough to
follow on a phone.

## Where things arrive

- **Reports** from the app land on the admin Reports page (`/admin/reports` in the app), and every
  admin gets a notification. Each report shows the reason, the reporter's note, a copy of the
  reported golfer's recent messages to the reporter, and their bio. The copy is taken by the
  database when the report is made, so it can't be changed afterwards.
- **Complaints and appeals** arrive by email with "Complaint" or "Appeal" in the subject
  (set out on getplusfore.app/support#complaints).

## Time limits we've promised

| What | Promise |
| --- | --- |
| Report | Acted on within 24 hours |
| Complaint or appeal | Acknowledged within two working days, answered within 14 days |
| Appeal window | 28 days from the decision |

## Everyday reports

1. Open the report and read the copied messages and bio, not just the note.
2. Decide:
   - **Nothing wrong:** Dismiss.
   - **Bad photo only:** "Take their photo down". They see their initials until they add a new one.
   - **Abuse, harassment, threats, hate, spam or a fake profile:** "Ban golfer". This stops them
     signing in, hides their profile, removes their photo and cancels games they were hosting.
   - **No show or guest misuse once:** usually no action. A pattern across several reports: ban.
3. Write the outcome in the log (below).

The language filter already blocks a list of slurs in messages, names, bios, game notes and
requests. Add words to it in Supabase (table `blocked_words`, one word per row) when new ones turn
up; no app update is needed.

## A golfer who seems to be under 18

PlusFore is for adults only (terms, section 2).

1. Look at the profile, photo, bio and messages for signs of age.
2. If they're clearly or very probably under 18, ban the account. A ban hides them straight away.
   Then delete the account in Supabase (Authentication, Users, delete), which removes their
   profile, photo, games and messages.
3. If you're unsure, it's reasonable to email the account's address and ask, and to ban if there's
   no satisfactory answer within a few days.
4. If an adult appears to be targeting a child, treat it as the next section.

## Serious harm: act at once

### Someone is in immediate danger

Call **999**. Tell the police what you know and what's in the report. Then ban the account so it
can't be used to contact anyone else.

### Child sexual abuse material, or an adult grooming a child

- **Don't download, screenshot, forward or copy the material**, even to report it. Doing so can be
  an offence. The report's copy stays in the database, where it is.
- Report it straight away:
  - images or videos: the **Internet Watch Foundation**, report.iwf.org.uk
  - grooming or sexual contact with a child: **CEOP**, ceop.police.uk/safety-centre
  - if a child is in immediate danger: **999**
- Ban the account. Don't delete it yet: the police may need what's held. Wait for their advice
  before deleting anything.
- **Check:** the Online Safety Act requires services to report detected child sexual exploitation
  and abuse to the **National Crime Agency**. Confirm whether that duty is in force and how to make
  reports, and add the steps here.

### Threats of violence, terrorism or other crimes

Report to the police (999 if urgent, 101 if not) or, for terrorist content, at
gov.uk/report-terrorism. Ban the account. Keep, don't delete, until the police say otherwise.

## Appeals

1. Reply within two working days to say it's received.
2. Look at it afresh: the original report, the copied messages, and what they've sent. If you made
   the first decision, say so in the log; when PlusFore has more than one person, someone else
   should review it.
3. Answer within 14 days. If the decision was wrong, put it right: unban in Supabase
   (Authentication, Users, remove the ban) and say so.

## Keeping a log

Keep one simple record (a spreadsheet is fine) of every report decision, complaint and appeal:
date, who it was about, what was reported, what you decided, why, and when you replied. Ofcom can ask
to see how reports were handled, and it protects you if a decision is challenged. Don't paste
illegal material into it; describe it.

## Gaps to close

- Admins can't yet remove a single message from a chat; today the options are to ban or leave it.
  A "remove this message" action for admins would help.
- Name the person responsible for online safety, and who reviews appeals (see
  online-safety-assessments.md).
