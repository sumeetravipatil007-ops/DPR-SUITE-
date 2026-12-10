import { Project } from '../types/project';
import { getStoredProjects, normalizeProjectDrawings, saveProjects as saveToLocalStorage, serializeProjects } from './storage';

async function readApiJson(res: Response): Promise<any> {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Server returned HTTP ${res.status}. Refresh and retry.`);
  }
}

export async function fetchProjectsFromServer(): Promise<Project[] | null> {
  try {
    const storedAuth = localStorage.getItem('dpr_auth_session');
    let authorization = '';
    try {
      const parsed = storedAuth ? JSON.parse(storedAuth) : null;
      if (parsed?.token) authorization = `Bearer ${parsed.token}`;
    } catch {}

    const res = await fetch('/api/projects', authorization ? { headers: { Authorization: authorization } } : undefined);
    if (!res.ok) return null;
    const json = await readApiJson(res);
    if (json.success && Array.isArray(json.data) && json.data.length > 0) {
      return normalizeProjectDrawings(json.data as Project[]);
    }
    return null;
  } catch (err) {
    console.warn('Backend API unavailable, using local storage cache:', err);
    return null;
  }
}

export async function syncProjectsToServer(
  projects: Project[],
  updater?: { name: string; role: string },
  clientId?: string
): Promise<boolean> {
  // Always update local cache first for zero-latency response
  saveToLocalStorage(projects);

  try {
    const serializedProjects = serializeProjects(projects);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Project-Ids': JSON.stringify(projects.map((project) => project.id)),
    };
    if (updater) headers['X-Project-Updater'] = encodeURIComponent(JSON.stringify(updater));
    if (clientId) headers['X-Client-Id'] = clientId;
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers,
      body: serializedProjects,
    });
    const result = await readApiJson(res) as { success?: boolean; error?: string };
    if (!res.ok || result.success !== true) {
      console.error('Could not sync projects to backend:', result.error || `HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Could not sync to backend server:', err);
    return false;
  }
}

export async function syncTakeoffToServer(
  projectId: string,
  allProjects: Project[],
  payload: {
    workArea: string;
    floorId: string;
    elements: any[];
    dprRecords: any[];
    updater?: { name: string; role: string };
    clientId?: string;
  }
): Promise<boolean> {
  saveToLocalStorage(allProjects);

  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/takeoff`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.status === 404) {
      return syncProjectsToServer(allProjects, payload.updater, payload.clientId);
    }
    const result = await readApiJson(res) as { success?: boolean; error?: string };
    if (!res.ok || result.success !== true) {
      console.error('Could not sync CAD takeoff to backend:', result.error || `HTTP ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('Could not sync CAD takeoff to backend:', err);
    return false;
  }
}

export async function verifyDxfOnServer(dxfString: string, fileName: string) {
  try {
    const res = await fetch('/api/cad/parse-dxf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dxfString, fileName }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.warn('Server DXF verification skipped:', err);
    return null;
  }
}

export async function convertDwgToDxf(file: File): Promise<{ fileName: string; dxfString: string }> {
  const response = await fetch('/api/cad/convert-dwg', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'X-File-Name': encodeURIComponent(file.name),
    },
    body: file,
  });
  const result = await response.json();
  if (!response.ok || !result.success || typeof result.dxfString !== 'string') {
    throw new Error(result.error || `DWG conversion failed (${response.status})`);
  }
  return { fileName: result.fileName, dxfString: result.dxfString };
}
