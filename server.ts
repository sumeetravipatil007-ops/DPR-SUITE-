import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { spawn } from 'child_process';
import { Readable } from 'node:stream';
import { createGzip, constants as zlibConstants } from 'node:zlib';
import { fileURLToPath } from 'url';
import DxfParser from 'dxf-parser';
import {
  initializeDataStore,
  isDatabaseStorageEnabled,
  readStoredJsonText,
  readStoredValue,
  writeStoredJsonText,
  writeStoredValue,
} from './serverDataStore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const PROJECTS_FILE = path.resolve(DATA_DIR, 'projects.json');
const USERS_FILE = path.resolve(DATA_DIR, 'users.json');
const AUTH_SECRET = process.env.AUTH_SECRET || 'dpr-cad-construction-auth-secret-2026';

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// --- REAL-TIME LIVE SYNCHRONIZATION (Server-Sent Events) ---
interface SyncClient {
  id: string;
  res: Response;
  userId?: string;
  userName?: string;
  userRole?: string;
}

const syncClients = new Set<SyncClient>();

function broadcastSyncEvent(event: string, data: any, excludeClientId?: string) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  syncClients.forEach((client) => {
    if (excludeClientId && client.id === excludeClientId) return;
    try {
      client.res.write(payload);
    } catch (err) {
      console.warn('Error writing SSE event to client:', err);
    }
  });
}

function broadcastOnlineEngineers() {
  const activeEngineers = Array.from(syncClients)
    .filter((c) => c.userName)
    .map((c) => ({ id: c.id, name: c.userName, role: c.userRole }));
  const uniqueEngineers = Array.from(
    new Map(activeEngineers.map((e) => [e.name, e])).values()
  );
  broadcastSyncEvent('ENGINEERS_ONLINE', {
    count: Math.max(syncClients.size, uniqueEngineers.length),
    engineers: uniqueEngineers,
  });
}

function broadcastProjectUpdated(
  projects: any[],
  updater: { name: string; role: string },
  excludeClientId?: string
): void {
  const timestamp = new Date().toISOString();
  syncClients.forEach((client) => {
    if (excludeClientId && client.id === excludeClientId) return;
    const accessible = client.userId
      ? projects.filter((project) => project.ownerUserId === client.userId
        || project.members?.some((member: any) => member.userId === client.userId && member.status === 'approved'))
      : [];
    if (accessible.length === 0) return;
    const projectIds = accessible.map((project) => project.id);
    try {
      client.res.write(`event: PROJECT_UPDATED\ndata: ${JSON.stringify({ projects: accessible, projectIds, updater, timestamp })}\n\n`);
    } catch (err) {
      console.warn('Error writing project update to client:', err);
    }
  });
}

function broadcastProjectUpdatedIds(
  projectIds: string[],
  updater: { name: string; role: string },
  excludeClientId?: string
): void {
  broadcastSyncEvent(
    'PROJECT_UPDATED',
    {
      projectIds,
      updater,
      timestamp: new Date().toISOString(),
    },
    excludeClientId
  );
}

// Password hashing & token utilities
function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, 10000, 64, 'sha512').toString('hex');
}

function generateToken(user: any): string {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
    })
  ).toString('base64url');
  const signature = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

function verifyToken(token: string): any | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payload, signature] = parts;
    const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
    if (signature !== expectedSig) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.exp && data.exp < Date.now()) return null;
    return data;
  } catch {
    return null;
  }
}

function getAuthenticatedUser(req: Request): any | null {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ')
    ? authHeader.slice(7)
    : (req.query.token as string | undefined);
  return token ? verifyToken(token) : null;
}

function generateJoinCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let index = 0; index < 6; index++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

// No demo accounts are seeded. Accounts are created through registration.
const DEFAULT_SEED_USERS: any[] = [];

// Helper to read users from disk
function readUsersFromDisk(): any[] {
  try {
    if (fs.existsSync(USERS_FILE)) {
      const data = fs.readFileSync(USERS_FILE, 'utf-8');
      const users = JSON.parse(data);
      if (Array.isArray(users) && users.length > 0) return users;
    }
  } catch (err) {
    console.error('Error reading users.json:', err);
  }
  // Initialize with seed users if file is missing
  try {
    writeUsersToDisk(DEFAULT_SEED_USERS);
  } catch {}
  return DEFAULT_SEED_USERS;
}

