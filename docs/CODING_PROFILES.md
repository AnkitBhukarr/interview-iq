# Coding profiles

Labs → **Profiles** (`/profiles`) shows a learner's LeetCode, Codeforces and GitHub progress next to their
InterviewIQ practice. The dashboard has a short summary card that links there.

## What it shows

- **Combined:** problems solved (LeetCode + Codeforces), active days, current and longest streak, and a heatmap of
  submissions per day for the last year. Days are counted in UTC, as both sites report them.
- **LeetCode:** problems solved by difficulty against the site's totals, contest rating, contests, contest standing
  and site ranking.
- **Codeforces:** current and highest rating with rank titles, rated contests, problems solved and the most-solved
  topics (tags). Solved problems are counted from the latest 10,000 submissions; the card says when that limit is hit.
- **GitHub:** public repositories, stars on the learner's own (non-fork) repositories, followers, join date and the
  main languages of the latest 100 owned repositories.

## Where the numbers come from

| Site | Source | Notes |
| --- | --- | --- |
| Codeforces | Official API: `user.rating`, `user.status` | About one call every two seconds per address; a "call limit" refusal is retried once. |
| GitHub | Official REST API: `/users/{name}`, `/users/{name}/repos` | 60 requests an hour per address without a token. Set `GITHUB_TOKEN` (a token with no scopes) for 5,000. |
| LeetCode | `https://leetcode.com/graphql`, the endpoint LeetCode's own website uses | Not an official API. It may change or block server requests; the card then keeps the last numbers and says the site did not answer. |

CodeChef and GeeksforGeeks are not included: they have no public API.

Only the username is sent to each site; nothing about the InterviewIQ account is. Failed reads are logged with the
site and HTTP status only (`coding_profile_unavailable`), never the username.

## Behaviour

- A learner types a username or pastes a profile link (`leetcode.com/u/…`, `codeforces.com/profile/…`,
  `github.com/…`); links to other sites are refused. An empty box removes that site. Removing the last one deletes
  the record.
- Saving reads the changed sites straight away. Stats older than 12 hours are read again in the background when the
  page opens. **Refresh** reads every site again, at most once every 10 minutes (saving a username counts) and 40 times a
  day; username changes are limited to 30 a day.
- A username a site does not know is marked "Not found" and its old numbers are dropped. A site that does not answer
  keeps the last numbers and is marked "Not updated".
- Records live in `coding_profiles` (one per user). They are included in the account export (`codingProfiles`),
  removed on account deletion and by the deletion-ledger restore sweep.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/coding-profiles` | Usernames, stats per site and the combined summary |
| PUT | `/api/coding-profiles` | `{ leetcode?, codeforces?, github? }`: add, change or (with `""`) remove usernames |
| POST | `/api/coding-profiles/refresh` | Read every site again; `429` with `REFRESH_COOLDOWN` within 10 minutes |

## Settings

| Name | Default | Purpose |
| --- | --- | --- |
| `GITHUB_TOKEN` | unset | Optional token for higher GitHub limits |
| `LEETCODE_GRAPHQL_URL`, `CODEFORCES_API_URL`, `GITHUB_API_URL` | the public sites | Tests point these at local stand-ins |
