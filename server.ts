import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { spawn } from 'child_process';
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
  broadcastProjectUpdatedIds(projects.map((project) => project.id), updater, excludeClientId);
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

// Initial seed engineers matching contractor organization
const DEFAULT_SEED_USERS = [
  {
    id: 'usr_pm',
    username: 'sumeet.patil',
    name: 'SUMEET PATIL',
    role: 'Project Manager',
    department: 'Site Operations & Project Management',
    radioChannel: 'Radio Ch-2 (Site Ops)',
    phone: '+91 98230 12345',
    email: 'sumeet@patilconstruction.com',
    avatarColor: 'cyan',
    salt: 'salt_sumeet_2026',
    passwordHash: hashPassword('patil123', 'salt_sumeet_2026'),
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_pc',
    username: 'rajesh.verma',
    name: 'Er. Rajesh Verma',
    role: 'Project Coordinator',
    department: 'Contractor PMO & Client Coordination',
    radioChannel: 'Radio Ch-1 (HQ Ops)',
    phone: '+91 98221 54321',
    email: 'rajesh.verma@patilconstruction.com',
    avatarColor: 'amber',
    salt: 'salt_rajesh_2026',
    passwordHash: hashPassword('verma123', 'salt_rajesh_2026'),
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_se_fin',
    username: 'amit.saxena',
    name: 'Er. Amit K. Saxena',
    role: 'Senior Engineer (Finishes & Quality)',
    department: 'Architectural & Finishes',
    radioChannel: 'Radio Ch-4 (Finishes)',
    phone: '+91 98213 67890',
    email: 'amit.saxena@patilconstruction.com',
    avatarColor: 'emerald',
    salt: 'salt_amit_2026',
    passwordHash: hashPassword('saxena123', 'salt_amit_2026'),
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_se_rcc',
    username: 'vikram.joshi',
    name: 'Er. Vikram Joshi',
    role: 'Senior Engineer (RCC & Structures)',
    department: 'RCC & Structural Works',
    radioChannel: 'Radio Ch-3 (RCC QA)',
    phone: '+91 98234 78901',
    email: 'vikram.joshi@patilconstruction.com',
    avatarColor: 'violet',
    salt: 'salt_vikram_2026',
    passwordHash: hashPassword('joshi123', 'salt_vikram_2026'),
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_site_eng',
    username: 'suresh.reddy',
    name: 'Er. Suresh Reddy',
    role: 'Site Engineer',
    department: 'Site Execution & Snagging',
    radioChannel: 'Radio Ch-5 (Field)',
    phone: '+91 98245 89012',
    email: 'suresh.reddy@patilconstruction.com',
    avatarColor: 'rose',
    salt: 'salt_suresh_2026',
    passwordHash: hashPassword('reddy123', 'salt_suresh_2026'),
    createdAt: new Date().toISOString(),
  },
  {
    id: 'usr_jr_eng',
    username: 'ramesh.patel',
    name: 'Er. Ramesh Patel',
    role: 'Junior Site Engineer',
    department: 'Field Verification & Daily Logs',
    radioChannel: 'Radio Ch-6 (Field)',
    phone: '+91 98256 90123',
    email: 'ramesh.patel@patilconstruction.com',
    avatarColor: 'blue',
    salt: 'salt_ramesh_2026',
    passwordHash: hashPassword('patel123', 'salt_ramesh_2026'),
    createdAt: new Date().toISOString(),
  },
];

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
    const userName = (req.query.userName as string) || undefined;
    const userRole = (req.query.userRole as string) || undefined;

    const client: SyncClient = {
      id: clientId,
      res,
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

  // GET /api/projects - list all projects
  app.get('/api/projects', async (req: Request, res: Response) => {
    try {
      if (isDatabaseStorageEnabled()) {
        const storedProjects = await readStoredJsonText('projects');
        if (storedProjects) {
          res.type('application/json');
          res.write(`{"success":true,"count":${storedProjects.count ?? 0},"data":`);
          res.write(storedProjects.json);
          res.end('}');
          return;
        }
      }
      const projects = await readProjectsFromStore();
      res.json({ success: true, count: projects.length, data: projects });
    } catch (err) {
      console.error('Error reading projects from persistent storage:', err);
      res.status(500).json({ success: false, error: 'Failed to load projects.' });
    }
  });

  // POST /api/projects - save or sync all projects (with live broadcast)
  app.post('/api/projects', express.raw({ type: 'application/json', limit: projectPayloadLimit }), async (req: Request, res: Response) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    let projects: any[] | null = null;
    let updater: { name: string; role: string } = { name: 'A team engineer', role: 'Engineer' };
    let clientId = req.get('x-client-id') || undefined;
    let projectIds: string[] = [];

    try {
      if (rawBody.trimStart().startsWith('[')) {
        const idsHeader = req.get('x-project-ids');
        const updaterHeader = req.get('x-project-updater');
        projectIds = idsHeader ? JSON.parse(idsHeader) : [];
        if (!Array.isArray(projectIds) || projectIds.some((id) => typeof id !== 'string')) {
          return res.status(400).json({ success: false, error: 'Valid project IDs are required.' });
        }
        if (updaterHeader) updater = JSON.parse(decodeURIComponent(updaterHeader));

        if (!isDatabaseStorageEnabled()) {
          projects = JSON.parse(rawBody);
          if (!Array.isArray(projects)) {
            return res.status(400).json({ success: false, error: 'projects array required' });
          }
          projectIds = projects.map((project) => project.id);
        }
      } else {
        const { projects: legacyProjects, updater: legacyUpdater, clientId: legacyClientId } = JSON.parse(rawBody);
        if (!Array.isArray(legacyProjects)) {
          return res.status(400).json({ success: false, error: 'projects array required' });
        }
        projects = legacyProjects;
        projectIds = projects.map((project) => project.id);
        updater = legacyUpdater || updater;
        clientId = legacyClientId || clientId;
      }
    } catch (err) {
      console.error('Invalid project sync request:', err);
      return res.status(400).json({ success: false, error: 'Invalid project sync payload.' });
    }

    try {
      const count = projects
        ? (await writeProjectsToStore(projects), projects.length)
        : await writeStoredJsonText('projects', rawBody);
      broadcastProjectUpdatedIds(projectIds, updater, clientId);
      return res.json({ success: true, count, message: 'Projects saved and synchronized' });
    } catch (err) {
      console.error('Error saving projects to persistent storage:', err);
      return res.status(500).json({ success: false, error: 'Failed to save projects.' });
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