// Helper to save users to disk
function writeUsersToDisk(users: any[]): void {
  const temporaryFile = `${USERS_FILE}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, JSON.stringify(users, null, 2), 'utf-8');
    fs.renameSync(temporaryFile, USERS_FILE);
  } catch (err) {
    try {
      fs.rmSync(temporaryFile, { force: true });
    } catch {}
    throw err;
  }
}

// Sanitize user object for client response (remove passwordHash and salt)
function sanitizeUser(user: any) {
  const { passwordHash, salt, ...safeUser } = user;
  return safeUser;
}

// Helper to read projects from disk
function readProjectsFromDisk(): any[] {
  try {
    if (fs.existsSync(PROJECTS_FILE)) {
      const data = fs.readFileSync(PROJECTS_FILE, 'utf-8');
      return JSON.parse(data);
    }
  } catch (err) {
    console.error('Error reading projects.json:', err);
  }
  return [];
}

// Helper to save projects to disk
function writeProjectsToDisk(projects: any[]): void {
  const temporaryFile = `${PROJECTS_FILE}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(temporaryFile, JSON.stringify(projects), 'utf-8');
    fs.renameSync(temporaryFile, PROJECTS_FILE);
  } catch (err) {
    try {
      fs.rmSync(temporaryFile, { force: true });
    } catch (cleanupError) {
      console.error('Error cleaning temporary project data file:', cleanupError);
    }
    throw err;
  }
}

async function readUsersFromStore(): Promise<any[]> {
  if (!isDatabaseStorageEnabled()) return readUsersFromDisk();
  return (await readStoredValue<any[]>('users')) || [];
}

async function writeUsersToStore(users: any[]): Promise<void> {
  if (!isDatabaseStorageEnabled()) {
    writeUsersToDisk(users);
    return;
  }
  await writeStoredValue('users', users);
}

async function readProjectsFromStore(): Promise<any[]> {
  if (!isDatabaseStorageEnabled()) return readProjectsFromDisk();
  return (await readStoredValue<any[]>('projects')) || [];
}

async function writeProjectsToStore(projects: any[]): Promise<void> {
  if (!isDatabaseStorageEnabled()) {
    writeProjectsToDisk(projects);
    return;
  }
  await writeStoredValue('projects', projects);
}

