# Notes for Claude

## Sending email from Zoho Mail

- When sending email as Adam through the Zoho Mail connector, always set the sender name on the email itself: `fromAddress` is `"Adam Hughes" <adam@getplusfore.app>`, with both words capitalised. A bare address makes Zoho fall back to the account name, which shows as "adam" in lowercase.
- Set `includeSignature` to true. The HTML signature in Zoho carries the logo and contact details, so the email body ends with just "Adam".
- Never send an outward-facing email without Adam's explicit go-ahead.
- Never put Adam's phone number in automated emails (the waitlist welcome email and anything sent through Resend). His Zoho signature has it, but automated emails use the signature without it.
