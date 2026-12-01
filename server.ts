import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { chartStore, verifySessionToken } from './server/store.ts';

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';
const MEDIA_DIR = path.resolve(process.cwd(), '.data', 'media');
const ALLOWED_MEDIA_MIME: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.opus': 'audio/opus',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
};

app.use(express.json({ limit: '1mb' }));

function extractToken(req: Request): string | undefined {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    return auth.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const match = cookieHeader
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('png_chart_session='));
    if (match) {
      return decodeURIComponent(match.split('=')[1] || '');
    }
  }
  return undefined;
}

function getAuthenticatedUserId(req: Request): string | null {
  return verifySessionToken(extractToken(req));
}

function setSessionCookie(res: Response, token: string) {
  res.cookie('png_chart_session', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 30,
    path: '/',
  });
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Public chart endpoint: returns ONLY Top 20 (#1-#20) and Hit Predictions (#21-#25)
// Ranks #26-#100 remain hidden in the backend pool.
app.get('/api/charts', (_req, res) => {
  res.json(chartStore.getPublicCharts());
});

// Search active tracks (lets fans vote for submitted tracks in the hidden Top 100 without exposing hidden ranks)
app.get('/api/songs/search', (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  res.json({ songs: chartStore.searchSongs(q) });
});

// Single song lookup (used for shareable direct vote links)
app.get('/api/songs/:id', (req, res) => {
  const song = chartStore.getSongById(req.params.id);
  if (!song) {
    res.status(404).json({ error: 'Song not found on the chart.' });
    return;
  }
  res.json({ song });
});

// Register Gmail account
app.post('/api/auth/register', (req, res) => {
  try {
    const { email, password, username, avatarUrl, inviteCode } = req.body || {};
    const result = chartStore.registerUser({
      email: String(email || ''),
      password: String(password || ''),
      username: String(username || ''),
      avatarUrl: typeof avatarUrl === 'string' ? avatarUrl : '',
      inviteCode: typeof inviteCode === 'string' ? inviteCode : undefined,
    });
    setSessionCookie(res, result.token);
    res.status(201).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to create account.';
    res.status(400).json({ error: message });
  }
});

// Sign in with Gmail account
app.post('/api/auth/login', (req, res) => {
  try {
    const { email, password } = req.body || {};
    const result = chartStore.loginUser({
      email: String(email || ''),
      password: String(password || ''),
    });
    setSessionCookie(res, result.token);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to sign in.';
    res.status(401).json({ error: message });
  }
});

// Logout
app.post('/api/auth/logout', (_req, res) => {
  res.clearCookie('png_chart_session', { path: '/' });
  res.json({ ok: true });
});

// Current authenticated session
app.get('/api/auth/me', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in.' });
    return;
  }
  const session = chartStore.getUserById(userId);
  if (!session) {
    res.status(401).json({ error: 'Session expired.' });
    return;
  }
  res.json(session);
});

// Update profile (username & profile picture)
app.put('/api/profile', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Sign in with Gmail to update your profile.' });
    return;
  }
  try {
    const { username, avatarUrl } = req.body || {};
    const updated = chartStore.updateProfile(userId, { username, avatarUrl });
    res.json(updated);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to update profile.';
    res.status(400).json({ error: message });
  }
});

// Submit a song (enters hidden Top 100 pool; Admin can submit unlimited songs)
app.post('/api/songs', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Please sign in with Gmail before submitting a song.' });
    return;
  }
  try {
    const { title, artist, genre, province, audioPreviewUrl, coverUrl, initialVotes } = req.body || {};
    const result = chartStore.submitSong(userId, {
      title: String(title || ''),
      artist: String(artist || ''),
      genre: String(genre || ''),
      province: String(province || ''),
      audioPreviewUrl: typeof audioPreviewUrl === 'string' ? audioPreviewUrl : '',
      coverUrl: typeof coverUrl === 'string' ? coverUrl : '',
      initialVotes: typeof initialVotes === 'number' ? initialVotes : undefined,
    });
    res.status(201).json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to submit song.';
    res.status(400).json({ error: message });
  }
});