async function startServer() {
  await initializeDataStore({
    projects: readProjectsFromDisk(),
    users: readUsersFromDisk(),
  });
  console.log(`Application data storage: ${isDatabaseStorageEnabled() ? 'PostgreSQL' : 'local JSON files'}`);

  const app = express();
  const PORT = Number(process.env.PORT) || 3001;
  const projectPayloadLimit = '250mb';

  // Middleware
  app.use((req, res, next) => {
    if (req.method === 'POST' && req.path === '/api/projects') return next();
    return express.json({ limit: projectPayloadLimit })(req, res, next);
  });
  app.use(express.urlencoded({ extended: true, limit: projectPayloadLimit }));

  // --- REST API ROUTES (/api/*) ---

  // Health check
  app.get('/api/health', (req: Request, res: Response) => {
    const memory = process.memoryUsage();
    res.json({
      status: 'healthy',
      service: 'DPR Construction CAD Suite API',
      storage: isDatabaseStorageEnabled() ? 'postgresql' : 'local-json',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      memory: {
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        heapTotalBytes: memory.heapTotal,
        externalBytes: memory.external,
      },
    });
  });

  // --- AUTHENTICATION ROUTES (/api/auth/*) ---

  // POST /api/auth/login - Login with username & password
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    const { username, password } = req.body;
    if (!username || !password) {
      return res.status(400).json({ success: false, error: 'Username and password are required.' });
    }

    const cleanUsername = String(username).trim().toLowerCase();
    let users: any[];
    try {
      users = await readUsersFromStore();
    } catch (err) {
      console.error('Error reading users from persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Could not load user accounts.' });
    }
    const user = users.find((u: any) => u.username.toLowerCase() === cleanUsername);

    if (!user) {
      return res.status(401).json({ success: false, error: 'Invalid username or password.' });
    }

    const calculatedHash = hashPassword(String(password), user.salt);
    if (calculatedHash !== user.passwordHash) {
      return res.status(401).json({ success: false, error: 'Invalid username or password.' });
    }

    const token = generateToken(user);
    res.json({
      success: true,
      message: `Welcome back, ${user.name}!`,
      user: sanitizeUser(user),
      token,
    });
  });

  // POST /api/auth/register - Create new engineer account
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    const { username, password, name, role, department, radioChannel, phone, email } = req.body;

    if (!username || !password || !name) {
      return res.status(400).json({ success: false, error: 'Username, password, and full name are required.' });
    }

    const cleanUsername = String(username).trim().toLowerCase();
    if (cleanUsername.length < 3) {
      return res.status(400).json({ success: false, error: 'Username must be at least 3 characters.' });
    }
    if (String(password).length < 5) {
      return res.status(400).json({ success: false, error: 'Password must be at least 5 characters.' });
    }

    let users: any[];
    try {
      users = await readUsersFromStore();
    } catch (err) {
      console.error('Error reading users from persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Could not load user accounts.' });
    }
    if (users.some((u: any) => u.username.toLowerCase() === cleanUsername)) {
      return res.status(409).json({ success: false, error: 'This username is already taken. Please pick another.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(String(password), salt);
    const colors = ['cyan', 'amber', 'emerald', 'violet', 'rose', 'blue', 'teal'];
    const randomColor = colors[Math.floor(Math.random() * colors.length)];

    const newUser = {
      id: `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      username: cleanUsername,
      name: String(name).trim(),
      role: role || 'Site Engineer',
      department: department || 'Site Execution',
      radioChannel: radioChannel || 'Radio Ch-2 (Site Ops)',
      phone: phone || '',
      email: email || '',
      avatarColor: randomColor,
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    };

    users.push(newUser);
    try {
      await writeUsersToStore(users);
    } catch (err) {
      console.error('Error saving new user:', err);
      return res.status(500).json({ success: false, error: 'Failed to create user account on server.' });
    }

    const token = generateToken(newUser);
    res.status(201).json({
      success: true,
      message: `Account created successfully for ${newUser.name}!`,
      user: sanitizeUser(newUser),
      token,
    });
  });

  // GET /api/auth/me - Verify current session token
  app.get('/api/auth/me', async (req: Request, res: Response) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : (req.query.token as string);

    if (!token) {
      return res.status(401).json({ success: false, error: 'No authorization token provided.' });
    }

    const decoded = verifyToken(token);
    if (!decoded) {
      return res.status(401).json({ success: false, error: 'Invalid or expired session token.' });
    }

    let users: any[];
    try {
      users = await readUsersFromStore();
    } catch (err) {
      console.error('Error reading users from persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Could not load user accounts.' });
    }
    const user = users.find((u: any) => u.id === decoded.id);
    if (!user) {
      return res.status(404).json({ success: false, error: 'User profile not found.' });
    }

    res.json({
      success: true,
      user: sanitizeUser(user),
    });
  });

  // GET /api/auth/users - List team engineers (sanitized)
  app.get('/api/auth/users', async (req: Request, res: Response) => {
    let users: any[];
    try {
      users = await readUsersFromStore();
    } catch (err) {
      console.error('Error reading users from persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Could not load team engineers.' });
    }
    res.json({
      success: true,
      count: users.length,
      users: users.map(sanitizeUser),
    });
  });

  // --- REAL-TIME LIVE SYNCHRONIZATION API (/api/sync/*) ---

  // GET /api/sync/events - Server-Sent Events stream for instant multi-user synchronization
  app.get('/api/sync/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    if (typeof (res as any).flushHeaders === 'function') {
      (res as any).flushHeaders();
    }

    const clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const authUser = getAuthenticatedUser(req);
    const userName = authUser?.name || undefined;
    const userRole = authUser?.role || undefined;

    const client: SyncClient = {
      id: clientId,
      res,
      userId: authUser?.id,
      userName,
      userRole,
    };

    syncClients.add(client);
    console.log(`[LiveSync] Engineer connected: ${userName || 'Anonymous'} (${clientId}). Active clients: ${syncClients.size}`);

    // Send connected confirmation with client ID
    res.write(`event: CONNECTED\ndata: ${JSON.stringify({ clientId, timestamp: new Date().toISOString() })}\n\n`);

    // Broadcast updated online roster
    broadcastOnlineEngineers();

    // Heartbeat every 25 seconds to keep connection alive
    const heartbeatTimer = setInterval(() => {
      try {
        res.write(`: heartbeat\n\n`);
      } catch {
        clearInterval(heartbeatTimer);
      }
    }, 25_000);

    req.on('close', () => {
      clearInterval(heartbeatTimer);
      syncClients.delete(client);
      console.log(`[LiveSync] Client disconnected: ${clientId}. Remaining clients: ${syncClients.size}`);
      broadcastOnlineEngineers();
    });
  });

  // POST /api/projects/join - request access to a project with a 6-character code
  app.post('/api/projects/join', async (req: Request, res: Response) => {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ success: false, error: 'Please sign in first.' });
    }

    const code = String(req.body?.code || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ success: false, error: 'Project code is required.' });
    }

    try {
      const projects = await readProjectsFromStore();
      const project = projects.find((item: any) => String(item.joinCode || '').toUpperCase() === code);
      if (!project) {
        return res.status(404).json({ success: false, error: 'No project was found for this code.' });
      }

      const members = Array.isArray(project.members) ? project.members : [];
      const existing = members.find((member: any) => member.userId === authUser.id);
      if (existing?.status === 'approved') {
        return res.json({ success: true, status: 'approved', project });
      }
      if (existing?.status === 'pending') {
        return res.json({ success: true, status: 'pending', project });
      }

      let users: any[] = [];
      try {
        users = await readUsersFromStore();
      } catch {}
      const profile = users.find((user: any) => user.id === authUser.id);

      project.members = [...members, {
        userId: authUser.id,
        name: profile?.name || authUser.name,
        username: profile?.username || authUser.username,
        role: 'Pending Approval',
        status: 'pending',
        joinedAt: new Date().toISOString(),
      }];

      await writeProjectsToStore(projects);
      broadcastProjectUpdated([project], { name: profile?.name || authUser.name, role: profile?.role || 'Engineer' });
      return res.json({ success: true, status: 'pending', project });
    } catch (err) {
      console.error('Error joining project:', err);
      return res.status(500).json({ success: false, error: 'Could not submit the project join request.' });
    }
  });

  // POST /api/projects/:id/members/:userId/approval - owner approves or rejects a subordinate
  app.post('/api/projects/:id/members/:userId/approval', async (req: Request, res: Response) => {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ success: false, error: 'Please sign in first.' });
    }

    const { status, role } = req.body;
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Status must be approved or rejected.' });
    }

    try {
      const projects = await readProjectsFromStore();
      const project = projects.find((item: any) => item.id === req.params.id);
      if (!project) {
        return res.status(404).json({ success: false, error: 'Project not found.' });
      }
      if (project.ownerUserId !== authUser.id) {
        return res.status(403).json({ success: false, error: 'Only the project owner can approve team members.' });
      }

      const members = Array.isArray(project.members) ? project.members : [];
      const member = members.find((item: any) => item.userId === req.params.userId);
      if (!member) {
        return res.status(404).json({ success: false, error: 'Team member request not found.' });
      }

      if (status === 'rejected') {
        project.members = members.filter((item: any) => item.userId !== req.params.userId);
      } else {
        member.status = 'approved';
        member.role = String(role || 'Site Engineer').trim();
      }

      await writeProjectsToStore(projects);
      broadcastProjectUpdated([project], { name: authUser.name, role: authUser.role });
      return res.json({ success: true, project });
    } catch (err) {
      console.error('Error updating project member:', err);
      return res.status(500).json({ success: false, error: 'Could not update the team member.' });
    }
  });

  // GET /api/projects - list only projects accessible to the signed-in user
  app.get('/api/projects', async (req: Request, res: Response) => {
    try {
      if (isDatabaseStorageEnabled()) {
        const storedProjects = await readStoredJsonText('projects');
        if (storedProjects) {
          const authUser = getAuthenticatedUser(req);
          let allProjects: any[] = [];
          try {
            allProjects = JSON.parse(storedProjects.json);
          } catch {
            allProjects = [];
          }
          const accessible = authUser
            ? allProjects.filter((project: any) => {
                if (project.ownerUserId === authUser.id) return true;
                if (Array.isArray(project.members)) {
                  return project.members.some((member: any) => member.userId === authUser.id && member.status === 'approved');
                }
                return false;
              })
            : [];
          const acceptsGzip = /\bgzip\b/i.test(req.get('accept-encoding') || '');
          res.type('application/json');
          if (acceptsGzip) {
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Vary', 'Accept-Encoding');
            const json = JSON.stringify(accessible);
          const prefix = `{"success":true,"count":${accessible.length},"data":`;
            const chunks = (function* () {
              yield prefix;
              for (let offset = 0; offset < json.length; offset += 64 * 1024) {
                yield json.slice(offset, offset + 64 * 1024);
              }
              yield '}';
            })();
            const source = Readable.from(chunks);
            const gzip = createGzip({ level: zlibConstants.Z_BEST_SPEED });
            source.on('error', (err) => {
              console.error('Error streaming project data:', err);
              res.destroy(err);
            });
            gzip.on('error', (err) => {
              console.error('Error compressing project data:', err);
              res.destroy(err);
            });
            source.pipe(gzip).pipe(res);
          } else {
            res.write(`{"success":true,"count":${accessible.length},"data":`);
            res.write(json);
            res.end('}');
          }
          return;
        }
      }
      const projects = await readProjectsFromStore();
      const authUser = getAuthenticatedUser(req);
      const accessible = authUser
        ? projects.filter((project: any) => {
            if (project.ownerUserId === authUser.id) return true;
            if (Array.isArray(project.members)) {
              return project.members.some((member: any) =>
                member.userId === authUser.id && member.status === 'approved'
              );
            }
            return false;
          })
        : [];
      res.json({ success: true, count: accessible.length, data: accessible });
    } catch (err) {
      console.error('Error reading projects from persistent storage:', err);
      res.status(500).json({ success: false, error: 'Failed to load projects.' });
    }
  });

  // POST /api/projects - merge/upsert user's projects into store (with live broadcast)
  app.post('/api/projects', express.raw({ type: 'application/json', limit: projectPayloadLimit }), async (req: Request, res: Response) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    let incomingProjects: any[] = [];
    let updater: { name: string; role: string } = { name: 'A team engineer', role: 'Engineer' };
    let clientId = req.get('x-client-id') || undefined;
    let projectIds: string[] = [];

    try {
      if (rawBody.trimStart().startsWith('[')) {
        const updaterHeader = req.get('x-project-updater');
        if (updaterHeader) updater = JSON.parse(decodeURIComponent(updaterHeader));
        const parsed = JSON.parse(rawBody);
        if (!Array.isArray(parsed)) {
          return res.status(400).json({ success: false, error: 'projects array required' });
        }
        incomingProjects = parsed;
        projectIds = incomingProjects.map((project) => project.id);
      } else {
        const { projects: legacyProjects, updater: legacyUpdater, clientId: legacyClientId } = JSON.parse(rawBody);
        if (!Array.isArray(legacyProjects)) {
          return res.status(400).json({ success: false, error: 'projects array required' });
        }
        incomingProjects = legacyProjects;
        projectIds = incomingProjects.map((project) => project.id);
        updater = legacyUpdater || updater;
        clientId = legacyClientId || clientId;
      }
    } catch (err) {
      console.error('Invalid project sync request:', err);
      return res.status(400).json({ success: false, error: 'Invalid project sync payload.' });
    }

    try {
      const existingProjects = await readProjectsFromStore();
      const mergedById = new Map<string, any>();
      for (const existing of existingProjects) {
        if (existing?.id) mergedById.set(existing.id, existing);
      }

      for (const incoming of incomingProjects) {
        if (!incoming?.id) continue;
        const previous = mergedById.get(incoming.id);
        if (previous) {
          // Preserve any server-side pending join requests not yet seen by this client
          const incomingMembers = Array.isArray(incoming.members) ? incoming.members : [];
          const incomingMemberIds = new Set(incomingMembers.map((m: any) => m.userId));
          const serverPending = Array.isArray(previous.members)
            ? previous.members.filter((m: any) => m.status === 'pending' && !incomingMemberIds.has(m.userId))
            : [];
          mergedById.set(incoming.id, {
            ...incoming,
            ownerUserId: incoming.ownerUserId || previous.ownerUserId,
            joinCode: incoming.joinCode || previous.joinCode,
            members: [...incomingMembers, ...serverPending],
          });
        } else {
          mergedById.set(incoming.id, incoming);
        }
      }

      const mergedProjects = Array.from(mergedById.values());
      await writeProjectsToStore(mergedProjects);
      broadcastProjectUpdated(
        mergedProjects.filter((project) => projectIds.includes(project.id)),
        updater,
        clientId
      );
      return res.json({ success: true, count: mergedProjects.length, message: 'Projects saved and synchronized' });
    } catch (err) {
      console.error('Error saving projects to persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Failed to save projects.' });
    }
  });

  // DELETE /api/projects/:id - owner deletes a specific project
  app.delete('/api/projects/:id', async (req: Request, res: Response) => {
    const authUser = getAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({ success: false, error: 'Please sign in first.' });
    }
    try {
      const projects = await readProjectsFromStore();
      const target = projects.find((p: any) => p.id === req.params.id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Project not found.' });
      }
      if (target.ownerUserId && target.ownerUserId !== authUser.id) {
        return res.status(403).json({ success: false, error: 'Only the project owner can delete this project.' });
      }
      const remaining = projects.filter((p: any) => p.id !== req.params.id);
      await writeProjectsToStore(remaining);
      broadcastProjectUpdatedIds([req.params.id], { name: authUser.name, role: authUser.role });
      return res.json({ success: true, count: remaining.length });
    } catch (err) {
      console.error('Error deleting project:', err);
      return res.status(500).json({ success: false, error: 'Failed to delete project.' });
    }
  });

  // GET /api/projects/:id - get single project
  app.get('/api/projects/:id', async (req: Request, res: Response) => {
    let projects: any[];
    try {
      projects = await readProjectsFromStore();
    } catch (err) {
      console.error('Error reading projects from persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Failed to load projects.' });
    }
    const proj = projects.find((p: any) => p.id === req.params.id);
    if (!proj) {
      return res.status(404).json({ success: false, error: 'Project not found' });
    }
    res.json({ success: true, data: proj });
  });

  // POST /api/projects/:id/dpr - append DPR record (with live broadcast)
  app.post('/api/projects/:id/dpr', async (req: Request, res: Response) => {
    let projects: any[];
    try {
      projects = await readProjectsFromStore();
    } catch (err) {
      console.error('Error reading projects from persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Failed to load projects.' });
    }
    const projectIndex = projects.findIndex((p: any) => p.id === req.params.id);
    if (projectIndex === -1) {
      return res.status(404).json({ success: false, error: 'Project not found' });
    }

    const newRecord = req.body;
    if (!newRecord || !newRecord.activity || !newRecord.quantity) {
      return res.status(400).json({ success: false, error: 'Invalid DPR record payload' });
    }

    projects[projectIndex].dprRecords = [newRecord, ...(projects[projectIndex].dprRecords || [])];
    projects[projectIndex].updatedAt = new Date().toISOString();
    try {
      await writeProjectsToStore(projects);
      broadcastProjectUpdated(projects, {
        name: newRecord.engineerName || 'Site Engineer',
        role: 'DPR Execution',
      });
    } catch (err) {
      console.error('Error saving DPR record to persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Failed to save DPR record.' });
    }

    res.json({ success: true, data: newRecord });
  });

  // POST /api/projects/:id/takeoff - atomic lightweight CAD takeoff sync (no full DXF re-upload)
  app.post('/api/projects/:id/takeoff', async (req: Request, res: Response) => {
    try {
      const projects = await readProjectsFromStore();
      const projectIndex = projects.findIndex((p: any) => p.id === req.params.id);
      if (projectIndex === -1) {
        return res.status(404).json({ success: false, error: 'Project not found.' });
      }

      const {
        workArea = 'finishing',
        floorId,
        elements = [],
        dprRecords = [],
        updater,
        clientId,
      } = req.body || {};

      if (!floorId || (!Array.isArray(elements) && !Array.isArray(dprRecords))) {
        return res.status(400).json({ success: false, error: 'Invalid takeoff payload.' });
      }

      const project = projects[projectIndex];
      const upsertElements = (floorList: any[]) =>
        (Array.isArray(floorList) ? floorList : []).map((flr: any) => {
          if (flr.id !== floorId) return flr;
          const nextElements = [...(Array.isArray(flr.elements) ? flr.elements : [])];
          for (const el of elements) {
            if (!el?.id) continue;
            const idx = nextElements.findIndex((item: any) => item.id === el.id);
            if (idx >= 0) nextElements[idx] = el;
            else nextElements.push(el);
          }
          return { ...flr, elements: nextElements };
        });

      if (project.floorsByWorkArea && project.floorsByWorkArea[workArea]) {
        project.floorsByWorkArea[workArea] = upsertElements(project.floorsByWorkArea[workArea]);
      }
      if (workArea === 'finishing' && Array.isArray(project.floors)) {
        project.floors = project.floorsByWorkArea?.finishing || upsertElements(project.floors);
      }

      const existingRecords = Array.isArray(project.dprRecords) ? project.dprRecords : [];
      const incomingIds = new Set((dprRecords || []).map((r: any) => r?.id).filter(Boolean));
      project.dprRecords = [
        ...(dprRecords || []),
        ...existingRecords.filter((r: any) => !incomingIds.has(r?.id)),
      ];
      project.updatedAt = new Date().toISOString();

      await writeProjectsToStore(projects);
      broadcastProjectUpdated(
        [project],
        updater || { name: dprRecords?.[0]?.engineerName || 'Site Engineer', role: 'DPR Execution' },
        clientId
      );

      return res.json({ success: true, count: project.dprRecords.length });
    } catch (err) {
      console.error('Error saving CAD takeoff to persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Failed to save CAD takeoff.' });
    }
  });

  // POST /api/cad/parse-dxf - server-side high precision DXF parser & geometric analysis
  app.post('/api/cad/parse-dxf', (req: Request, res: Response) => {
    const { dxfString, fileName, units = 'm' } = req.body;
    if (!dxfString || typeof dxfString !== 'string') {
      return res.status(400).json({ success: false, error: 'dxfString is required' });
    }

    try {
      const parser = new DxfParser();
      const parsed = parser.parseSync(dxfString);

      const entities = parsed?.entities || [];
      const layers = parsed?.tables?.layer?.layers || {};

      // Entity type breakdown summary
      const entityCounts: Record<string, number> = {};
      entities.forEach((ent: any) => {
        entityCounts[ent.type] = (entityCounts[ent.type] || 0) + 1;
      });

      res.json({
        success: true,
        fileName: fileName || 'drawing.dxf',
        units,
        totalEntities: entities.length,
        layerCount: Object.keys(layers).length,
        entityTypeBreakdown: entityCounts,
        rawHeader: parsed?.header || {},
      });
    } catch (err: any) {
      console.error('Server DXF parser error:', err);
      res.status(422).json({
        success: false,
        error: 'Failed to parse DXF geometry on server',
        details: err.message,
      });
    }
  });

  function findOdaConverter(): string | null {
    if (process.env.ODA_FILE_CONVERTER_PATH && fs.existsSync(process.env.ODA_FILE_CONVERTER_PATH)) {
      return process.env.ODA_FILE_CONVERTER_PATH;
    }
    const searchRoots = [
      'C:\\Program Files\\ODA',
      'C:\\Program Files (x86)\\ODA',
      'C:\\ODA',
      '/usr/bin',
      '/usr/local/bin',
      '/opt/ODAFileConverter',
    ];
    for (const root of searchRoots) {
      if (!fs.existsSync(root)) continue;
      try {
        const entries = fs.readdirSync(root, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            const exePath = path.join(root, entry.name, 'ODAFileConverter.exe');
            if (fs.existsSync(exePath)) return exePath;
          } else if (entry.name.toLowerCase().startsWith('odafileconverter')) {
            const directPath = path.join(root, entry.name);
            if (fs.existsSync(directPath)) return directPath;
          }
        }
      } catch {
        // ignore read permission errors
      }
    }
    return null;
  }

  app.post('/api/cad/convert-dwg', express.raw({ type: 'application/octet-stream', limit: '100mb' }), async (req: Request, res: Response) => {
    const converterPath = findOdaConverter();
    if (!converterPath) {
      return res.status(503).json({
        success: false,
        error: 'ODA File Converter was not found. Please install ODA File Converter from https://www.opendesign.com/guestfiles/oda_file_converter or set ODA_FILE_CONVERTER_PATH.',
      });
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      return res.status(400).json({ success: false, error: 'DWG file bytes are required.' });
    }

    let fileName = '';
    try {
      fileName = decodeURIComponent(String(req.header('X-File-Name') || 'drawing.dwg'));
    } catch {
      return res.status(400).json({ success: false, error: 'Invalid DWG filename.' });
    }
    fileName = path.basename(fileName);
    if (!fileName.toLowerCase().endsWith('.dwg') || /[\0<>:"|?*]/.test(fileName)) {
      return res.status(400).json({ success: false, error: 'A valid .dwg filename is required.' });
    }

    const temporaryRoot = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'dpr-dwg-convert-'));
    const inputDirectory = path.join(temporaryRoot, 'input');
    const outputDirectory = path.join(temporaryRoot, 'output');
    const inputPath = path.join(inputDirectory, fileName);
    const outputName = `${path.parse(fileName).name}.dxf`;
    const outputPath = path.join(outputDirectory, outputName);

    try {
      await fs.promises.mkdir(inputDirectory, { recursive: true });
      await fs.promises.mkdir(outputDirectory, { recursive: true });
      await fs.promises.writeFile(inputPath, req.body);

      await new Promise<void>((resolve, reject) => {
        const converter = spawn(converterPath, [inputDirectory, outputDirectory, 'ACAD2018', 'DXF', '0', '1', '*.dwg'], { windowsHide: true });
        let errorOutput = '';
        const timeout = setTimeout(() => {
          converter.kill();
          reject(new Error('ODA File Converter timed out after 120 seconds.'));
        }, 120_000);
        converter.stderr.on('data', (chunk: Buffer) => { errorOutput += chunk.toString(); });
        converter.on('error', (error) => {
          clearTimeout(timeout);
          reject(error);
        });
        converter.on('close', (code) => {
          clearTimeout(timeout);
          if (code === 0) resolve();
          else reject(new Error(errorOutput || `ODA File Converter exited with code ${code}.`));
        });
      });

      const convertedDxf = await fs.promises.readFile(outputPath, 'utf8');
      res.json({ success: true, fileName: outputName, dxfString: convertedDxf });
    } catch (error: any) {
      console.error('DWG conversion failed:', error);
      res.status(422).json({
        success: false,
        error: error.code === 'ENOENT'
          ? 'ODA File Converter executable was not found. Check ODA_FILE_CONVERTER_PATH.'
          : error.message || 'DWG conversion failed.',
      });
    } finally {
      await fs.promises.rm(temporaryRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  });

  // GET /api/reports/analytics/:projectId - server-side analytical rollups
  app.get('/api/reports/analytics/:projectId', async (req: Request, res: Response) => {
    let projects: any[];
    try {
      projects = await readProjectsFromStore();
    } catch (err) {
      console.error('Error reading projects from persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Failed to load projects.' });
    }
    const proj = projects.find((p: any) => p.id === req.params.projectId);
    if (!proj) {
      return res.status(404).json({ success: false, error: 'Project not found' });
    }

    const records = proj.dprRecords || [];
    const activityTotals: Record<string, number> = {};
    const floorTotals: Record<string, number> = {};

    records.forEach((r: any) => {
      activityTotals[r.activity] = (activityTotals[r.activity] || 0) + r.quantity;
      floorTotals[r.floorName] = (floorTotals[r.floorName] || 0) + 1;
    });

    res.json({
      success: true,
      projectId: proj.id,
      projectName: proj.name,
      totalDprRecords: records.length,
      activityTotals,
      floorDistribution: floorTotals,
      floorsCount: (proj.floors || []).length,
    });
  });

  // --- VITE MIDDLEWARE / STATIC FILE SERVING ---
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        host: '0.0.0.0',
        port: PORT,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[DPR Full-Stack] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
