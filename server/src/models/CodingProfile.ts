import mongoose, { Schema } from 'mongoose';

// Coding profile tracker: the accounts a person adds on coding sites (several per site if they like) and the public
// stats last read from each. Nothing here is verified by InterviewIQ; it is what each site shows publicly. Sites whose
// stats cannot be read keep just the link ('linked').
export const PLATFORMS = ['github', 'kaggle', 'tensortonic', 'leetcode', 'code360', 'gfg', 'interviewbit', 'codechef', 'codeforces', 'hackerrank', 'hackerearth', 'atcoder'] as const;
export type Platform = typeof PLATFORMS[number];
export const MAX_ACCOUNTS_PER_SITE = 5;
export const MAX_ACCOUNTS = 25;
export type FetchStatus = 'ok' | 'not_found' | 'unavailable';
// Submissions per UTC day, keyed YYYY-MM-DD, for about the last year.
export type Calendar = Record<string, number>;
// One rated contest: its date (YYYY-MM-DD), the rating after it, its name and the place, newest last.
export type RatingPoint = { date: string; rating: number; contest: string; rank: number | null };
// submissions: every submission ever made, accepted or not; null when the site does not say. Absent on stats read before it was added.
export type LeetCodeStats = {
  submissions?: number | null;
  solved: { all: number; easy: number; medium: number; hard: number };
  totals: { easy: number; medium: number; hard: number } | null;
  ranking: number | null;
  contest: { rating: number; attended: number; topPercentage: number | null } | null;
  calendar: Calendar;
  topics: { tag: string; count: number }[]; badges: string[]; history: RatingPoint[];
};
export type CodeforcesStats = {
  rating: number | null; maxRating: number | null; rank: string | null; maxRank: string | null;
  contests: number; solved: number; topTags: { tag: string; count: number }[]; calendar: Calendar; history: RatingPoint[];
  // user.status is read for at most this many recent submissions, so solved counts can be a lower bound.
  submissionsRead: number; capped: boolean;
};
// Calendars are optional on the sites added later: accounts read before then have none until the next refresh.
export type CodeChefStats = { rating: number | null; maxRating: number | null; stars: number | null; contests: number; solved: number | null; history: RatingPoint[]; submissions?: number | null; calendar?: Calendar };
export type AtCoderStats = { rating: number | null; maxRating: number | null; colour: string | null; contests: number; solved: number | null; history: RatingPoint[]; submissions?: number | null; calendar?: Calendar };
export type HackerRankStats = { badges: { name: string; stars: number; maxStars: number }[]; solved: number | null; submissions?: number | null; calendar?: Calendar };
// levels: solved questions by difficulty (School counts as basic); null when it could not be read.
export type GfgStats = { levels?: { basic: number; easy: number; medium: number; hard: number } | null; solved: number; submissions?: number | null; score: number; monthlyScore: number; instituteRank: number | null; currentStreak: number; longestStreak: number; calendar?: Calendar };
export type GitHubStats = { publicRepos: number; followers: number; stars: number; topLanguages: { language: string; repos: number }[]; joined: string; calendar?: Calendar };
// Code360: coding problems (levels Easy, Moderate, Hard and Ninja, harder still) plus MCQs; solved counts both.
export type Code360Stats = { solved: number; submissions?: number | null; coding: number; mcq: number; easy: number; moderate: number; hard: number; ninja: number; currentStreak: number; longestStreak: number; level: string | null; calendar?: Calendar };
export type PlatformStats = LeetCodeStats | CodeforcesStats | CodeChefStats | AtCoderStats | GfgStats | HackerRankStats | GitHubStats | Code360Stats;
export type Account = {
  _id: mongoose.Types.ObjectId;
  platform: Platform;
  handle: string;
  status: FetchStatus | 'pending' | 'linked';
  stats?: PlatformStats | null;
  // fetchedAt: when the stats were last read successfully; checkedAt: when the site was last asked.
  fetchedAt?: Date;
  checkedAt?: Date;
  addedAt: Date;
};
export interface ICodingProfile {
  userId: mongoose.Types.ObjectId;
  accounts: Account[];
  refreshedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const accountSchema = new Schema<Account>({
  platform: { type: String, enum: PLATFORMS, required: true },
  handle: { type: String, required: true, maxlength: 64 },
  status: { type: String, enum: ['ok', 'not_found', 'unavailable', 'pending', 'linked'], required: true },
  stats: { type: Schema.Types.Mixed, default: null },
  fetchedAt: Date,
  checkedAt: Date,
  addedAt: { type: Date, required: true },
});
const codingProfileSchema = new Schema<ICodingProfile>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  accounts: { type: [accountSchema], default: [] },
  refreshedAt: Date,
}, { timestamps: true, minimize: false });

export const CodingProfile = mongoose.model<ICodingProfile>('CodingProfile', codingProfileSchema, 'coding_profiles');
