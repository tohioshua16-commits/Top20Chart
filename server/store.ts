import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  ChartSong,
  PublicChartResponse,
  ReferralEntry,
  SiteRatingsSummary,
  UserProfile,
  WeeklyQuota,
} from '../src/types/chart.ts';

interface StoredUser {
  id: string;
  email: string;
  username: string;
  avatarUrl: string;
  passwordHash: string;
  points: number;
  inviteCode: string;
  invitedByUserId: string | null;
  invitedCount: number;
  isAdmin?: boolean;
  createdAt: string;
}

interface StoredSong {
  id: string;
  title: string;
  artist: string;
  genre: string;
  province: string;
  coverUrl: string;
  audioPreviewUrl: string;
  coverVariant: number;
  submittedByUserId: string;
  weekKey: string;
  votesCount: number;
  previousRank: number | null;
  peakRank: number;
  weeksOnChart: number;
  status: 'active' | 'archived';
  createdAt: string;
}

interface StoredVote {
  id: string;
  userId: string;
  songId: string;
  weekKey: string;
  createdAt: string;
}

interface StoredReferral {
  id: string;
  inviterUserId: string;
  invitedUserId: string;
  invitedUsername: string;
  pointsAwarded: number;
  createdAt: string;
}

interface StoredSiteRating {
  id: string;
  userId: string;
  rating: number;
  comment: string;
  createdAt: string;
  updatedAt: string;
}

interface DatabaseState {
  users: StoredUser[];
  songs: StoredSong[];
  votes: StoredVote[];
  referrals: StoredReferral[];
  siteRatings?: StoredSiteRating[];
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'chart-db.json');
const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto.createHash('sha256').update(process.cwd() + '_png_top20_chart_v1').digest('hex');

const POINTS_PER_REFERRAL = 250;
const PRO_TIER_THRESHOLD = 1000;
const ADMIN_EMAILS = new Set(
  ['maljosh16@gmail.com', ...(process.env.ADMIN_EMAILS || '').split(',')]
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

export function getIsoWeekKey(date = new Date()): string {
  const temp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getWeekDisplayLabel(date = new Date()): string {
  const weekKey = getIsoWeekKey(date);
  const formatted = date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  return `Chart Week ${weekKey} · Updated ${formatted}`;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createSessionToken(userId: string): string {
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + 1000 * 60 * 60 * 24 * 30 }),
    'utf8'
  ).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined): string | null {
  if (!token || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed.uid || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return String(parsed.uid);
  } catch {
    return null;
  }
}