// Admin: Remove a song from active charts
app.delete('/api/admin/songs/:id', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Sign in as Admin first.' });
    return;
  }
  try {
    const charts = chartStore.deleteSong(userId, req.params.id);
    res.json({ charts });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to remove song.';
    res.status(message.includes('Admin') ? 403 : 400).json({ error: message });
  }
});

// Admin: Clear initial sample demo songs so only real songs display
app.post('/api/admin/clear-demo-songs', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Sign in as Admin first.' });
    return;
  }
  try {
    const result = chartStore.clearDemoSongs(userId);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to clear sample songs.';
    res.status(message.includes('Admin') ? 403 : 400).json({ error: message });
  }
});

// Cast a fan vote for a song
app.post('/api/songs/:id/vote', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Please sign in with Gmail to vote.' });
    return;
  }
  try {
    const result = chartStore.castVote(userId, req.params.id);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to cast vote.';
    res.status(400).json({ error: message });
  }
});

// Get referral history
app.get('/api/referrals', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Sign in with Gmail to view referrals.' });
    return;
  }
  res.json({ referrals: chartStore.getReferrals(userId) });
});

// Upload an audio or video clip for direct website playback
app.post(
  '/api/media/upload',
  express.raw({ type: '*/*', limit: '26mb' }),
  (req, res) => {
    const userId = getAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ error: 'Please sign in with Gmail before uploading media.' });
      return;
    }

    const rawName = String(req.headers['x-file-name'] || '').trim();
    const ext = path.extname(rawName).toLowerCase();
    if (!ALLOWED_MEDIA_MIME[ext]) {
      res.status(400).json({
        error: 'Unsupported file type. Upload MP3, M4A, WAV, OGG, AAC, FLAC, MP4, WebM, or MOV.',
      });
      return;
    }

    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ error: 'Uploaded file is empty.' });
      return;
    }
    if (body.length > 25 * 1024 * 1024) {
      res.status(400).json({ error: 'File must be 25 MB or smaller.' });
      return;
    }

    fs.mkdirSync(MEDIA_DIR, { recursive: true });
    const storedName = `${crypto.randomUUID()}${ext}`;
    fs.writeFileSync(path.join(MEDIA_DIR, storedName), body);

    res.status(201).json({ url: `/api/media/${storedName}` });
  }
);

// Stream uploaded audio/video with HTTP Range support for mobile seeking
app.get('/api/media/:filename', (req, res) => {
  const filename = String(req.params.filename || '');
  if (!/^[a-f0-9-]+\.(mp3|m4a|wav|ogg|aac|flac|opus|mp4|webm|mov|m4v)$/i.test(filename)) {
    res.status(404).end();
    return;
  }

  const filePath = path.join(MEDIA_DIR, filename);
  if (!fs.existsSync(filePath)) {
    res.status(404).end();
    return;
  }

  const ext = path.extname(filename).toLowerCase();
  const contentType = ALLOWED_MEDIA_MIME[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = Number.parseInt(parts[0] || '0', 10);
    const end = parts[1] ? Number.parseInt(parts[1], 10) : fileSize - 1;
    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      end >= fileSize ||
      start > end
    ) {
      res.status(416).set('Content-Range', `bytes */${fileSize}`).end();
      return;
    }
    res.status(206).set({
      'Content-Range': `bytes ${start}-${end}/${fileSize}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': String(end - start + 1),
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=31536000',
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.set({
    'Content-Length': String(fileSize),
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=31536000',
  });
  fs.createReadStream(filePath).pipe(res);
});

// Get website rating summary
app.get('/api/ratings', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  res.json(chartStore.getSiteRatings(userId));
});

// Submit or update website rating
app.post('/api/ratings', (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ error: 'Sign in with Gmail to rate the website.' });
    return;
  }
  try {
    const { rating, comment } = req.body || {};
    const summary = chartStore.submitSiteRating(userId, {
      rating: Number(rating),
      comment: typeof comment === 'string' ? comment : '',
    });
    res.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to submit rating.';
    res.status(400).json({ error: message });
  }
});

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`PNG TOP 20 MUSIC CHART server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
