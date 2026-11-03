import { Project } from '../types/project';
import { getStoredProjects, saveProjects as saveToLocalStorage } from './storage';

export async function fetchProjectsFromServer(): Promise<Project[] | null> {
  try {
    const res = await fetch('/api/projects');
    if (!res.ok) return null;
    const json = await res.json();
    if (json.success && Array.isArray(json.data) && json.data.length > 0) {
      return json.data;
    }
    return null;
  } catch (err) {
    console.warn('Backend API unavailable, using local storage cache:', err);
    return null;
  }
}

export async function syncProjectsToServer(projects: Project[]): Promise<boolean> {
  // Always update local cache first for zero-latency response
  saveToLocalStorage(projects);

  try {
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projects }),
    });
    return res.ok;
  } catch (err) {
    console.warn('Could not sync to backend server:', err);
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