function generateInviteCode(username: string): string {
  const prefix = username
    .replace(/[^a-zA-Z0-9]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(3, 'P');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase().slice(0, 4);
  return `${prefix}${rand}`;
}

function createSeedDatabase(): DatabaseState {
  const now = Date.now();
  const seedUserId = 'seed-curator-png';
  const seedUsers: StoredUser[] = [
    {
      id: seedUserId,
      email: 'chartdesk@gmail.com',
      username: 'png_chart_desk',
      avatarUrl: '',
      passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
      points: 1250,
      inviteCode: 'PNGDESK1',
      invitedByUserId: null,
      invitedCount: 5,
      createdAt: new Date(now - 86400000 * 45).toISOString(),
    },
  ];

  // 30 authentic PNG & Pacific tracks:
  // #1-#20 populate the visible PNG TOP 20 MUSIC CHART
  // #21-#25 populate Hit Predictions (always 5 songs)
  // #26-#30 sit in the hidden Top 100 pool ready to climb when fans search & vote
  const tracks: Array<{
    title: string;
    artist: string;
    genre: string;
    province: string;
    coverUrl: string;
    votesCount: number;
    previousRank: number | null;
    weeksOnChart: number;
  }> = [
    {
      title: 'Kundu Heartbeat',
      artist: 'Jaro & The Garamut Collective',
      genre: 'PNG Contemporary',
      province: 'NCD · Port Moresby',
      coverUrl: '/src/assets/images/cover_kundu_beats_1796041547220.jpg',
      votesCount: 1842,
      previousRank: 2,
      weeksOnChart: 9,
    },
    {
      title: 'Highlands Rain',
      artist: 'Meri Kuman',
      genre: 'Highlands Soul',
      province: 'Western Highlands',
      coverUrl: '/src/assets/images/cover_highlands_soul_1796041547729.jpg',
      votesCount: 1715,
      previousRank: 1,
      weeksOnChart: 12,
    },
    {
      title: 'Moresby Midnight',
      artist: 'Boma Kila',
      genre: 'Tok Pisin Hip-Hop',
      province: 'NCD · Port Moresby',
      coverUrl: '/src/assets/images/cover_moresby_nights_1796041549682.jpg',
      votesCount: 1590,
      previousRank: 5,
      weeksOnChart: 6,
    },
    {
      title: 'Coral Horizon',
      artist: 'Talaia Acoustic',
      genre: 'Coastal Acoustic',
      province: 'Milne Bay',
      coverUrl: '/src/assets/images/cover_coral_acoustic_1796041549459.jpg',
      votesCount: 1468,
      previousRank: 3,
      weeksOnChart: 11,
    },
    {
      title: 'Rabaul Rising',
      artist: 'Tolai Brass & Roots',
      genre: 'Island Reggae',
      province: 'East New Britain',
      coverUrl: '',
      votesCount: 1384,
      previousRank: 6,
      weeksOnChart: 8,
    },
    {
      title: 'Lae City Lights',
      artist: 'Morobe Flow',
      genre: 'PNG Afro-Fusion',
      province: 'Morobe',
      coverUrl: '',
      votesCount: 1295,
      previousRank: 4,
      weeksOnChart: 10,
    },
    {
      title: 'Sepik Drift',
      artist: 'Wewak Voices',
      genre: 'Pacific R&B',
      province: 'East Sepik',
      coverUrl: '',
      votesCount: 1210,
      previousRank: 9,
      weeksOnChart: 5,
    },
    {
      title: 'Bird of Paradise',
      artist: 'Nadia Tau',
      genre: 'Neo-Soul',
      province: 'Central Province',
      coverUrl: '',
      votesCount: 1154,
      previousRank: 7,
      weeksOnChart: 7,
    },
    {
      title: 'Kokoda Dawn',
      artist: 'Oro Sons',
      genre: 'Folk Rock',
      province: 'Northern (Oro)',
      coverUrl: '',
      votesCount: 1088,
      previousRank: null,
      weeksOnChart: 1,
    },
    {
      title: 'Madang Breeze',
      artist: 'Kalibobo Sound',
      genre: 'Island Reggae',
      province: 'Madang',
      coverUrl: '',
      votesCount: 1024,
      previousRank: 8,
      weeksOnChart: 14,
    },
    {
      title: 'Goroka Morning',
      artist: 'Asaro Strings',
      genre: 'Acoustic Fusion',
      province: 'Eastern Highlands',
      coverUrl: '',
      votesCount: 965,
      previousRank: 12,
      weeksOnChart: 4,
    },
    {
      title: 'Kavieng Tide',
      artist: 'Nusa Island Band',
      genre: 'Island Pop',
      province: 'New Ireland',
      coverUrl: '',
      votesCount: 912,
      previousRank: 10,
      weeksOnChart: 9,
    },
    {
      title: 'Waigani Hustle',
      artist: 'Kone & Yung T',
      genre: 'Tok Pisin Hip-Hop',
      province: 'NCD · Port Moresby',
      coverUrl: '',
      votesCount: 864,
      previousRank: 15,
      weeksOnChart: 3,
    },
    {
      title: 'Bougainville Gold',
      artist: 'Buka Roots Crew',
      genre: 'Roots Reggae',
      province: 'Bougainville',
      coverUrl: '',
      votesCount: 819,
      previousRank: 11,
      weeksOnChart: 6,
    },
    {
      title: 'Hagen Mist',
      artist: 'Kuk Heritage',
      genre: 'PNG Contemporary',
      province: 'Western Highlands',
      coverUrl: '',
      votesCount: 775,
      previousRank: 14,
      weeksOnChart: 5,
    },
    {
      title: 'Manus Blue',
      artist: 'Lorengau Collective',
      genre: 'Coastal Acoustic',
      province: 'Manus',
      coverUrl: '',
      votesCount: 730,
      previousRank: 17,
      weeksOnChart: 4,
    },
    {
      title: 'Singsing Anthem',
      artist: 'Simbu Harmony',
      genre: 'Gospel Fusion',
      province: 'Simbu',
      coverUrl: '',
      votesCount: 688,
      previousRank: 13,
      weeksOnChart: 8,
    },
    {
      title: 'Ela Beach Sunset',
      artist: 'Vani & Kora',
      genre: 'Pacific R&B',
      province: 'NCD · Port Moresby',
      coverUrl: '',
      votesCount: 642,
      previousRank: 19,
      weeksOnChart: 2,
    },
    {
      title: 'Fly River Echo',
      artist: 'Daru Delta',
      genre: 'Island Reggae',
      province: 'Western Province',
      coverUrl: '',
      votesCount: 595,
      previousRank: 16,
      weeksOnChart: 7,
    },
    {
      title: 'Kimbe Bay',
      artist: 'Talasea Waves',
      genre: 'Island Pop',
      province: 'West New Britain',
      coverUrl: '',
      votesCount: 548,
      previousRank: 18,
      weeksOnChart: 6,
    },
    // Hit Predictions (#21 - #25)
    {
      title: 'Alotau Firelight',
      artist: 'Samarai Keys',
      genre: 'PNG Afro-Fusion',
      province: 'Milne Bay',
      coverUrl: '',
      votesCount: 512,
      previousRank: 23,
      weeksOnChart: 2,
    },
    {
      title: 'Vanimo Swell',
      artist: 'Sandaun Surf',
      genre: 'Coastal Acoustic',
      province: 'West Sepik',
      coverUrl: '',
      votesCount: 486,
      previousRank: 24,
      weeksOnChart: 2,
    },
    {
      title: 'Tari Ridge',
      artist: 'Hela Voices',
      genre: 'Highlands Soul',
      province: 'Hela',
      coverUrl: '',
      votesCount: 459,
      previousRank: 21,
      weeksOnChart: 3,
    },
    {
      title: 'Popondetta Groove',
      artist: 'Iga Boys',
      genre: 'Tok Pisin Hip-Hop',
      province: 'Northern (Oro)',
      coverUrl: '',
      votesCount: 432,
      previousRank: null,
      weeksOnChart: 1,
    },
    {
      title: 'Kerema Sunset',
      artist: 'Gulf Coast Choir',
      genre: 'Gospel Fusion',
      province: 'Gulf',
      coverUrl: '',
      votesCount: 408,
      previousRank: 25,
      weeksOnChart: 2,
    },
    // Hidden Top 100 Pool (#26 - #30) - never shown in public chart lists, searchable to vote!
    {
      title: 'Kundiawa Stars',
      artist: 'Chimbu Electric',
      genre: 'PNG Contemporary',
      province: 'Simbu',
      coverUrl: '',
      votesCount: 380,
      previousRank: null,
      weeksOnChart: 1,
    },
    {
      title: 'Kokopo Drumline',
      artist: 'Gazelle Crew',
      genre: 'Island Reggae',
      province: 'East New Britain',
      coverUrl: '',
      votesCount: 345,
      previousRank: null,
      weeksOnChart: 1,
    },
    {
      title: 'Wabag Valley',
      artist: 'Enga Strings',
      genre: 'Acoustic Fusion',
      province: 'Enga',
      coverUrl: '',
      votesCount: 310,
      previousRank: null,
      weeksOnChart: 1,
    },
    {
      title: 'Mendi Cold Nights',
      artist: 'SHP Collective',
      genre: 'Pacific R&B',
      province: 'Southern Highlands',
      coverUrl: '',
      votesCount: 275,
      previousRank: null,
      weeksOnChart: 1,
    },
    {
      title: 'Konedobu Bounce',
      artist: 'Lani Beats',
      genre: 'Tok Pisin Hip-Hop',
      province: 'NCD · Port Moresby',
      coverUrl: '',
      votesCount: 240,
      previousRank: null,
      weeksOnChart: 1,
    },
  ];

  const weekKey = getIsoWeekKey();
  const songs: StoredSong[] = tracks.map((t, index) => ({
    id: `song-${String(index + 1).padStart(3, '0')}`,
    title: t.title,
    artist: t.artist,
    genre: t.genre,
    province: t.province,
    coverUrl: t.coverUrl,
    audioPreviewUrl: '',
    coverVariant: index % 6,
    submittedByUserId: seedUserId,
    weekKey: '2026-W01',
    votesCount: t.votesCount,
    previousRank: t.previousRank,
    peakRank: index + 1,
    weeksOnChart: t.weeksOnChart,
    status: 'active',
    createdAt: new Date(now - (35 - index) * 3600000).toISOString(),
  }));

  // Ensure seed song weekKey is not the current week so curator isn't counted in current week
  if (weekKey === '2026-W01') {
    songs.forEach((s) => {
      s.weekKey = '2025-W52';
    });
  }

  return {
    users: seedUsers,
    songs,
    votes: [],
    referrals: [],
    siteRatings: [],
  };
}

class ChartStore {
  private state: DatabaseState;

  constructor() {
    this.state = this.load();
  }

  private load(): DatabaseState {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseState;
        if (parsed && Array.isArray(parsed.songs) && Array.isArray(parsed.users)) {
          if (!Array.isArray(parsed.siteRatings)) parsed.siteRatings = [];
          return parsed;
        }
      }
    } catch (err) {
      console.error('Failed to read persisted chart store, re-seeding:', err);
    }
    const fresh = createSeedDatabase();
    this.saveState(fresh);
    return fresh;
  }

  private saveState(state: DatabaseState = this.state) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DB_FILE, JSON.stringify(state, null, 2), 'utf8');
  }

  private isUserAdmin(user?: StoredUser | null): boolean {
    if (!user) return false;
    return Boolean(user.isAdmin) || ADMIN_EMAILS.has(user.email.trim().toLowerCase());
  }

  private toUserProfile(u: StoredUser): UserProfile {
    return {
      id: u.id,
      email: u.email,
      username: u.username,
      avatarUrl: u.avatarUrl,
      points: u.points,
      inviteCode: u.inviteCode,
      invitedCount: u.invitedCount,
      isProTier: u.points >= PRO_TIER_THRESHOLD,
      isAdmin: this.isUserAdmin(u),
      createdAt: u.createdAt,
    };
  }

  private getSortedActiveSongs(): StoredSong[] {
    return [...this.state.songs]
      .filter((s) => s.status === 'active')
      .sort((a, b) => {
        if (b.votesCount !== a.votesCount) return b.votesCount - a.votesCount;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
  }

  private getRankedPool(): StoredSong[] {
    return this.getSortedActiveSongs().slice(0, 100);
  }

  private toChartSong(song: StoredSong, rankIndex: number | null): ChartSong {
    // Ranks 1..20 -> top20, Ranks 21..25 -> hit_predictions, Ranks 26..100 -> hidden ('rising', rank: null)
    let chartZone: ChartSong['chartZone'] = 'rising';
    let publicRank: number | null = null;
    let movement: number | null = null;

    if (rankIndex !== null) {
      const actualRank = rankIndex + 1;
      if (actualRank <= 20) {
        chartZone = 'top20';
        publicRank = actualRank;
        movement = song.previousRank !== null ? song.previousRank - actualRank : null;
      } else if (actualRank <= 25) {
        chartZone = 'hit_predictions';
        publicRank = actualRank;
        movement = song.previousRank !== null ? song.previousRank - actualRank : null;
      }
    }

    return {
      id: song.id,
      rank: publicRank,
      chartZone,
      title: song.title,
      artist: song.artist,
      genre: song.genre,
      province: song.province,
      coverUrl: song.coverUrl,
      audioPreviewUrl: song.audioPreviewUrl,
      coverVariant: song.coverVariant,
      votesCount: song.votesCount,
      previousRank: publicRank !== null ? song.previousRank : null,
      movement,
      isNew: song.previousRank === null && publicRank !== null,
      peakRank: Math.min(song.peakRank, publicRank ?? 100),
      weeksOnChart: song.weeksOnChart,
      createdAt: song.createdAt,
    };
  }

  getPublicCharts(): PublicChartResponse {
    const pool = this.getRankedPool();
    const top20 = pool.slice(0, 20).map((s, idx) => this.toChartSong(s, idx));
    const hitPredictions = pool.slice(20, 25).map((s, idx) => this.toChartSong(s, idx + 20));
    const totalVotesCast = this.state.songs.reduce((acc, s) => acc + s.votesCount, 0);

    return {
      top20,
      hitPredictions,
      stats: {
        totalActiveTracks: pool.length,
        totalVotesCast,
        weekLabel: getWeekDisplayLabel(),
      },
    };
  }

  searchSongs(query: string): ChartSong[] {
    const q = query.trim().toLowerCase();
    const allActive = this.getSortedActiveSongs();
    const results: ChartSong[] = [];

    for (let i = 0; i < allActive.length; i++) {
      const song = allActive[i];
      if (
        !q ||
        song.title.toLowerCase().includes(q) ||
        song.artist.toLowerCase().includes(q) ||
        song.genre.toLowerCase().includes(q) ||
        song.province.toLowerCase().includes(q)
      ) {
        results.push(this.toChartSong(song, i < 100 ? i : null));
      }
      if (results.length >= 25) break;
    }

    return results;
  }

  getSongById(songId: string): ChartSong | null {
    const allActive = this.getSortedActiveSongs();
    const idx = allActive.findIndex((s) => s.id === songId);
    if (idx === -1) return null;
    return this.toChartSong(allActive[idx], idx < 100 ? idx : null);
  }

  getUserQuota(userId: string): WeeklyQuota {
    const user = this.state.users.find((u) => u.id === userId);
    const weekKey = getIsoWeekKey();
    const isAdmin = this.isUserAdmin(user);
    const isPro = user ? user.points >= PRO_TIER_THRESHOLD : false;
    const votesLimit = isPro ? 5 : 2;
    const submissionsLimit = isAdmin ? 999999 : isPro ? 3 : 1;

    const userVotes = this.state.votes.filter(
      (v) => v.userId === userId && v.weekKey === weekKey
    );
    const userSubmissions = this.state.songs.filter(
      (s) => s.submittedByUserId === userId && s.weekKey === weekKey
    );

    return {
      weekKey,
      votesUsed: userVotes.length,
      votesLimit,
      submissionsUsed: userSubmissions.length,
      submissionsLimit,
      votedSongIds: userVotes.map((v) => v.songId),
      submittedSongsThisWeek: userSubmissions.map((s) => ({
        id: s.id,
        title: s.title,
        artist: s.artist,
        createdAt: s.createdAt,
      })),
    };
  }

  getUserById(userId: string): { user: UserProfile; quota: WeeklyQuota } | null {
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) return null;
    return {
      user: this.toUserProfile(user),
      quota: this.getUserQuota(user.id),
    };
  }

  registerUser(input: {
    email: string;
    password: string;
    username: string;
    avatarUrl?: string;
    inviteCode?: string;
  }): { user: UserProfile; quota: WeeklyQuota; token: string } {
    const email = input.email.trim().toLowerCase();
    const username = input.username.trim();
    const password = input.password;

    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(email)) {
      throw new Error('Please use a valid @gmail.com email address.');
    }
    if (!/^[a-zA-Z0-9_]{3,24}$/.test(username)) {
      throw new Error('Username must be 3 to 24 characters (letters, numbers, or underscores).');
    }
    if (!password || password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    if (this.state.users.some((u) => u.email === email)) {
      throw new Error('An account with this Gmail address already exists.');
    }
    if (this.state.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      throw new Error('That username is already taken. Please choose another.');
    }

    let inviter: StoredUser | undefined;
    const rawCode = input.inviteCode?.trim().toUpperCase();
    if (rawCode) {
      inviter = this.state.users.find((u) => u.inviteCode.toUpperCase() === rawCode);
      if (!inviter) {
        throw new Error('Invite code not found. Double-check the code or leave it blank.');
      }
    }

    let inviteCode = generateInviteCode(username);
    while (this.state.users.some((u) => u.inviteCode === inviteCode)) {
      inviteCode = generateInviteCode(username);
    }

    const newUser: StoredUser = {
      id: `user-${crypto.randomUUID()}`,
      email,
      username,
      avatarUrl: (input.avatarUrl || '').slice(0, 250_000),
      passwordHash: hashPassword(password),
      points: 0,
      inviteCode,
      invitedByUserId: inviter ? inviter.id : null,
      invitedCount: 0,
      isAdmin: ADMIN_EMAILS.has(email),
      createdAt: new Date().toISOString(),
    };

    this.state.users.push(newUser);

    if (inviter) {
      inviter.points += POINTS_PER_REFERRAL;
      inviter.invitedCount += 1;
      this.state.referrals.push({
        id: `ref-${crypto.randomUUID()}`,
        inviterUserId: inviter.id,
        invitedUserId: newUser.id,
        invitedUsername: newUser.username,
        pointsAwarded: POINTS_PER_REFERRAL,
        createdAt: new Date().toISOString(),
      });
    }

    this.saveState();
    const token = createSessionToken(newUser.id);
    return {
      user: this.toUserProfile(newUser),
      quota: this.getUserQuota(newUser.id),
      token,
    };
  }

  loginUser(input: { email: string; password: string }): {
    user: UserProfile;
    quota: WeeklyQuota;
    token: string;
  } {
    const email = input.email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(email)) {
      throw new Error('Please sign in with a @gmail.com address.');
    }
    const user = this.state.users.find((u) => u.email === email);
    if (!user || !verifyPassword(input.password, user.passwordHash)) {
      throw new Error('Invalid Gmail address or password.');
    }
    const token = createSessionToken(user.id);
    return {
      user: this.toUserProfile(user),
      quota: this.getUserQuota(user.id),
      token,
    };
  }

  updateProfile(
    userId: string,
    input: { username?: string; avatarUrl?: string }
  ): { user: UserProfile; quota: WeeklyQuota } {
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) throw new Error('Account not found.');

    if (typeof input.username === 'string') {
      const nextUsername = input.username.trim();
      if (!/^[a-zA-Z0-9_]{3,24}$/.test(nextUsername)) {
        throw new Error('Username must be 3 to 24 characters (letters, numbers, or underscores).');
      }
      if (
        this.state.users.some(
          (u) => u.id !== userId && u.username.toLowerCase() === nextUsername.toLowerCase()
        )
      ) {
        throw new Error('That username is already taken.');
      }
      user.username = nextUsername;
    }

    if (typeof input.avatarUrl === 'string') {
      user.avatarUrl = input.avatarUrl.slice(0, 250_000);
    }

    this.saveState();
    return {
      user: this.toUserProfile(user),
      quota: this.getUserQuota(user.id),
    };
  }

  submitSong(
    userId: string,
    input: {
      title: string;
      artist: string;
      genre: string;
      province: string;
      audioPreviewUrl?: string;
      coverUrl?: string;
      initialVotes?: number;
    }
  ): { song: ChartSong; quota: WeeklyQuota } {
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) throw new Error('Sign in with Gmail before submitting a song.');

    const isAdmin = this.isUserAdmin(user);
    const quota = this.getUserQuota(userId);
    if (!isAdmin && quota.submissionsUsed >= quota.submissionsLimit) {
      const upgradeNote =
        user.points < PRO_TIER_THRESHOLD
          ? ` Reach 1,000 invite points to unlock 3 submissions per week.`
          : '';
      throw new Error(
        `Weekly submission limit reached (${quota.submissionsUsed}/${quota.submissionsLimit}).${upgradeNote}`
      );
    }

    const title = input.title.trim();
    const artist = input.artist.trim();
    const genre = input.genre.trim() || 'PNG Local';
    const province = input.province.trim() || 'NCD · Port Moresby';

    if (title.length < 1 || title.length > 100) {
      throw new Error('Song title must be between 1 and 100 characters.');
    }
    if (artist.length < 1 || artist.length > 80) {
      throw new Error('Artist name must be between 1 and 80 characters.');
    }

    const duplicate = this.state.songs.find(
      (s) =>
        s.status === 'active' &&
        s.title.toLowerCase() === title.toLowerCase() &&
        s.artist.toLowerCase() === artist.toLowerCase()
    );
    if (duplicate) {
      throw new Error('This song is already in the chart system. Search for it to cast a vote!');
    }

    if (isAdmin) {
      for (const song of this.state.songs) {
        if (song.status === 'active' && song.submittedByUserId === 'seed-curator-png') {
          song.status = 'archived';
        }
      }
    }

    const starterVotes =
      isAdmin && typeof input.initialVotes === 'number' && Number.isFinite(input.initialVotes)
        ? Math.min(100000, Math.max(1, Math.floor(input.initialVotes)))
        : 1;

    const newSong: StoredSong = {
      id: `song-${crypto.randomUUID().slice(0, 8)}`,
      title,
      artist,
      genre: genre.slice(0, 40),
      province: province.slice(0, 60),
      coverUrl: (input.coverUrl || '').slice(0, 250_000),
      audioPreviewUrl: (input.audioPreviewUrl || '').trim().slice(0, 300),
      coverVariant: this.state.songs.length % 6,
      submittedByUserId: userId,
      weekKey: quota.weekKey,
      votesCount: starterVotes,
      previousRank: null,
      peakRank: 100,
      weeksOnChart: 1,
      status: 'active',
      createdAt: new Date().toISOString(),
    };

    this.state.songs.push(newSong);
    this.saveState();

    const allActive = this.getSortedActiveSongs();
    const idx = allActive.findIndex((s) => s.id === newSong.id);
    return {
      song: this.toChartSong(newSong, idx !== -1 && idx < 100 ? idx : null),
      quota: this.getUserQuota(userId),
    };
  }

  deleteSong(userId: string, songId: string): PublicChartResponse {
    const user = this.state.users.find((u) => u.id === userId);
    if (!this.isUserAdmin(user)) {
      throw new Error('Admin access required to remove songs.');
    }
    const song = this.state.songs.find((s) => s.id === songId && s.status === 'active');
    if (!song) {
      throw new Error('Song not found on the chart.');
    }
    song.status = 'archived';
    this.saveState();
    return this.getPublicCharts();
  }

  clearDemoSongs(userId: string): { charts: PublicChartResponse; removedCount: number } {
    const user = this.state.users.find((u) => u.id === userId);
    if (!this.isUserAdmin(user)) {
      throw new Error('Admin access required to clear sample songs.');
    }
    let removedCount = 0;
    for (const song of this.state.songs) {
      if (song.status === 'active' && song.submittedByUserId === 'seed-curator-png') {
        song.status = 'archived';
        removedCount += 1;
      }
    }
    this.saveState();
    return {
      charts: this.getPublicCharts(),
      removedCount,
    };
  }

  castVote(
    userId: string,
    songId: string
  ): { charts: PublicChartResponse; quota: WeeklyQuota; votedSong: ChartSong } {
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) throw new Error('Sign in with Gmail to cast your vote.');

    const song = this.state.songs.find((s) => s.id === songId && s.status === 'active');
    if (!song) throw new Error('Song not found in active chart pool.');

    const quota = this.getUserQuota(userId);
    if (quota.votedSongIds.includes(songId)) {
      throw new Error('You already voted for this song this week.');
    }
    if (quota.votesUsed >= quota.votesLimit) {
      const upgradeNote =
        user.points < PRO_TIER_THRESHOLD
          ? ` Invite friends to reach 1,000 points and unlock 5 votes per week.`
          : '';
      throw new Error(
        `Weekly vote limit reached (${quota.votesUsed}/${quota.votesLimit}).${upgradeNote}`
      );
    }

    this.state.votes.push({
      id: `vote-${crypto.randomUUID()}`,
      userId,
      songId,
      weekKey: quota.weekKey,
      createdAt: new Date().toISOString(),
    });
    song.votesCount += 1;

    // Recalculate peakRank if song climbs into Top 25
    const pool = this.getRankedPool();
    const idx = pool.findIndex((s) => s.id === songId);
    if (idx !== -1 && idx + 1 < song.peakRank) {
      song.peakRank = idx + 1;
    }

    this.saveState();

    return {
      charts: this.getPublicCharts(),
      quota: this.getUserQuota(userId),
      votedSong: this.toChartSong(song, idx === -1 ? null : idx),
    };
  }

  getReferrals(userId: string): ReferralEntry[] {
    return this.state.referrals
      .filter((r) => r.inviterUserId === userId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map((r) => ({
        id: r.id,
        invitedUsername: r.invitedUsername,
        pointsAwarded: r.pointsAwarded,
        createdAt: r.createdAt,
      }));
  }

  getSiteRatings(userId?: string | null): SiteRatingsSummary {
    const ratings = this.state.siteRatings || [];
    const totalRatings = ratings.length;
    const sum = ratings.reduce((acc, r) => acc + r.rating, 0);
    const averageRating = totalRatings > 0 ? Math.round((sum / totalRatings) * 10) / 10 : 0;

    const mine = userId ? ratings.find((r) => r.userId === userId) : undefined;
    const recentRatings = [...ratings]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .map((r) => {
        const author = this.state.users.find((u) => u.id === r.userId);
        if (!author || this.isUserAdmin(author)) return null;
        return {
          id: r.id,
          username: author.username,
          rating: r.rating,
          comment: r.comment,
          createdAt: r.updatedAt,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .slice(0, 5);

    return {
      averageRating,
      totalRatings,
      userRating: mine ? { rating: mine.rating, comment: mine.comment } : null,
      recentRatings,
    };
  }

  submitSiteRating(
    userId: string,
    input: { rating: number; comment?: string }
  ): SiteRatingsSummary {
    const user = this.state.users.find((u) => u.id === userId);
    if (!user) throw new Error('Sign in with Gmail to rate the website.');

    const rating = Math.floor(Number(input.rating));
    if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
      throw new Error('Please choose a rating between 1 and 5 stars.');
    }
    const comment = (input.comment || '').trim().slice(0, 240);

    if (!Array.isArray(this.state.siteRatings)) {
      this.state.siteRatings = [];
    }
    const now = new Date().toISOString();
    const existing = this.state.siteRatings.find((r) => r.userId === userId);
    if (existing) {
      existing.rating = rating;
      existing.comment = comment;
      existing.updatedAt = now;
    } else {
      this.state.siteRatings.push({
        id: `rating-${crypto.randomUUID().slice(0, 8)}`,
        userId,
        rating,
        comment,
        createdAt: now,
        updatedAt: now,
      });
    }

    this.saveState();
    return this.getSiteRatings(userId);
  }
}

export const chartStore = new ChartStore();
