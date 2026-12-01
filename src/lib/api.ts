import { isSupabaseConfigured, supabase } from './supabase';
import type {
  AuthSessionResponse,
  ChartSong,
  ChartZone,
  PublicChartResponse,
  ReferralEntry,
  SiteRatingsSummary,
  UserProfile,
  WeeklyQuota,
} from '../types/chart';

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const res = await fetch(url, {
    ...init,
    credentials: 'include',
    headers,
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Chart backend unavailable. On Netlify, add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in Environment variables and redeploy.'
    );
  }

  const data = await res.json().catch(() => {
    throw new Error('Invalid JSON response from chart server.');
  });

  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Request failed. Please try again.');
  }
  return data as T;
}

function getIsoWeekKey(date = new Date()): string {
  const temp = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const dayNum = temp.getUTCDay() || 7;
  temp.setUTCDate(temp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(temp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((temp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${temp.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

function mapSupabaseSong(row: Record<string, unknown>, forcedZone?: ChartZone): ChartSong {
  const rank = typeof row.rank === 'number' ? row.rank : null;
  const previousRank = typeof row.previous_rank === 'number' ? row.previous_rank : null;
  const zone: ChartZone =
    forcedZone ||
    (row.chart_zone === 'top20' || row.chart_zone === 'hit_predictions'
      ? row.chart_zone
      : rank !== null && rank <= 20
      ? 'top20'
      : rank !== null && rank <= 25
      ? 'hit_predictions'
      : 'rising');

  return {
    id: String(row.id),
    rank: zone === 'rising' ? null : rank,
    chartZone: zone,
    title: String(row.title || ''),
    artist: String(row.artist || ''),
    genre: String(row.genre || 'PNG Local'),
    province: String(row.province || 'NCD · Port Moresby'),
    coverUrl: String(row.cover_url || ''),
    audioPreviewUrl: String(row.audio_preview_url || ''),
    coverVariant: Number(row.cover_variant || 0),
    votesCount: Number(row.votes_count || 0),
    previousRank,
    movement: rank !== null && previousRank !== null ? previousRank - rank : null,
    isNew: rank !== null && previousRank === null,
    peakRank: Number(row.peak_rank || rank || 100),
    weeksOnChart: Number(row.weeks_on_chart || 1),
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

function mapSupabaseChartPayload(data: Record<string, unknown>): PublicChartResponse {
  const top20Raw = Array.isArray(data.top20) ? data.top20 : [];
  const hitRaw = Array.isArray(data.hitPredictions) ? data.hitPredictions : [];
  const weekKey = typeof data.weekKey === 'string' ? data.weekKey : getIsoWeekKey();
  return {
    top20: top20Raw.map((r) => mapSupabaseSong(r as Record<string, unknown>, 'top20')),
    hitPredictions: hitRaw.map((r) => mapSupabaseSong(r as Record<string, unknown>, 'hit_predictions')),
    stats: {
      totalActiveTracks: Number(data.totalActiveTracks || top20Raw.length + hitRaw.length),
      totalVotesCast: Number(data.totalVotesCast || 0),
      weekLabel: `Chart Week ${weekKey}`,
    },
  };
}

async function fetchSupabaseSession(): Promise<AuthSessionResponse> {
  if (!supabase) throw new Error('Supabase client not configured.');
  const { data: authData, error: authErr } = await supabase.auth.getUser();
  if (authErr || !authData.user) {
    throw new Error('Not signed in.');
  }

  const authUser = authData.user;
  const email = (authUser.email || '').toLowerCase();
  if (!/^[a-z0-9._%+-]+@gmail\.com$/.test(email)) {
    await supabase.auth.signOut().catch(() => {});
    throw new Error('Only @gmail.com Google accounts are eligible to vote and submit songs.');
  }

  let { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', authUser.id)
    .maybeSingle();

  const metaAvatar = String(
    authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || ''
  );

  if (!profile) {
    const baseName = email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '').slice(0, 14) || 'pngfan';
    const suffix = authUser.id.slice(0, 4);
    const defaultUsername = `${baseName}_${suffix}`.slice(0, 24);
    const inviteCode = `${baseName.slice(0, 4).toUpperCase().padEnd(3, 'P')}${suffix.toUpperCase()}`;

    const { data: inserted, error: insertErr } = await supabase
      .from('profiles')
      .insert({
        id: authUser.id,
        email,
        username: defaultUsername,
        avatar_url: metaAvatar,
        invite_code: inviteCode,
      })
      .select()
      .single();
    if (insertErr) throw new Error(insertErr.message);
    profile = inserted;
  }

  if (typeof window !== 'undefined') {
    const pendingInvite = localStorage.getItem('png_chart_pending_invite');
    if (pendingInvite) {
      localStorage.removeItem('png_chart_pending_invite');
      await supabase.rpc('redeem_invite_code', { code: pendingInvite });
      const { data: refreshed } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', authUser.id)
        .maybeSingle();
      if (refreshed) profile = refreshed;
    }
  }

  const weekKey = getIsoWeekKey();
  const [{ data: votesData }, { data: subsData }] = await Promise.all([
    supabase.from('votes').select('song_id').eq('user_id', authUser.id).eq('week_key', weekKey),
    supabase
      .from('songs')
      .select('id, title, artist, created_at')
      .eq('submitted_by', authUser.id)
      .eq('week_key', weekKey),
  ]);

  const points = Number(profile.points || 0);
  const isProTier = points >= 1000;
  const isAdmin = Boolean(profile.is_admin) || email === 'maljosh16@gmail.com';
  const user: UserProfile = {
    id: String(profile.id),
    email: String(profile.email),
    username: String(profile.username),
    avatarUrl: String(profile.avatar_url || ''),
    points,
    inviteCode: String(profile.invite_code),
    invitedCount: Number(profile.invited_count || 0),
    isProTier,
    isAdmin,
    createdAt: String(profile.created_at),
  };

  const quota: WeeklyQuota = {
    weekKey,
    votesUsed: votesData?.length || 0,
    votesLimit: isProTier ? 5 : 2,
    submissionsUsed: subsData?.length || 0,
    submissionsLimit: isAdmin ? 999999 : isProTier ? 3 : 1,
    votedSongIds: (votesData || []).map((v) => String(v.song_id)),
    submittedSongsThisWeek: (subsData || []).map((s) => ({
      id: String(s.id),
      title: String(s.title),
      artist: String(s.artist),
      createdAt: String(s.created_at),
    })),
  };

  return { user, quota };
}

export const chartApi = {
  getCharts: async (): Promise<PublicChartResponse> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('get_public_charts');
      if (error) throw new Error(error.message);
      return mapSupabaseChartPayload((data || {}) as Record<string, unknown>);
    }
    return apiFetch<PublicChartResponse>('/api/charts');
  },

  searchSongs: async (query: string): Promise<{ songs: ChartSong[] }> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('search_chart_songs', { search_query: query });
      if (error) throw new Error(error.message);
      return {
        songs: (Array.isArray(data) ? data : []).map((r) =>
          mapSupabaseSong(r as Record<string, unknown>)
        ),
      };
    }
    return apiFetch<{ songs: ChartSong[] }>(`/api/songs/search?q=${encodeURIComponent(query)}`);
  },

  getSong: async (songId: string): Promise<{ song: ChartSong }> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('get_chart_song', { target_song_id: songId });
      if (error) throw new Error(error.message);
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error('Song not found on the chart.');
      return { song: mapSupabaseSong(row as Record<string, unknown>) };
    }
    return apiFetch<{ song: ChartSong }>(`/api/songs/${encodeURIComponent(songId)}`);
  },

  getSession: async (): Promise<AuthSessionResponse> => {
    if (isSupabaseConfigured && supabase) {
      return fetchSupabaseSession();
    }
    return apiFetch<AuthSessionResponse>('/api/auth/me');
  },

  register: async (payload: {
    email: string;
    password: string;
    username: string;
    avatarUrl?: string;
    inviteCode?: string;
  }) => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: payload.email,
        password: payload.password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            username: payload.username.trim(),
            avatar_url: payload.avatarUrl || '',
            invite_code: payload.inviteCode?.trim() || '',
          },
        },
      });
      if (error) throw new Error(error.message);
      if (!data.user) throw new Error('Unable to create account. Please try again.');

      if (!data.session) {
        throw new Error(
          'CONFIRM_EMAIL: Account created! Please open your Gmail inbox, tap the Supabase confirmation link, and then sign in.'
        );
      }

      const inviteCode = `${payload.username
        .replace(/[^a-zA-Z0-9]/g, '')
        .slice(0, 4)
        .toUpperCase()
        .padEnd(3, 'P')}${data.user.id.slice(0, 4).toUpperCase()}`;

      const { error: profErr } = await supabase.from('profiles').upsert(
        {
          id: data.user.id,
          email: payload.email,
          username: payload.username.trim(),
          avatar_url: payload.avatarUrl || '',
          invite_code: inviteCode,
        },
        { onConflict: 'id' }
      );
      if (profErr) throw new Error(profErr.message);

      if (payload.inviteCode) {
        await supabase.rpc('redeem_invite_code', { code: payload.inviteCode });
      }
      return fetchSupabaseSession();
    }

    const res = await apiFetch<AuthSessionResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },

  login: async (payload: { email: string; password: string }) => {
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signInWithPassword({
        email: payload.email,
        password: payload.password,
      });
      if (error) throw new Error(error.message);
      return fetchSupabaseSession();
    }

    const res = await apiFetch<AuthSessionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res.token) setAuthToken(res.token);
    return res;
  },

  logout: async () => {
    if (isSupabaseConfigured && supabase) {
      await supabase.auth.signOut();
      return;
    }
    await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
    setAuthToken(null);
  },

  updateProfile: async (payload: { username?: string; avatarUrl?: string }) => {
    if (isSupabaseConfigured && supabase) {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user) throw new Error('Not signed in.');
      const updates: Record<string, string> = {};
      if (typeof payload.username === 'string') updates.username = payload.username.trim();
      if (typeof payload.avatarUrl === 'string') updates.avatar_url = payload.avatarUrl;

      const { error } = await supabase.from('profiles').update(updates).eq('id', authData.user.id);
      if (error) throw new Error(error.message);
      return fetchSupabaseSession();
    }

    return apiFetch<{ user: UserProfile; quota: WeeklyQuota }>('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  submitSong: async (payload: {
    title: string;
    artist: string;
    genre: string;
    province: string;
    audioPreviewUrl?: string;
    coverUrl?: string;
    initialVotes?: number;
  }) => {
    if (isSupabaseConfigured && supabase) {
      const rpcParams: Record<string, unknown> = {
        p_title: payload.title,
        p_artist: payload.artist,
        p_genre: payload.genre,
        p_province: payload.province,
        p_audio_preview_url: payload.audioPreviewUrl || '',
        p_cover_url: payload.coverUrl || '',
      };
      if (typeof payload.initialVotes === 'number' && payload.initialVotes > 1) {
        rpcParams.p_initial_votes = Math.floor(payload.initialVotes);
      }
      const { data: newSongId, error } = await supabase.rpc('submit_chart_song', rpcParams);
      if (error) throw new Error(error.message);
      const [{ song }, session] = await Promise.all([
        chartApi.getSong(String(newSongId)),
        fetchSupabaseSession(),
      ]);
      return { song, quota: session.quota };
    }

    return apiFetch<{ song: ChartSong; quota: WeeklyQuota }>('/api/songs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  uploadMedia: async (file: File): Promise<{ url: string }> => {
    const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).toLowerCase() : '';
    const allowedExts = [
      '.mp3',
      '.m4a',
      '.wav',
      '.ogg',
      '.aac',
      '.flac',
      '.opus',
      '.mp4',
      '.webm',
      '.mov',
      '.m4v',
    ];
    if (!allowedExts.includes(ext)) {
      throw new Error(
        'Please select an audio file (MP3, M4A, WAV, OGG, AAC) or video clip (MP4, WebM, MOV).'
      );
    }
    if (file.size > 25 * 1024 * 1024) {
      throw new Error('Audio or video file must be 25 MB or smaller.');
    }

    if (isSupabaseConfigured && supabase) {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user) {
        throw new Error('Sign in with Gmail before uploading media.');
      }
      const objectPath = `${authData.user.id}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}${ext}`;
      const { error } = await supabase.storage.from('chart-media').upload(objectPath, file, {
        contentType: file.type || undefined,
        upsert: false,
      });
      if (error) {
        if (/bucket/i.test(error.message) || /security|policy/i.test(error.message)) {
          throw new Error(
            'Media storage is not set up in Supabase yet. Run the updated supabase/schema.sql in Supabase SQL Editor, or paste an audio/video link instead.'
          );
        }
        throw new Error(error.message);
      }
      const { data: publicUrlData } = supabase.storage.from('chart-media').getPublicUrl(objectPath);
      return { url: publicUrlData.publicUrl };
    }

    const headers: Record<string, string> = {
      'Content-Type': file.type || 'application/octet-stream',
      'x-file-name': file.name,
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: file,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || 'Unable to upload audio or video file.');
    }
    return { url: String((data as { url?: string }).url || '') };
  },

  adminDeleteSong: async (songId: string): Promise<{ charts: PublicChartResponse }> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('admin_delete_song', { target_song_id: songId });
      if (error) throw new Error(error.message);
      return { charts: mapSupabaseChartPayload((data || {}) as Record<string, unknown>) };
    }

    return apiFetch<{ charts: PublicChartResponse }>(
      `/api/admin/songs/${encodeURIComponent(songId)}`,
      { method: 'DELETE' }
    );
  },

  adminClearDemoSongs: async (): Promise<{ charts: PublicChartResponse }> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('admin_clear_demo_songs');
      if (error) throw new Error(error.message);
      return { charts: mapSupabaseChartPayload((data || {}) as Record<string, unknown>) };
    }

    return apiFetch<{ charts: PublicChartResponse }>('/api/admin/clear-demo-songs', {
      method: 'POST',
    });
  },

  voteSong: async (songId: string) => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('cast_chart_vote', { target_song_id: songId });
      if (error) throw new Error(error.message);
      const [{ song }, session] = await Promise.all([
        chartApi.getSong(songId),
        fetchSupabaseSession(),
      ]);
      return {
        charts: mapSupabaseChartPayload((data || {}) as Record<string, unknown>),
        quota: session.quota,
        votedSong: song,
      };
    }

    return apiFetch<{ charts: PublicChartResponse; quota: WeeklyQuota; votedSong: ChartSong }>(
      `/api/songs/${encodeURIComponent(songId)}/vote`,
      { method: 'POST' }
    );
  },

  getReferrals: async (): Promise<{ referrals: ReferralEntry[] }> => {
    if (isSupabaseConfigured && supabase) {
      const { data: authData } = await supabase.auth.getUser();
      if (!authData.user) return { referrals: [] };
      const { data, error } = await supabase
        .from('referrals')
        .select('id, invited_username, points_awarded, created_at')
        .eq('inviter_id', authData.user.id)
        .order('created_at', { ascending: false });
      if (error) return { referrals: [] };
      return {
        referrals: (data || []).map((r) => ({
          id: String(r.id),
          invitedUsername: String(r.invited_username || 'fan'),
          pointsAwarded: Number(r.points_awarded || 250),
          createdAt: String(r.created_at),
        })),
      };
    }

    return apiFetch<{ referrals: ReferralEntry[] }>('/api/referrals');
  },

  getSiteRatings: async (): Promise<SiteRatingsSummary> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('get_site_ratings');
      if (error) throw new Error(error.message);
      const raw = (data || {}) as Record<string, unknown>;
      return {
        averageRating: Number(raw.averageRating || 0),
        totalRatings: Number(raw.totalRatings || 0),
        userRating:
          raw.userRating && typeof raw.userRating === 'object'
            ? {
                rating: Number((raw.userRating as Record<string, unknown>).rating || 5),
                comment: String((raw.userRating as Record<string, unknown>).comment || ''),
              }
            : null,
        recentRatings: Array.isArray(raw.recentRatings)
          ? raw.recentRatings.map((item) => {
              const r = item as Record<string, unknown>;
              return {
                id: String(r.id || ''),
                username: String(r.username || 'fan'),
                rating: Number(r.rating || 5),
                comment: String(r.comment || ''),
                createdAt: String(r.created_at || ''),
              };
            })
          : [],
      };
    }

    return apiFetch<SiteRatingsSummary>('/api/ratings');
  },

  submitSiteRating: async (payload: {
    rating: number;
    comment?: string;
  }): Promise<SiteRatingsSummary> => {
    if (isSupabaseConfigured && supabase) {
      const { data, error } = await supabase.rpc('submit_site_rating', {
        p_rating: Math.floor(payload.rating),
        p_comment: payload.comment || '',
      });
      if (error) throw new Error(error.message);
      const raw = (data || {}) as Record<string, unknown>;
      return {
        averageRating: Number(raw.averageRating || 0),
        totalRatings: Number(raw.totalRatings || 0),
        userRating:
          raw.userRating && typeof raw.userRating === 'object'
            ? {
                rating: Number((raw.userRating as Record<string, unknown>).rating || 5),
                comment: String((raw.userRating as Record<string, unknown>).comment || ''),
              }
            : null,
        recentRatings: Array.isArray(raw.recentRatings)
          ? raw.recentRatings.map((item) => {
              const r = item as Record<string, unknown>;
              return {
                id: String(r.id || ''),
                username: String(r.username || 'fan'),
                rating: Number(r.rating || 5),
                comment: String(r.comment || ''),
                createdAt: String(r.created_at || ''),
              };
            })
          : [],
      };
    }

    return apiFetch<SiteRatingsSummary>('/api/ratings', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export function resizeImageFileToDataUrl(file: File, maxSize = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file.'));
      img.onload = () => {
        const scale = Math.min(maxSize / img.width, maxSize / img.height, 1);
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas context unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
