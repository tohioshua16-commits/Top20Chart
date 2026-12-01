export interface UserProfile {
  id: string;
  email: string;
  username: string;
  avatarUrl: string;
  points: number;
  inviteCode: string;
  invitedCount: number;
  isProTier: boolean;
  isAdmin: boolean;
  createdAt: string;
}

export interface WeeklyQuota {
  weekKey: string;
  votesUsed: number;
  votesLimit: number;
  submissionsUsed: number;
  submissionsLimit: number;
  votedSongIds: string[];
  submittedSongsThisWeek: {
    id: string;
    title: string;
    artist: string;
    createdAt: string;
  }[];
}

export type ChartZone = 'top20' | 'hit_predictions' | 'rising';

export interface ChartSong {
  id: string;
  rank: number | null;
  chartZone: ChartZone;
  title: string;
  artist: string;
  genre: string;
  province: string;
  coverUrl: string;
  audioPreviewUrl: string;
  coverVariant: number;
  votesCount: number;
  previousRank: number | null;
  movement: number | null;
  isNew: boolean;
  peakRank: number;
  weeksOnChart: number;
  createdAt: string;
}

export interface PublicChartResponse {
  top20: ChartSong[];
  hitPredictions: ChartSong[];
  stats: {
    totalActiveTracks: number;
    totalVotesCast: number;
    weekLabel: string;
  };
}

export interface ReferralEntry {
  id: string;
  invitedUsername: string;
  pointsAwarded: number;
  createdAt: string;
}

export interface AuthSessionResponse {
  user: UserProfile;
  quota: WeeklyQuota;
  token?: string;
}

export interface SiteRatingComment {
  id: string;
  username: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface SiteRatingsSummary {
  averageRating: number;
  totalRatings: number;
  userRating: {
    rating: number;
    comment: string;
  } | null;
  recentRatings: SiteRatingComment[];
}
