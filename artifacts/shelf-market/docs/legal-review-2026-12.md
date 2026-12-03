# Privacy Policy and Terms: changes for counsel's review (version 2026-12-01.1)

The full text is on the Privacy and Terms pages of the staging copy (`src/pages/legal.tsx`). Nothing here is live
yet: it reaches inraf.com only with the next approved release. Everyone agrees to the new version at their next
sign-in.

## Why the policy changes

Four new features (each off until the team switches it on) and two background changes:

| Change | What it does with personal data |
|---|---|
| Maker brand profiles | A maker can publish a public page: brand, logo, story, city, country, what they make, customers, website, Instagram. Private until the maker ticks a consent box and publishes; unpublish at any time. |
| Messages | Makers and shops write to each other. Stored in separate tables. The InRaf team reads a conversation only when a message is reported or the law requires it; every opening is logged. Deleted when either account is deleted. |
| Map | Shops can place a map pin. Map images load from OpenStreetMap (tile.openstreetmap.org), which receives the visitor's IP address, only when a map is viewed. |
| Monthly sales reports | A shop reports sales per shelf each month; the maker confirms or disputes. Seen by the shop, the maker and InRaf. |
| History of changes | Every change to marketplace records is kept as an append-only history (for error-finding and recovery). Personal details can be blanked to honour an erasure request. |
| Marketplace statistics | Planned: aggregated figures (typical rents, what sells where), only for groups large enough that nobody is identifiable. |

## What was added

**Privacy Policy**
- §2 What we collect: brand profile, messages, shop location, monthly sales reports; a paragraph on the history of changes.
- §3 Why we use it: legal basis for each (profile: consent; messages: contract, plus legitimate interest and legal obligation for reviews; sales reports: contract; statistics: legitimate interest).
- §4 Who sees it: public profile and pin; messages limited to the two sides and the team; sales reports; OpenStreetMap as a recipient, with a link to its privacy policy.
- §5 How long we keep it: profiles, messages (deleted with either account, unless a reported message must be kept), sales reports, history.
- §6 Your rights: access requests include messages and history; unpublishing a profile yourself.

**Terms of use**
- §5 Store owners: accurate map pin; accurate, complete sales reports (the shop's statement, not audited by InRaf; good-faith correction; doesn't replace contract payment terms).
- §6 Makers: brand profiles must be true and theirs, no misleading claims; InRaf may hide them; shop suggestions are not a promise of sales.
- §9 (new) Messages: permitted use, no off-platform payments or sensitive data, reporting, InRaf's right to read reported conversations, remove messages and limit or suspend; sending limits.
- §10 Photos and content: now covers brand profiles; messages only used to deliver them.
- Sections after §8 renumbered (Liability is now §11, Changes §12).

## Questions for counsel

1. **Legal bases by country.** The policy uses GDPR-style bases. Confirm they work for the UAE (PDPL), Egypt (Law 151/2020), Türkiye (KVKK) and Hungary/Portugal (GDPR). In particular, KVKK and the Egyptian law may need **explicit consent** where the policy relies on legitimate interest, and for transfers abroad (Vercel, Neon and Resend hold data outside these countries).
2. **Reading reported messages.** Is legitimate interest plus legal obligation enough, or is a documented legitimate interest assessment (or a DPIA under GDPR) needed before switching messaging on?
3. **OpenStreetMap.** Is it right to describe the OpenStreetMap Foundation as an independent recipient (its own privacy policy applies), or should InRaf use a tile provider under a processing agreement instead?
4. **Retention.** Are "as long as both accounts exist" for messages and "as long as the contract records" for sales reports acceptable, or should there be fixed periods? Which tax/commercial retention period applies per country?
5. **Statistics.** Is "groups large enough that no one can be identified" sufficient, or should the policy state a minimum group size?
6. **Erasure and the history.** The history keeps changes; on erasure, personal details are blanked and the rest kept. Is that acceptable, given that some records must be kept by law?
7. **Company details.** The policy names "Qistas Chain" with no registered address or number (left blank in `src/lib/legal.ts` until confirmed). The controller's full identity normally has to be stated.

## Addendum, 3 December 2026: visit statistics and error reports

Added to the Privacy Policy (§2 Technical, §3, §4 providers, §5 retention). The version number was not changed,
so nobody is asked to agree again; only the "last updated" date moved to 3 December 2026.

| Change | What it does with personal data |
|---|---|
| Visit statistics | Vercel Web Analytics: page address without the query string, referrer, country, browser, device type, operating system. No cookies. Vercel counts visitors with a value derived from the request that it doesn't keep beyond a day. |
| Error reports | Server errors and browser crashes: error message, code location, page path. Email addresses, long tokens and query strings are removed before storage. Kept up to 6 months; emailed to the team (ADMIN_EMAILS) through Resend. |

8. **Analytics without consent.** Is cookieless, aggregate analytics on legitimate interest acceptable in each
   country (in particular under the ePrivacy rules in Hungary and Portugal, and KVKK), or is a consent banner needed?
9. **Version.** Is updating the date without asking everyone to agree again enough for this change?
