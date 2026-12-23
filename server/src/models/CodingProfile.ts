import mongoose, { Schema } from 'mongoose';

// Coding profile tracker: the LeetCode, Codeforces and GitHub usernames a person adds, and the public stats last
// read from those sites. Nothing here is verified by InterviewIQ; it is what each site shows publicly.
export const PLATFORMS = ['leetcode', 'codeforces', 'github'] as const;
export type Platform = typeof PLATFORMS[number];
export type FetchStatus = 'ok' | 'not_found' | 'unavailable';
// Submissions per UTC day, keyed YYYY-MM-DD, for about the last year.
export type Calendar = Record<string, number>;
export type LeetCodeStats = {
  solved: { all: number; easy: number; medium: number; hard: number };
  totals: { easy: number; medium: number; hard: number } | null;
  ranking: number | null;
  contest: { rating: number; attended: number; topPercentage: number | null } | null;
  calendar: Calendar;
};
export type CodeforcesStats = {
  rating: number | null; maxRating: number | null; rank: string | null; maxRank: string | null;
  contests: number; solved: number; topTags: { tag: string; count: number }[]; calendar: Calendar;
  // user.status is read for at most this many recent submissions, so solved counts can be a lower bound.
  submissionsRead: number; capped: boolean;
};
export type GitHubStats = { publicRepos: number; followers: number; stars: number; topLanguages: { language: string; repos: number }[]; joined: string };
export type PlatformStats = LeetCodeStats | CodeforcesStats | GitHubStats;
export type PlatformEntry = { handle: string; status: FetchStatus | 'pending'; stats?: PlatformStats | null; fetchedAt?: Date; checkedAt?: Date };
export interface ICodingProfile {
  userId: mongoose.Types.ObjectId;
  leetcode?: PlatformEntry;
  codeforces?: PlatformEntry;
  github?: PlatformEntry;
  refreshedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const entrySchema = new Schema<PlatformEntry>({
  handle: { type: String, required: true, maxlength: 40 },
  status: { type: String, enum: ['ok', 'not_found', 'unavailable', 'pending'], required: true },
  stats: { type: Schema.Types.Mixed, default: null },
  // fetchedAt: when the stats were last read successfully; checkedAt: when the site was last asked.
  fetchedAt: Date,
  checkedAt: Date,
}, { _id: false });
const codingProfileSchema = new Schema<ICodingProfile>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  leetcode: entrySchema,
  codeforces: entrySchema,
  github: entrySchema,
  refreshedAt: Date,
}, { timestamps: true, minimize: false });

export const CodingProfile = mongoose.model<ICodingProfile>('CodingProfile', codingProfileSchema, 'coding_profiles');
