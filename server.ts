import express, { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import DxfParser from 'dxf-parser';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, 'data');
const PROJECTS_FILE = path.resolve(DATA_DIR, 'projects.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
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
  try {
    fs.writeFileSync(PROJECTS_FILE, JSON.stringify(projects, null, 2), 'utf-8');
  } catch (err) {
    console.error('Error writing projects.json:', err);
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  // Middleware
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // --- REST API ROUTES (/api/*) ---

  // Health check
  app.get('/api/health', (req: Request, res: Response) => {
    res.json({
      status: 'healthy',
      service: 'DPR Construction CAD Suite API',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    });
  });

  // GET /api/projects - list all projects
  app.get('/api/projects', (req: Request, res: Response) => {
    const projects = readProjectsFromDisk();
    res.json({ success: true, count: projects.length, data: projects });
  });

  // POST /api/projects - save or sync all projects
  app.post('/api/projects', (req: Request, res: Response) => {
    const { projects } = req.body;
    if (!Array.isArray(projects)) {
      return res.status(400).json({ success: false, error: 'projects array required' });
    }
    writeProjectsToDisk(projects);
    res.json({ success: true, count: projects.length, message: 'Projects saved successfully' });
  });

  // GET /api/projects/:id - get single project
  app.get('/api/projects/:id', (req: Request, res: Response) => {
    const projects = readProjectsFromDisk();
    const proj = projects.find((p: any) => p.id === req.params.id);
    if (!proj) {
      return res.status(404).json({ success: false, error: 'Project not found' });
    }
    res.json({ success: true, data: proj });
  });

  // POST /api/projects/:id/dpr - append DPR record
  app.post('/api/projects/:id/dpr', (req: Request, res: Response) => {
    const projects = readProjectsFromDisk();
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
    writeProjectsToDisk(projects);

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

  // GET /api/reports/analytics/:projectId - server-side analytical rollups
  app.get('/api/reports/analytics/:projectId', (req: Request, res: Response) => {
    const projects = readProjectsFromDisk();
    const proj = projects.find((p: any) => p.id === req.params.id);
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
