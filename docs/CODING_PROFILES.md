# Coding profiles

**Coding profiles** (`/profiles`, its own entry in the Workspace menu) brings a learner's accounts on coding sites
together next to their InterviewIQ practice. The dashboard has a short summary card that links there.

## Sites

Each site is entered as a username or a pasted profile link; links to other sites are refused. A learner can add up
to **5 accounts per site and 25 in all**, for example a main and a practice LeetCode account.

| Group | Site | What is read | Source |
| --- | --- | --- | --- |
| Development | GitHub | Public repositories, stars on own repositories, followers, main languages, **contribution calendar** | Official REST API, and the public contributions page `github.com/users/{name}/contributions` |
| Problem solving | LeetCode | Solved by difficulty, contest rating and history, topics, badges, **submission calendar** | `leetcode.com/graphql`, the endpoint LeetCode's own website uses. Contests attended is the larger of LeetCode's `attendedContestsCount` and the contests its history marks as attended: the first can lag behind |
| | Code360 | Coding problems by level (Easy, Moderate, Hard, Ninja), MCQs, streaks, level, **daily submissions** | The public endpoints its profile page uses (`naukri.com/code360/api/v3/public_section/...`). Profiles are addressed by the id in the profile link. Solved counts coding problems plus MCQs, as Code360's page does; the name, college and photo it also returns are not kept |
| | Codeforces | Rating and history, rank titles, solved problems, tags, **submissions per day** | Official API `user.rating`, `user.status` |
| | CodeChef | Rating and history, stars, problems solved, **daily submissions** | The public profile page (`all_rating`, `userDailySubmissionsStats`) |
| | AtCoder | Rating and history, colour, problems solved, **submissions per day** | `atcoder.jp/users/{name}/history/json`; solved and submissions from AtCoder Problems (kenkoooo.com, a community project) |
| | GeeksforGeeks | Problems solved, score, problem-of-the-day streaks, **yearly submissions** | `authapi.geeksforgeeks.org` profile info and `practiceapi.geeksforgeeks.org` (see below) |
| | HackerRank | Badges with stars, challenges solved, **submission history** | `hackerrank.com/rest/...` endpoints its website uses |
| | InterviewBit, HackerEarth | Link only | Profiles are drawn by scripts in the browser; there is nothing to read |
| Machine learning | Kaggle | Link only | Kaggle answers automated requests with a CAPTCHA page |
| | TensorTonic | Link only | No public stats |

Except for Codeforces and GitHub's REST API these are not official APIs. A site can change or block them; the
account then keeps its last numbers and is marked as not updated. The GeeksforGeeks calendar endpoint could not be
checked against a public profile with activity: only clean date → count pairs are used, so a different shape shows no
GeeksforGeeks days rather than wrong ones. Every calendar is optional: if only it fails, the other numbers still show.

Only usernames are sent to these sites; nothing about the InterviewIQ account is. Failed reads are logged with the
site and HTTP status only (`coding_profile_unavailable`), never the username.

## The page

Three columns on wide screens; two, then one, on smaller ones.

- **Left:** the accounts, grouped (problem solving, development, machine learning), each with a status icon and a
  link to the profile; **Add platform** opens **Manage platforms**.
- **Middle:** questions solved, total submissions, active days and contests attended; an **activity heatmap** for the last 12 months,
  one block per month, all twelve in view (the squares scale with the card; phones scroll, newest months first),
  combining every site with daily data (GitHub counts contributions, the others submissions),
  with a selector for one site at a time and total, active days, longest and current streak; a contest-rating chart
  per account; topic analysis (LeetCode topics and Codeforces tags, merged under common names); badges.
- **Right:** question distribution: one chart of DSA questions by difficulty from LeetCode, GeeksforGeeks and Code360
  (GeeksforGeeks School and Code360 MCQs as Basic, Moderate as Medium, Ninja as Hard; HackerRank gives no difficulty and
  shows as "No level"), and competitive programming by site. Together they add up to questions solved. Then contest ratings
  (current and highest) and "More from each site": details no other card shows (GitHub languages,
  GeeksforGeeks score).

Days are counted in UTC, as the sites report them.

**Submissions** are attempts, accepted or not, so there are more of them than questions solved. Two numbers are shown:

- **Total submissions** is every submission since each account was made: LeetCode `totalSubmissionNum`, Codeforces
  `user.status`, AtCoder Problems `submission_count`, HackerRank's submission history, Code360
  `total_submission_count`, and GeeksforGeeks added up year by year from the account's `created_date`. CodeChef's page
  lists only recent days, so it is left out and the card says so. A site whose total could not be read is left out
  the same way rather than counted low.
- **Submissions in the last year**, above the heatmap, covers the same 12 months as the active days. GitHub
  contributions colour the squares and count as active days, but are not submissions: their number is under the heatmap.

## Behaviour

- Adding an account reads it straight away (link-only sites are stored as links; Code360 accounts saved as links
  before December 2026 are read at the next visit). There is no refresh button: numbers older than
  an hour are read again when the page opens (`POST /refresh`, at most once every 10 minutes and 40 times a day). If that
  is refused because the accounts were just read, the page loads the newest numbers instead. Additions and removals are limited to 60 a day.
- Accounts on different sites are read at once; accounts on the same site one after another, a second apart for
  Codeforces and AtCoder. AtCoder Problems is asked for at most 1,500 submissions of the last year, a second apart.
- A username a site does not know is marked as not found and its numbers are dropped.
- Records live in `coding_profiles` (one per user, with an `accounts` list). The first release's fixed LeetCode,
  Codeforces and GitHub fields are moved into `accounts` when the record is next read. Records are included in the
  account export (`codingProfiles`), removed on account deletion and by the deletion-ledger restore sweep.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/coding-profiles` | Accounts, the combined summary, the site list and limits |
| POST | `/api/coding-profiles/accounts` | `{ platform, handle }`: add an account (`409` for a duplicate or over a limit) |
| DELETE | `/api/coding-profiles/accounts/:id` | Remove an account; removing the last one removes the record |
| POST | `/api/coding-profiles/refresh` | Read every account again; `429` with `REFRESH_COOLDOWN` within 10 minutes |

## Settings

| Name | Default | Purpose |
| --- | --- | --- |
| `GITHUB_TOKEN` | unset | Optional token for higher GitHub API limits |
| `LEETCODE_GRAPHQL_URL`, `CODEFORCES_API_URL`, `CODECHEF_URL`, `ATCODER_URL`, `ATCODER_PROBLEMS_API_URL`, `GFG_API_URL`, `GFG_PRACTICE_API_URL`, `HACKERRANK_URL`, `GITHUB_API_URL`, `GITHUB_WEB_URL` | the public sites | Tests point these at local stand-ins |
