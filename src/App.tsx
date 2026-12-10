import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  CadDrawingData,
  CadEntity,
  CadPoint,
  DrawingUnit,
} from './types/cad';
import {
  CadTakeoffDraft,
  BlockworkProgress,
  ConstructionActivityType,
  ConstructionElement,
  DPRRecord,
  Floor,
  Project,
  RectificationTicket,
  WipMarker,
} from './types/project';
import {
  getActiveProjectId,
  getStoredProjects,
  normalizeProjectDrawings,
  saveProjects,
  setActiveProjectId as storeActiveProjectId,
} from './utils/storage';
import { fetchProjectsFromServer, syncProjectsToServer, syncTakeoffToServer } from './utils/api';
import { parseDxfString } from './utils/cadParser';
import { suggestLayerColor } from './utils/dxfColors';
import { SAMPLE_ARCHITECTURAL_DXF, SAMPLE_STRUCTURAL_DXF } from './utils/sampleDxfDrawings';
import { calculateElementQuantity } from './utils/quantityCalculator';
import { getBoqScopeTotals, getLoggedWallEntityIdsByActivity } from './utils/dprMetrics';
import { getWorkAreaFloors, setWorkAreaFloors } from './utils/workAreaFloors';
import { buildSpatialIndex, ensureDrawingSpatialIndex } from './utils/cadGeometry';
import { getUnexpiredWipMarkers, WIP_MARKER_TTL_MS } from './utils/wipMarkers';

import { Sidebar, type AppView, type WorkArea } from './components/layout/Sidebar';
import { CadViewport, CadViewportApi, WIP_ACTIVITY_OPTIONS } from './components/cad/CadViewport';
import { CadTakeoffModal } from './components/cad/CadTakeoffModal';
import { CadLayersPanel } from './components/cad/CadLayersPanel';
import { ElementClassificationModal } from './components/cad/ElementClassificationModal';
import { DwgConverterHelpModal } from './components/modals/DwgConverterHelpModal';
import { SharedFolderModal } from './components/modals/SharedFolderModal';
import { SmartScanModal } from './components/cad/SmartScanModal';
import { DprWorksheetView } from './components/dpr/DprWorksheetView';
import { QuantityCalculatorView } from './components/calculator/QuantityCalculatorView';
import { DashboardView } from './components/dashboard/DashboardView';
import { ProjectsManagerView } from './components/projects/ProjectsManagerView';
import { BoqView } from './components/projects/BoqView';
import { ReportsView } from './components/reports/ReportsView';
import { DprCalendarView } from './components/dpr/DprCalendarView';
import { RectificationView } from './components/rectification/RectificationView';
import { StoreView } from './components/store/StoreView';
import { RaiseTicketModal } from './components/rectification/RaiseTicketModal';
import { parseExtractorFile, mapExtractorSummaryToProjectScope, type ExtractorSummaryData } from './utils/extractorImport';
import { User } from './types/auth';
import { getStoredAuth, clearStoredAuth, verifyCurrentSession } from './utils/auth';
import { LoginModal } from './components/auth/LoginModal';
import { UserProfileWidget } from './components/auth/UserProfileWidget';
import { WorkspaceSetupModal } from './components/projects/WorkspaceSetupModal';

import { ChevronDown, ChevronUp, Layers, ListFilter, Maximize2, FolderOpen, Users, Wifi, Radio, Bell, Menu, X, Compass, MapPin, Trash2, LayoutDashboard, FileSpreadsheet, KeyRound } from 'lucide-react';

const getTodayDateKey = () => {
  const today = new Date();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const day = String(today.getDate()).padStart(2, '0');
  return `${today.getFullYear()}-${month}-${day}`;
};

export default function App() {
  // Projects State
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [activeFloorId, setActiveFloorId] = useState<string>('');
  const [activeView, setActiveView] = useState<AppView>('dashboard');
  const [activeWorkArea, setActiveWorkArea] = useState<WorkArea>(() => {
    const savedWorkArea = sessionStorage.getItem('dpr_active_work_area');
    return savedWorkArea === 'rcc' || savedWorkArea === 'finishing' || savedWorkArea === 'electrical' || savedWorkArea === 'hvac'
      ? savedWorkArea
      : 'finishing';
  });
  const [dprDateFilter, setDprDateFilter] = useState(getTodayDateKey);
  const [extractorFiles, setExtractorFiles] = useState<File[]>([]);
  const [extractorData, setExtractorData] = useState<ExtractorSummaryData | null>(null);
  const [extractorStatus, setExtractorStatus] = useState('Waiting for extractor folder');
  const hasLocalProjectChanges = useRef(false);

  const currentProject = useMemo(() => {
    return projects.find((p) => p.id === activeProjectId) || projects[0] || null;
  }, [projects, activeProjectId]);

  const applyExtractorImportToProject = useCallback(async (summary: ExtractorSummaryData) => {
    if (!currentProject) return;

    const mappedScope = mapExtractorSummaryToProjectScope(summary);
    const updatedProjects = projects.map((project) => {
      if (project.id !== currentProject.id) return project;
      return {
        ...project,
        workScopeTotals: {
          ...project.workScopeTotals,
          concrete: mappedScope.concrete ?? project.workScopeTotals?.concrete,
          barsUsed: mappedScope.barsUsed ?? project.workScopeTotals?.barsUsed,
          shuttering: mappedScope.shuttering ?? project.workScopeTotals?.shuttering,
        },
        updatedAt: new Date().toISOString(),
      };
    });

    hasLocalProjectChanges.current = true;
    setProjects(updatedProjects);
    await syncProjectsToServer(updatedProjects);
    setExtractorStatus(`Imported from ${summary.projectName || 'StructoBBS'} successfully`);
  }, [currentProject, projects]);

  const loadExtractorFiles = useCallback(async (nextFiles: File[]) => {
    setExtractorFiles(nextFiles);

    const dataFiles = nextFiles.filter((file) => file.name.toLowerCase().endsWith('.json') || file.name.toLowerCase().endsWith('.csv'));
    const preferred = dataFiles.find((file) => file.name.toLowerCase() === 'latest_bbs_takeoff.json')
      ?? dataFiles.find((file) => file.webkitRelativePath.toLowerCase().endsWith('/outputs/latest_bbs_takeoff.json'))
      ?? dataFiles.find((file) => file.name.toLowerCase().endsWith('.json'))
      ?? dataFiles.find((file) => file.name.toLowerCase().endsWith('.csv'))
      ?? null;

    if (!preferred) {
      setExtractorData(null);
      setExtractorStatus('No valid extractor output found in this folder');
      return null;
    }

    const parsed = await parseExtractorFile(preferred);
    if (!parsed) {
      setExtractorData(null);
      setExtractorStatus('Selected file could not be parsed as an extractor output');
      return null;
    }

    setExtractorData(parsed);
    setExtractorStatus(`Loaded ${parsed.projectName || preferred.name}`);
    return parsed;
  }, []);

  const handleExtractorFiles = useCallback((event: React.ChangeEvent<HTMLInputElement>) => {
    void loadExtractorFiles(Array.from(event.target.files ?? []));
    event.target.value = '';
  }, [loadExtractorFiles]);

  const handleSharedFolderSelection = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextFiles = Array.from(event.target.files ?? []);
    setSharedFiles(nextFiles);

    const fileList = nextFiles.filter((file) => file.name.toLowerCase().endsWith('.json') || file.name.toLowerCase().endsWith('.csv'));
    const sourceFolderName = nextFiles[0]?.webkitRelativePath?.split('/')[0] || 'Shared Folder';
    setSharedFolderName(sourceFolderName);

    const parsed = fileList.length ? await loadExtractorFiles(nextFiles) : null;
    setSharedFolderSummary(parsed ? parsed.raw?.summary || parsed.raw || parsed : null);
  };

  useEffect(() => {
    sessionStorage.setItem('dpr_active_view', activeView);
  }, [activeView]);

  useEffect(() => {
    sessionStorage.setItem('dpr_active_work_area', activeWorkArea);
  }, [activeWorkArea]);

  const handleNavigateToWorkArea = (workArea: WorkArea, view: 'cad' | 'calculator' | 'dpr' | 'projects' | 'reports' | 'calendar') => {
    if (currentProject) {
      const floors = getWorkAreaFloors(currentProject, workArea);
      const savedFloorId = sessionStorage.getItem(`dpr_active_floor_${currentProject.id}_${workArea}`);
      setActiveFloorId(floors.find((floor) => floor.id === savedFloorId)?.id || floors[0]?.id || '');
    }
    if (view === 'dpr') setDprDateFilter(getTodayDateKey());
    setActiveWorkArea(workArea);
    setActiveView(view);
    setSelectedEntity(null);
    setSelectedWallBoundary([]);
    setSelectedLayer(undefined);
    setCadTakeoffDraft(null);
    setRccTakeoffPreset(null);
  };

  // CAD Selection State
  const [selectedEntity, setSelectedEntity] = useState<CadEntity | null>(null);
  const [selectedWallBoundary, setSelectedWallBoundary] = useState<CadEntity[]>([]);
  const [selectedLayer, setSelectedLayer] = useState<string | undefined>(undefined);
  const viewportApiRef = useRef<CadViewportApi | null>(null);

  // Modals State
  const [isClassifyModalOpen, setIsClassifyModalOpen] = useState(false);
  const [elementToEdit, setElementToEdit] = useState<ConstructionElement | null>(null);
  const [isDwgGuideOpen, setIsDwgGuideOpen] = useState(false);
  const [isSharedFolderModalOpen, setIsSharedFolderModalOpen] = useState(false);
  const [isSmartScanModalOpen, setIsSmartScanModalOpen] = useState(false);
  const [cadTakeoffDraft, setCadTakeoffDraft] = useState<CadTakeoffDraft | null>(null);
  const [sharedFolderName, setSharedFolderName] = useState('');
  const [sharedFiles, setSharedFiles] = useState<File[]>([]);
  const [sharedFolderSummary, setSharedFolderSummary] = useState<Record<string, any> | null>(null);
  const [rccTakeoffPreset, setRccTakeoffPreset] = useState<{ category: string; elementCategory: ConstructionElement['category']; mode: 'wall' | 'area' } | null>(null);

  // Bottom Tray State (Collapsible)
  const [isBottomTrayExpanded, setIsBottomTrayExpanded] = useState(false);
  const [isLayersPanelVisible, setIsLayersPanelVisible] = useState(false);
  const [isNavigationPanelVisible, setIsNavigationPanelVisible] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  // Rectification & Quality Snagging State
  const [isRaiseTicketModalOpen, setIsRaiseTicketModalOpen] = useState(false);
  const [rectificationTargetActivity, setRectificationTargetActivity] = useState<string | null>(null);
  // Stores the takeoff draft when the user finishes wall/area selection in rectification mode
  const [rectificationDraft, setRectificationDraft] = useState<CadTakeoffDraft | null>(null);
  // When set, tells CadViewport to immediately open the takeoff mode picker
  const [rectificationTakeoffMode, setRectificationTakeoffMode] = useState<'wall_takeoff' | 'area_takeoff' | null>(null);

  // Viewport Sub-Mode: 'completed_takeoff' (Completed work takeoff) vs 'wip_viewport' (Work in Progress Viewport)
  const [cadViewportMode, setCadViewportMode] = useState<'completed_takeoff' | 'wip_viewport'>('completed_takeoff');
  const [selectedWipActivity, setSelectedWipActivity] = useState<ConstructionActivityType | string>('Brickwork');

  const handleUpdateWipMarkers = useCallback((markers: WipMarker[]) => {
    if (!currentProject) return;
    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id
        ? { ...p, wipMarkers: getUnexpiredWipMarkers(markers), updatedAt: new Date().toISOString() }
        : p
    );
    updateProjectsState(updatedProjects);
  }, [currentProject, projects]);

  useEffect(() => {
    const markers = currentProject?.wipMarkers;
    if (!currentProject || !markers?.length) return;

    const now = Date.now();
    const unexpiredMarkers = getUnexpiredWipMarkers(markers, now);
    if (unexpiredMarkers.length !== markers.length) {
      handleUpdateWipMarkers(unexpiredMarkers);
      return;
    }

    const nextExpiry = Math.min(
      ...markers.map((marker) => Date.parse(marker.createdAt) + WIP_MARKER_TTL_MS)
    );
    if (!Number.isFinite(nextExpiry)) {
      handleUpdateWipMarkers([]);
      return;
    }

    const timeout = window.setTimeout(() => {
      handleUpdateWipMarkers(getUnexpiredWipMarkers(currentProject.wipMarkers || []));
    }, Math.max(0, nextExpiry - now));
    return () => window.clearTimeout(timeout);
  }, [currentProject, handleUpdateWipMarkers]);

  // User Authentication & Multi-Engineer State
  const [currentUser, setCurrentUser] = useState<User | null>(() => getStoredAuth()?.user || null);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState<boolean>(() => !getStoredAuth()?.user);
  const [isWorkspaceSetupOpen, setIsWorkspaceSetupOpen] = useState(false);
  const [workspaceSetupMode, setWorkspaceSetupMode] = useState<'create' | 'join'>('create');

  useEffect(() => {
    verifyCurrentSession().then((user) => {
      if (user) {
        setCurrentUser(user);
        setIsLoginModalOpen(false);
      } else {
        setCurrentUser(null);
        setIsLoginModalOpen(true);
      }
    });
  }, []);

  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    setIsLoginModalOpen(false);
    // After login, restore the project active on this device when it still exists.
    // Otherwise open the first enrolled/owned project from the server.
    hasLocalProjectChanges.current = false;
    fetchProjectsFromServer().then((serverProjects) => {
      if (serverProjects && serverProjects.length > 0) {
        const normalized = normalizeProjectDrawings(serverProjects);
        saveProjects(normalized);
        setProjects(normalized);
        setIsWorkspaceSetupOpen(false);

        const cachedActiveId = localStorage.getItem('dpr_cad_active_project_id') || '';
        const resolvedProject = normalized.find((project) => project.id === cachedActiveId) || normalized[0];
        const resolvedId = resolvedProject?.id || '';

        setActiveProjectId(resolvedId);
        storeActiveProjectId(resolvedId);

        if (resolvedProject) {
          const floors = getWorkAreaFloors(resolvedProject, activeWorkArea);
          const savedFloorId = sessionStorage.getItem(`dpr_active_floor_${resolvedId}_${activeWorkArea}`);
          setActiveFloorId(floors.find((floor) => floor.id === savedFloorId)?.id || floors[0]?.id || '');
        }
      } else {
        setProjects([]);
        setActiveProjectId('');
        setActiveFloorId('');
        localStorage.removeItem('dpr_cad_construction_projects_v2');
        localStorage.removeItem('dpr_cad_active_project_id');
        setWorkspaceSetupMode('create');
        setIsWorkspaceSetupOpen(true);
      }
    });
  };

  const handleCreateWorkspaceProject = async (name: string, location: string, client: string) => {
    if (!currentUser) return;

    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let joinCode = '';
    for (let index = 0; index < 6; index++) {
      joinCode += alphabet[Math.floor(Math.random() * alphabet.length)];
    }

    const projectId = `proj_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const newProject: Project = {
      id: projectId,
      name,
      code: `DPR-${joinCode}`,
      location: location || 'Project location to be updated',
      client: client || 'Client to be updated',
      contractor: 'Main Contractor',
      siteEngineer: currentUser.name,
      projectManager: currentUser.name,
      startDate: new Date().toISOString().split('T')[0],
      targetEndDate: new Date().toISOString().split('T')[0],
      status: 'Active',
      defaultUnits: 'm',
      floors: [],
      dprRecords: [],
      joinCode,
      ownerUserId: currentUser.id,
      members: [{
        userId: currentUser.id,
        name: currentUser.name,
        username: currentUser.username,
        role: 'Project Manager',
        status: 'approved',
        joinedAt: new Date().toISOString(),
      }],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const normalized = normalizeProjectDrawings([newProject]);
    const updatedProjects = [...normalized, ...projects.filter((project) => project.id !== projectId)];
    setProjects(updatedProjects);
    setActiveProjectId(projectId);
    storeActiveProjectId(projectId);
    setIsWorkspaceSetupOpen(false);
    saveProjects(updatedProjects);
    await syncProjectsToServer(updatedProjects, { name: currentUser.name, role: currentUser.role }, liveClientIdRef.current);
  };

  const handleJoinWorkspaceProject = async (code: string): Promise<string | null> => {
    const stored = getStoredAuth();
    if (!stored?.token) return 'Please sign in again.';

    try {
      const response = await fetch('/api/projects/join', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${stored.token}`,
        },
        body: JSON.stringify({ code }),
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        return result.error || 'Could not join this project.';
      }

      if (result.status === 'pending') {
        return 'Request sent. The project owner will approve your access and assign your position.';
      }

      const joinedProject = normalizeProjectDrawings([result.project])[0];
      setProjects((current) => {
        const others = current.filter((project) => project.id !== joinedProject.id);
        return [joinedProject, ...others];
      });
      setActiveProjectId(joinedProject.id);
      storeActiveProjectId(joinedProject.id);
      setIsWorkspaceSetupOpen(false);
      return null;
    } catch {
      return 'The join request could not be sent. Check the network connection.';
    }
  };

  const handleLogout = () => {
    clearStoredAuth();
    setCurrentUser(null);
    setProjects([]);
    setActiveProjectId('');
    setActiveFloorId('');
    setIsWorkspaceSetupOpen(false);
    localStorage.removeItem('dpr_cad_construction_projects_v2');
    localStorage.removeItem('dpr_cad_active_project_id');
    setIsLoginModalOpen(true);
  };

  // Real-Time Multi-Engineer Live Sync State
  const [isLiveSyncConnected, setIsLiveSyncConnected] = useState(false);
  const [onlineEngineersCount, setOnlineEngineersCount] = useState(1);
  const [onlineEngineers, setOnlineEngineers] = useState<{ id: string; name: string; role?: string }[]>([]);
  const [liveSyncNotification, setLiveSyncNotification] = useState<{ message: string; timestamp: string } | null>(null);
  const liveClientIdRef = useRef<string>('');

  // SSE Real-Time Sync Listener
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let reconnectTimer: any = null;

    const connectLiveSync = () => {
      const sessionToken = getStoredAuth()?.token;
      const authQuery = sessionToken ? `?token=${encodeURIComponent(sessionToken)}` : '';
      eventSource = new EventSource(`/api/sync/events${authQuery}`);
      let latestProjectRefresh = 0;

      eventSource.addEventListener('CONNECTED', (e) => {
        try {
          const data = JSON.parse(e.data);
          liveClientIdRef.current = data.clientId;
          setIsLiveSyncConnected(true);
        } catch {}
      });

      eventSource.addEventListener('ENGINEERS_ONLINE', (e) => {
        try {
          const data = JSON.parse(e.data);
          if (Array.isArray(data.engineers)) {
            setOnlineEngineers(data.engineers);
          }
          setOnlineEngineersCount(data.count || 1);
        } catch {}
      });

      eventSource.addEventListener('PROJECT_UPDATED', (e) => {
        try {
          const data = JSON.parse(e.data);
          const applyProjects = (nextProjects: Project[]) => {
            const accessibleProjects = currentUser
              ? nextProjects.filter((project) =>
                  project.ownerUserId === currentUser.id
                  || project.members?.some((member) => member.userId === currentUser.id && member.status === 'approved')
                )
              : [];
            if (accessibleProjects.length === 0) {
              setProjects([]);
              setActiveProjectId('');
              setIsWorkspaceSetupOpen(true);
              return;
            }
            const normalized = normalizeProjectDrawings(accessibleProjects);
            saveProjects(normalized);
            setIsWorkspaceSetupOpen(false);
            setProjects((currentProjects) => {
              const merged = [...currentProjects];
              normalized.forEach((nextProject) => {
                const existingIndex = merged.findIndex((project) => project.id === nextProject.id);
                if (existingIndex >= 0) merged[existingIndex] = nextProject;
                else merged.push(nextProject);
              });
              return merged.filter((project) =>
                project.ownerUserId === currentUser?.id
                || project.members?.some((member) => member.userId === currentUser?.id && member.status === 'approved')
              );
            });
            setActiveProjectId((prevId) => {
              if (prevId && normalized.some((project) => project.id === prevId)) return prevId;
              const nextId = normalized[0]?.id || '';
              if (nextId) storeActiveProjectId(nextId);
              return nextId;
            });
            const updaterName = data.updater?.name || 'A site engineer';
            const hasPendingRequest = accessibleProjects.some((project) =>
              project.ownerUserId === currentUser?.id
              && project.members?.some((member) => member.status === 'pending')
            );
            setLiveSyncNotification({
              message: hasPendingRequest
                ? `Join request waiting for approval from ${updaterName}`
                : `Live update from ${updaterName}`,
              timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            });
            setTimeout(() => setLiveSyncNotification(null), 5000);
          };

          if (Array.isArray(data.projects) && data.projects.length > 0) {
            applyProjects(data.projects);
          } else if (Array.isArray(data.projectIds) && data.projectIds.length > 0) {
            const refreshId = ++latestProjectRefresh;
            fetchProjectsFromServer().then((serverProjects) => {
              if (refreshId !== latestProjectRefresh) return;
              if (!serverProjects || serverProjects.length === 0) {
                console.error('Live project update received, but refreshed project data was empty.');
                return;
              }
              applyProjects(serverProjects);
            });
          } else {
            console.error('Received a project update event without project data or project IDs.');
          }
        } catch (err) {
          console.error('Error handling live sync event:', err);
        }
      });

      eventSource.onerror = () => {
        setIsLiveSyncConnected(false);
        eventSource?.close();
        reconnectTimer = setTimeout(connectLiveSync, 4000);
      };
    };

    connectLiveSync();

    return () => {
      eventSource?.close();
      clearTimeout(reconnectTimer);
    };
  }, [currentUser]);

  // Load Initial Projects — Server is always the source of truth.
  // Local storage is only a cache / offline fallback.
  useEffect(() => {
    if (!getStoredAuth()?.token) return;
    // Step 2: Fetch from server — this is ALWAYS authoritative.
    // Never block this with hasLocalProjectChanges.
    fetchProjectsFromServer().then((serverProjects) => {
      if (serverProjects && serverProjects.length > 0) {
        // Server has real data → use it, overwriting any stale local cache.
        const activeIdFromCache = localStorage.getItem('dpr_cad_active_project_id') || serverProjects[0]?.id || '';
        const serverActiveProject = serverProjects.find((p) => p.id === activeIdFromCache);
        setProjects(serverProjects);
        saveProjects(serverProjects); // refresh local cache with authoritative data
        // Restore active project/floor from server data
        const resolvedActiveId = serverActiveProject ? activeIdFromCache : serverProjects[0]?.id || '';
        setActiveProjectId(resolvedActiveId);
        storeActiveProjectId(resolvedActiveId);
        setActiveFloorId((selectedFloorId) => {
          const targetProject = serverProjects.find((p) => p.id === resolvedActiveId) || serverProjects[0];
          const serverFloors = targetProject ? getWorkAreaFloors(targetProject, activeWorkArea) : [];
          if (serverFloors.some((f) => f.id === selectedFloorId)) return selectedFloorId;
          const savedFloorId = sessionStorage.getItem(`dpr_active_floor_${resolvedActiveId}_${activeWorkArea}`);
          return serverFloors.find((f) => f.id === savedFloorId)?.id || serverFloors[0]?.id || selectedFloorId;
        });
        // Server sync is fresh — reset the local-changes guard so SSE updates are accepted
        hasLocalProjectChanges.current = false;
      } else {
        // A signed-in user with no accessible project must set up or join a workspace.
        // Never reuse stale project state from another browser or account.
        setProjects([]);
        setActiveProjectId('');
        localStorage.removeItem('dpr_cad_construction_projects_v2');
        localStorage.removeItem('dpr_cad_active_project_id');
        setIsWorkspaceSetupOpen(true);
      }
      // If server is empty but we have local projects, do NOT push local to server.
      // The server being empty on a new device means we simply wait for the engineer
      // who has the real data to come online and push — or they should re-login.
    });
  }, []);

  const pendingSyncCountRef = useRef(0);
  const lastLocalMutationAtRef = useRef(0);

  useEffect(() => {
    if (!currentUser) return;

    const reconcileProjects = () => {
      if (pendingSyncCountRef.current > 0 || Date.now() - lastLocalMutationAtRef.current < 8000) {
        return;
      }
      const startedAt = Date.now();
      fetchProjectsFromServer().then((serverProjects) => {
        if (!serverProjects) return;
        if (pendingSyncCountRef.current > 0 || lastLocalMutationAtRef.current > startedAt) {
          return;
        }

        const accessible = serverProjects.filter((project) =>
          project.ownerUserId === currentUser.id
          || project.members?.some((member) => member.userId === currentUser.id && member.status === 'approved')
        );

        setProjects((currentProjects) => {
          if (accessible.length === 0) {
            setActiveProjectId('');
            setIsWorkspaceSetupOpen(true);
            return [];
          }

          setIsWorkspaceSetupOpen(false);
          const merged = [...currentProjects];
          accessible.forEach((nextProject) => {
            const index = merged.findIndex((project) => project.id === nextProject.id);
            if (index >= 0) merged[index] = nextProject;
            else merged.push(nextProject);
          });
          return merged.filter((project) =>
            project.ownerUserId === currentUser.id
            || project.members?.some((member) => member.userId === currentUser.id && member.status === 'approved')
          );
        });

        setActiveProjectId((previousId) => {
          if (previousId && accessible.some((project) => project.id === previousId)) return previousId;
          const nextId = accessible[0]?.id || '';
          if (nextId) storeActiveProjectId(nextId);
          return nextId;
        });
        saveProjects(accessible);
      });
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') reconcileProjects();
    };

    window.addEventListener('focus', reconcileProjects);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('focus', reconcileProjects);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [currentUser]);

  // Save lightweight CAD takeoff (1-2 KB) without re-uploading full DXF drawings
  const saveTakeoffState = async (
    updated: Project[],
    projectId: string,
    floorId: string,
    elements: ConstructionElement[],
    dprRecords: DPRRecord[]
  ): Promise<boolean> => {
    hasLocalProjectChanges.current = true;
    lastLocalMutationAtRef.current = Date.now();
    pendingSyncCountRef.current += 1;
    setProjects(updated);
    try {
      return await syncTakeoffToServer(projectId, updated, {
        workArea: activeWorkArea,
        floorId,
        elements,
        dprRecords,
        updater: currentUser ? { name: currentUser.name, role: currentUser.role } : undefined,
        clientId: liveClientIdRef.current,
      });
    } finally {
      pendingSyncCountRef.current = Math.max(0, pendingSyncCountRef.current - 1);
      lastLocalMutationAtRef.current = Date.now();
    }
  };

  // Save projects to storage and backend API with real-time broadcast
  const updateProjectsState = async (updated: Project[]): Promise<boolean> => {
    hasLocalProjectChanges.current = true;
    lastLocalMutationAtRef.current = Date.now();
    pendingSyncCountRef.current += 1;
    setProjects(updated);
    try {
      return await syncProjectsToServer(
        updated,
        currentUser ? { name: currentUser.name, role: currentUser.role } : undefined,
        liveClientIdRef.current
      );
    } finally {
      pendingSyncCountRef.current = Math.max(0, pendingSyncCountRef.current - 1);
      lastLocalMutationAtRef.current = Date.now();
    }
  };

  const handleSelectActiveProject = (id: string) => {
    setActiveProjectId(id);
    storeActiveProjectId(id);
    const p = projects.find((proj) => proj.id === id);
    if (p) {
      setActiveFloorId(getWorkAreaFloors(p, activeWorkArea)[0]?.id || '');
    }
    setSelectedEntity(null);
  };

  // Active Project & Active Floor
  const activeWorkAreaRecords = currentProject?.dprRecords.filter(
    (record) => record.workArea === activeWorkArea
  ) || [];
  const activeWorkAreaFloors = currentProject ? getWorkAreaFloors(currentProject, activeWorkArea) : [];

  const activeFloor = useMemo(() => {
    if (!currentProject) return null;
    const floors = getWorkAreaFloors(currentProject, activeWorkArea);
    const savedFloorName = sessionStorage.getItem(`dpr_active_floor_name_${currentProject.id}_${activeWorkArea}`);
    return (
      floors.find((f) => f.id === activeFloorId) ||
      floors.find((f) => f.id.split('__')[0] === activeFloorId.split('__')[0]) ||
      (savedFloorName ? floors.find((f) => f.name.toLowerCase() === savedFloorName.toLowerCase()) : null) ||
      floors[0] ||
      null
    );
  }, [currentProject, activeFloorId, activeWorkArea]);

  useEffect(() => {
    if (currentProject && activeFloor) {
      sessionStorage.setItem(`dpr_active_floor_${currentProject.id}_${activeWorkArea}`, activeFloor.id);
      sessionStorage.setItem(`dpr_active_floor_name_${currentProject.id}_${activeWorkArea}`, activeFloor.name);
      if (activeFloorId !== activeFloor.id) {
        setActiveFloorId(activeFloor.id);
      }
    }
  }, [currentProject, activeFloor, activeFloorId, activeWorkArea]);

  const unexpiredProjectWipMarkers = useMemo(
    () => getUnexpiredWipMarkers(currentProject?.wipMarkers || []),
    [currentProject?.wipMarkers]
  );
  const activeFloorWipCount = useMemo(() => {
    if (!activeFloor) return 0;
    return unexpiredProjectWipMarkers.filter(
      (marker) => marker.floorId === activeFloor.id && marker.status !== 'turned_off'
    ).length;
  }, [unexpiredProjectWipMarkers, activeFloor]);

  // CAD Drawing on active floor
  const rawActiveDrawing = activeFloor?.drawingsByWorkArea?.[activeWorkArea] || null;
  const activeDrawing = useMemo(
    () => rawActiveDrawing ? ensureDrawingSpatialIndex(rawActiveDrawing) : null,
    [rawActiveDrawing]
  );
  const completedActivityByElement = new Map<string, ConstructionActivityType[]>();
  activeWorkAreaRecords
    .filter((record) => record.floorId === activeFloor?.id && record.status === 'Completed')
    .forEach((record) => {
      const activities = completedActivityByElement.get(record.elementId) || [];
      if (!activities.includes(record.activity)) activities.push(record.activity);
      completedActivityByElement.set(record.elementId, activities);
    });
  const completedCadElements = activeFloor?.elements
    .map((element) => ({ ...element, completedActivities: completedActivityByElement.get(element.id) || [] }))
    .filter((element) =>
      element.completedActivities.length > 0 && (!element.drawingId || element.drawingId === activeDrawing?.id)
    ) || [];
  const loggedWallEntityIdsByActivity = activeFloor
    ? getLoggedWallEntityIdsByActivity(activeWorkAreaRecords, activeFloor.elements, activeFloor.id, activeDrawing?.id)
    : {};
  const selectedWallBoundaryId = selectedWallBoundary.length
    ? `wall:${selectedWallBoundary.map((entity) => entity.id).sort().join('|')}`
    : undefined;
  const selectedWallRecords = selectedWallBoundaryId
    ? activeWorkAreaRecords.filter((record) => record.floorId === activeFloor?.id && record.wallBoundaryId === selectedWallBoundaryId)
    : [];
  const wallBoundaryHighlights = activeWorkAreaRecords
    .filter((record) => record.floorId === activeFloor?.id && record.wallBoundaryEntityIds?.length)
    .filter((record) => {
      const element = activeFloor?.elements.find((item) => item.id === record.elementId);
      return !element?.drawingId || element.drawingId === activeDrawing?.id;
    })
    .map((record) => {
      const element = activeFloor?.elements.find((item) => item.id === record.elementId);
      const isWallPlasterActivity = ['Internal Wall Plaster', 'Internal Plaster', 'External Plaster', 'Wall Care Putty', 'Painting', 'Skirting'].includes(record.activity);
      return {
        entityIds: isWallPlasterActivity && element?.cadEntityId
          ? [element.cadEntityId]
          : record.wallBoundaryEntityIds!,
        status: record.status,
        activity: record.activity,
        stage: record.blockworkProgress?.stage,
        thickness: element?.siteWidth || element?.siteThickness,
        highlightGeometry: element?.cadHighlightGeometry,
      };
    }) || [];

  // Toggle Layer Visibility
  const handleToggleLayer = (layerName: string) => {
    if (!currentProject || !activeFloor || !activeDrawing) return;
    const currentLayer = activeDrawing.layers[layerName];
    if (!currentLayer) return;

    const updatedLayers = {
      ...activeDrawing.layers,
      [layerName]: {
        ...currentLayer,
        visible: !currentLayer.visible,
      },
    };

    const updatedDrawing: CadDrawingData = {
      ...activeDrawing,
      layers: updatedLayers,
    };

    handleUpdateDrawing(updatedDrawing);
  };

  const handleToggleAllLayers = (visible: boolean) => {
    if (!currentProject || !activeFloor || !activeDrawing) return;

    const updatedLayers = { ...activeDrawing.layers };
    Object.keys(updatedLayers).forEach((name) => {
      updatedLayers[name] = { ...updatedLayers[name], visible };
    });

    handleUpdateDrawing({
      ...activeDrawing,
      layers: updatedLayers,
    });
  };

  // Update Individual Layer Color
  const handleUpdateLayerColor = (layerName: string, newColor: string) => {
    if (!currentProject || !activeFloor || !activeDrawing) return;
    const currentLayer = activeDrawing.layers[layerName];
    if (!currentLayer) return;

    const updatedLayers = {
      ...activeDrawing.layers,
      [layerName]: {
        ...currentLayer,
        color: newColor,
      },
    };

    handleUpdateDrawing({
      ...activeDrawing,
      layers: updatedLayers,
    });
  };

  // Auto-Colorize All Layers
  const handleAutoColorizeAllLayers = () => {
    if (!currentProject || !activeFloor || !activeDrawing) return;
    const updatedLayers = { ...activeDrawing.layers };
    let idx = 0;
    Object.keys(updatedLayers).forEach((name) => {
      updatedLayers[name] = {
        ...updatedLayers[name],
        color: suggestLayerColor(name, idx++),
      };
    });

    handleUpdateDrawing({
      ...activeDrawing,
      layers: updatedLayers,
    });
  };

  // Update Drawing for Active Floor
  const handleUpdateDrawing = (newDrawing: CadDrawingData) => {
    if (!currentProject || !activeFloor) return;

    const updatedFloors = activeWorkAreaFloors.map((flr) => {
      if (flr.id === activeFloor.id) {
        return {
          ...flr,
          drawingsByWorkArea: { ...flr.drawingsByWorkArea, [activeWorkArea]: newDrawing },
        };
      }
      return flr;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? setWorkAreaFloors(p, activeWorkArea, updatedFloors) : p
    );

    updateProjectsState(updatedProjects);
  };

  const handleDeleteEntity = (entityId: string) => {
    if (!currentProject || !activeFloor) return;

    // Find the drawing in ANY work area (the drawing key may differ from the active tab)
    const drawingsByWorkArea = activeFloor.drawingsByWorkArea || {};
    const drawingEntry = Object.entries(drawingsByWorkArea).find(([, d]) => d != null);
    // Prefer the drawing for the active work area, but fall back to whichever exists
    const drawingKey = drawingsByWorkArea[activeWorkArea]
      ? activeWorkArea
      : drawingEntry?.[0];
    const drawing = drawingKey ? drawingsByWorkArea[drawingKey] : activeDrawing;

    if (!drawing) return;

    const remainingEntities = drawing.entities.filter((entity) => entity.id !== entityId);
    const updatedDrawing: CadDrawingData = {
      ...drawing,
      entities: remainingEntities,
      spatialIndex: buildSpatialIndex(remainingEntities, drawing.bounds),
    };

    // Patch the floor across ALL work area floor lists so the update is visible everywhere
    const patchFloor = (floor: Floor) => {
      if (floor.id !== activeFloor.id) return floor;
      const updatedDrawingsByWorkArea: Record<string, CadDrawingData> = { ...floor.drawingsByWorkArea };
      if (drawingKey) updatedDrawingsByWorkArea[drawingKey] = updatedDrawing;
      return {
        ...floor,
        elements: floor.elements.filter((element) => element.cadEntityId !== entityId),
        drawingsByWorkArea: updatedDrawingsByWorkArea,
      };
    };

    // Update every work area's floor list that contains this floor
    let updatedProject = { ...currentProject };
    const allWorkAreas = Object.keys(updatedProject.floorsByWorkArea || {}) as WorkArea[];
    const updatedFloorsByWorkArea = { ...updatedProject.floorsByWorkArea };
    allWorkAreas.forEach((wa) => {
      updatedFloorsByWorkArea[wa] = (updatedFloorsByWorkArea[wa] || []).map(patchFloor);
    });
    updatedProject = { ...updatedProject, floorsByWorkArea: updatedFloorsByWorkArea };

    const updatedProjects = projects.map((project) =>
      project.id === currentProject.id ? updatedProject : project
    );

    updateProjectsState(updatedProjects);
    setSelectedEntity(null);
    setSelectedWallBoundary([]);
  };

  // Load Sample DXF to current floor
  const handleLoadSample = (type: 'arch' | 'struct') => {
    if (!currentProject || !activeFloor) return;
    const dxfString = type === 'arch' ? SAMPLE_ARCHITECTURAL_DXF : SAMPLE_STRUCTURAL_DXF;
    const fileName = type === 'arch' ? 'Floor_Architectural_Plan.dxf' : 'Floor_Structural_Framing.dxf';
    const parsed = parseDxfString(dxfString, fileName, 'm');

    handleUpdateDrawing(parsed);
    setSelectedEntity(null);
  };

  // Save / Update Construction Element on Floor
  const handleSaveElement = (element: ConstructionElement) => {
    if (!currentProject || !activeFloor) return;

    const existingIndex = activeFloor.elements.findIndex((e) => e.id === element.id);
    let newElements = [...activeFloor.elements];

    if (existingIndex >= 0) {
      newElements[existingIndex] = element;
    } else {
      newElements.push(element);
    }

    const updatedFloors = activeWorkAreaFloors.map((flr) => {
      if (flr.id === activeFloor.id) {
        return { ...flr, elements: newElements };
      }
      return flr;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? setWorkAreaFloors(p, activeWorkArea, updatedFloors) : p
    );

    updateProjectsState(updatedProjects);
    setElementToEdit(null);
  };

  // Bulk Import Auto-Scanned Elements from CAD Takeoff
  const handleImportScannedElements = (scannedElements: ConstructionElement[]) => {
    if (!currentProject || !activeFloor) return;

    const existingMap = new Map(activeFloor.elements.map((e) => [e.id, e]));
    scannedElements.forEach((elem) => {
      existingMap.set(elem.id, elem);
    });
    const mergedElements = Array.from(existingMap.values());

    const updatedFloors = activeWorkAreaFloors.map((flr) => {
      if (flr.id === activeFloor.id) {
        return { ...flr, elements: mergedElements };
      }
      return flr;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? setWorkAreaFloors(p, activeWorkArea, updatedFloors) : p
    );

    updateProjectsState(updatedProjects);
  };

  // Delete Construction Element from Floor
  const handleDeleteElement = (elementId: string) => {
    if (!currentProject || !activeFloor) return;

    const filtered = activeFloor.elements.filter((e) => e.id !== elementId);
    const updatedFloors = activeWorkAreaFloors.map((flr) => {
      if (flr.id === activeFloor.id) {
        return { ...flr, elements: filtered };
      }
      return flr;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? setWorkAreaFloors(p, activeWorkArea, updatedFloors) : p
    );

    updateProjectsState(updatedProjects);
  };

  // Add calculated quantity to DPR Worksheet
  const handleAddToDpr = (
    element: ConstructionElement,
    activity: ConstructionActivityType,
    quantity: number,
    unit: 'm' | 'm²' | 'm³',
    remarks: string
  ) => {
    if (!currentProject) return;

    const newRecord: DPRRecord = {
      slNo: activeWorkAreaRecords.length + 1,
      id: `dpr_${Date.now()}`,
      workArea: activeWorkArea,
      date: new Date().toISOString().split('T')[0],
      projectId: currentProject.id,
      projectName: currentProject.name,
      floorId: element.floorId || activeFloor?.id || '',
      floorName: element.floorName || activeFloor?.name || '',
      elementId: element.id,
      elementName: element.name,
      activity,
      quantity,
      unit,
      calculatedFromCad: true,
      remarks,
      status: 'Completed',
      engineerName: currentUser?.name || currentProject.siteEngineer,
    };

    const updatedRecords = [newRecord, ...currentProject.dprRecords];
    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, dprRecords: updatedRecords } : p
    );

    updateProjectsState(updatedProjects);
    if (activeFloor) {
      setActiveFloorId(activeFloor.id);
      sessionStorage.setItem(`dpr_active_floor_${currentProject.id}_${activeWorkArea}`, activeFloor.id);
      sessionStorage.setItem(`dpr_active_floor_name_${currentProject.id}_${activeWorkArea}`, activeFloor.name);
    }
  };

  const handleSaveWallProgress = (input: {
    entities: CadEntity[];
    activity: ConstructionActivityType;
    status: DPRRecord['status'];
    height: number;
    thickness: number;
    remarks: string;
  }) => {
    if (!currentProject || !activeFloor || !input.entities.length) return;
    const entityIds = input.entities.map((entity) => entity.id).sort();
    const boundaryId = `wall:${entityIds.join('|')}`;
    const unitFactor = activeDrawing?.unitScaleFactor || 1;
    const drawingLength = input.entities.reduce((total, entity) => {
      if (entity.length !== undefined) return total + entity.length;
      if (entity.startPoint && entity.endPoint) {
        return total + Math.hypot(entity.endPoint.x - entity.startPoint.x, entity.endPoint.y - entity.startPoint.y);
      }
      if (entity.vertices?.length) {
        let length = 0;
        for (let index = 1; index < entity.vertices.length; index++) {
          length += Math.hypot(entity.vertices[index].x - entity.vertices[index - 1].x, entity.vertices[index].y - entity.vertices[index - 1].y);
        }
        if (entity.isClosed) {
          const first = entity.vertices[0];
          const last = entity.vertices[entity.vertices.length - 1];
          length += Math.hypot(first.x - last.x, first.y - last.y);
        }
        return total + length;
      }
      return total;
    }, 0);
    const seed = input.entities[0];
    const seedLen = seed?.length || (seed?.startPoint && seed?.endPoint
      ? Math.hypot(seed.endPoint.x - seed.startPoint.x, seed.endPoint.y - seed.startPoint.y)
      : undefined);
    const length = (seedLen !== undefined && seedLen > 0 ? seedLen : drawingLength) * unitFactor;
    const now = new Date().toISOString();

    let highlightGeometry: CadPoint[] | undefined;
    if (seed?.startPoint && seed?.endPoint) {
      const segLen = Math.hypot(seed.endPoint.x - seed.startPoint.x, seed.endPoint.y - seed.startPoint.y);
      if (segLen > 0) {
        const thicknessDrawingUnits = (input.thickness || 0.23) / (unitFactor || 1);
        const normal = {
          x: -(seed.endPoint.y - seed.startPoint.y) / segLen,
          y: (seed.endPoint.x - seed.startPoint.x) / segLen,
        };
        highlightGeometry = [
          seed.startPoint,
          seed.endPoint,
          { x: seed.endPoint.x + normal.x * thicknessDrawingUnits, y: seed.endPoint.y + normal.y * thicknessDrawingUnits },
          { x: seed.startPoint.x + normal.x * thicknessDrawingUnits, y: seed.startPoint.y + normal.y * thicknessDrawingUnits },
        ];
      }
    }

    const existingElement = activeFloor.elements.find((element) =>
      element.cadBoundaryEntityIds?.length === entityIds.length &&
      element.cadBoundaryEntityIds.every((id, index) => id === entityIds[index])
    );
    const elementId = existingElement?.id || `WAL-${Date.now().toString().slice(-6)}`;
    const element: ConstructionElement = {
      ...(existingElement || {} as ConstructionElement),
      id: elementId,
      name: existingElement?.name || `Wall boundary · ${input.entities[0].layer}`,
      category: 'Wall',
      floorId: activeFloor.id,
      floorName: activeFloor.name,
      cadEntityId: input.entities[0].id,
      cadBoundaryEntityIds: entityIds,
      cadLayer: input.entities[0].layer,
      drawingId: activeDrawing?.id,
      geometricLength: length,
      geometricArea: length * input.height,
      perimeter: (seedLen !== undefined && seedLen > 0 ? seedLen * 2 : drawingLength) * unitFactor,
      siteWidth: input.thickness,
      siteHeight: input.height,
      siteThickness: input.thickness,
      openingDeductions: existingElement?.openingDeductions || 0,
      cadHighlightGeometry: highlightGeometry || existingElement?.cadHighlightGeometry,
      remarks: input.remarks,
      createdAt: existingElement?.createdAt || now,
      updatedAt: now,
    };
    const quantity = calculateElementQuantity({
      element,
      activity: input.activity,
      customLength: length,
      customWidth: input.thickness,
      customHeight: input.height,
      customArea: length * input.height,
      customThickness: input.thickness,
      customDeductions: element.openingDeductions,
    });
    const existingRecord = currentProject.dprRecords.find(
      (record) => record.workArea === activeWorkArea && record.wallBoundaryId === boundaryId && record.activity === input.activity
    );
    const record: DPRRecord = {
      ...(existingRecord || {} as DPRRecord),
      slNo: existingRecord?.slNo || activeWorkAreaRecords.length + 1,
      id: existingRecord?.id || `dpr_${Date.now()}`,
      workArea: activeWorkArea,
      date: now.split('T')[0],
      projectId: currentProject.id,
      projectName: currentProject.name,
      floorId: activeFloor.id,
      floorName: activeFloor.name,
      elementId,
      elementName: element.name,
      wallBoundaryId: boundaryId,
      wallBoundaryEntityIds: entityIds,
      activity: input.activity,
      quantity: quantity.quantity,
      unit: quantity.unit,
      calculatedFromCad: true,
      remarks: input.remarks || `${quantity.formula} · ${quantity.formulaDescription}`,
      status: input.status,
      engineerName: currentProject.siteEngineer,
    };
    const elements = existingElement
      ? activeFloor.elements.map((item) => item.id === existingElement.id ? element : item)
      : [...activeFloor.elements, element];
    const floors = activeWorkAreaFloors.map((floor) => floor.id === activeFloor.id ? { ...floor, elements } : floor);
    const dprRecords = existingRecord
      ? currentProject.dprRecords.map((item) => item.id === existingRecord.id ? record : item)
      : [record, ...currentProject.dprRecords];
    const updatedProjects = projects.map((project) => project.id === currentProject.id
      ? { ...setWorkAreaFloors(project, activeWorkArea, floors), dprRecords }
      : project);
    saveTakeoffState(updatedProjects, currentProject.id, activeFloor.id, [element], [record]);
    if (activeFloor) {
      setActiveFloorId(activeFloor.id);
      sessionStorage.setItem(`dpr_active_floor_${currentProject.id}_${activeWorkArea}`, activeFloor.id);
      sessionStorage.setItem(`dpr_active_floor_name_${currentProject.id}_${activeWorkArea}`, activeFloor.name);
    }
  };

  const handleSaveCadTakeoff = (input: {
    draft: CadTakeoffDraft;
    activity: ConstructionActivityType;
    depth: number;
    thickness: number;
    subcontractorName: string;
    remarks: string;
    quantity: number;
    unit: 'm' | 'm²' | 'm³';
    workDate: string;
    blockworkEntries?: BlockworkProgress[];
  }) => {
    if (!currentProject) return;
    const targetFloor = (input.draft.floorId ? activeWorkAreaFloors.find((floor) => floor.id === input.draft.floorId) : null) || activeFloor;
    if (!targetFloor) return;
    const now = new Date().toISOString();
    if (input.blockworkEntries?.length) {
      const selectedEntityIds = Array.from(new Set([
        ...(input.draft.wallBoundaryEntityIds || []),
        ...(input.draft.cadEntityId ? [input.draft.cadEntityId] : []),
      ])).sort();
      const priorWallRecord = currentProject.dprRecords
        .filter((record) => record.workArea === activeWorkArea && record.floorId === targetFloor.id &&
          record.activity === 'Brickwork' && record.blockworkProgress && record.wallBoundaryEntityIds?.length)
        .map((record) => ({
          record,
          overlap: record.wallBoundaryEntityIds!.filter((id) => selectedEntityIds.includes(id)).length,
        }))
        .filter(({ overlap }) => overlap > 0)
        .sort((first, second) => second.overlap - first.overlap)[0]?.record;
      const entityIds = priorWallRecord?.wallBoundaryEntityIds || selectedEntityIds;
      const wallBoundaryId = priorWallRecord?.wallBoundaryId || `wall:${entityIds.join('|')}`;
      const existingElement = targetFloor.elements.find((element) =>
        entityIds.length > 0 && element.cadBoundaryEntityIds?.length === entityIds.length &&
        element.cadBoundaryEntityIds.every((id, index) => id === entityIds[index])
      ) || targetFloor.elements.find((element) => element.cadEntityId === input.draft.cadEntityId);
      const elementId = existingElement?.id || `WAL-${Date.now().toString().slice(-6)}`;
      const element: ConstructionElement = {
        ...(existingElement || {} as ConstructionElement),
        id: elementId,
        name: existingElement?.name || `Block Work wall · ${input.draft.cadLayer}`,
        category: 'Wall',
        floorId: targetFloor.id,
        floorName: targetFloor.name,
        cadEntityId: input.draft.cadEntityId,
        cadBoundaryEntityIds: entityIds,
        cadLayer: input.draft.cadLayer,
        drawingId: targetFloor.drawingsByWorkArea?.[activeWorkArea]?.id,
        geometricLength: input.draft.length,
        geometricArea: input.draft.length * input.blockworkEntries[0].totalWallHeight,
        perimeter: input.draft.perimeter,
        siteWidth: input.thickness,
        siteHeight: input.blockworkEntries[0].totalWallHeight,
        siteThickness: input.thickness,
        openingDeductions: existingElement?.openingDeductions || 0,
        cadHighlightGeometry: input.draft.highlightGeometry,
        remarks: input.remarks,
        createdAt: existingElement?.createdAt || now,
        updatedAt: now,
      };
      const workDate = input.workDate;
      const existingStageRecords = currentProject.dprRecords.filter((record) =>
        record.workArea === activeWorkArea && record.floorId === targetFloor.id &&
        record.wallBoundaryId === wallBoundaryId && record.blockworkProgress
      );
      const lowerBuiltBefore = existingStageRecords
        .filter((record) => record.blockworkProgress?.stage === 'lower')
        .reduce((total, record) => total + (record.blockworkProgress?.height || 0), 0);
      const upperBuiltBefore = existingStageRecords
        .filter((record) => record.blockworkProgress?.stage === 'upper')
        .reduce((total, record) => total + (record.blockworkProgress?.height || 0), 0);
      const newRecords: DPRRecord[] = input.blockworkEntries.map((progress, index) => {
        const quantity = calculateElementQuantity({
          element: { ...element, siteHeight: progress.height },
          activity: 'Brickwork',
          customLength: input.draft.length,
          customWidth: input.thickness,
          customHeight: progress.height,
          customArea: input.draft.length * progress.height,
          customThickness: input.thickness,
          customDeductions: 0,
        });
        const stageLabel = progress.stage === 'lower' ? 'Lower blockwork' : progress.stage === 'sill_band' ? 'Sill band' : 'Upper blockwork';
        const cumulativeHeight = progress.stage === 'lower'
          ? lowerBuiltBefore + progress.height
          : progress.stage === 'upper' ? upperBuiltBefore + progress.height : progress.height;
        const targetHeight = progress.stage === 'upper'
          ? Math.max(0, progress.totalWallHeight - progress.lowerWallHeight - progress.sillBandThickness)
          : progress.lowerWallHeight;
        const status: DPRRecord['status'] = progress.stage === 'sill_band' || cumulativeHeight >= targetHeight - 0.001
          ? 'Completed'
          : 'In Progress';
        return {
          slNo: activeWorkAreaRecords.length + index + 1,
          id: `dpr_${Date.now()}_${index}`,
          workArea: activeWorkArea,
          date: workDate,
          projectId: currentProject.id,
          projectName: currentProject.name,
          floorId: targetFloor.id,
          floorName: targetFloor.name,
          elementId,
          elementName: `${element.name} · ${stageLabel}`,
          wallBoundaryId,
          wallBoundaryEntityIds: entityIds,
          activity: 'Brickwork',
          quantity: quantity.quantity,
          unit: quantity.unit,
          calculatedFromCad: true,
          remarks: input.remarks || `${stageLabel}: ${progress.height.toFixed(2)} m vertical progress · ${quantity.formulaDescription}`,
          status,
          engineerName: currentUser?.name || currentProject.siteEngineer,
          subcontractorName: input.subcontractorName,
          blockworkProgress: progress,
        };
      });
      const updatedElements = existingElement
        ? targetFloor.elements.map((item) => item.id === existingElement.id ? element : item)
        : [...targetFloor.elements, element];
      const updatedFloors = activeWorkAreaFloors.map((floor) =>
        floor.id === targetFloor.id ? { ...floor, elements: updatedElements } : floor
      );
      const updatedProjects = projects.map((project) => project.id === currentProject.id
        ? { ...setWorkAreaFloors(project, activeWorkArea, updatedFloors), dprRecords: [...newRecords, ...project.dprRecords] }
        : project
      );
      saveTakeoffState(updatedProjects, currentProject.id, targetFloor.id, [element], newRecords);
      setActiveFloorId(targetFloor.id);
      sessionStorage.setItem(`dpr_active_floor_${currentProject.id}_${activeWorkArea}`, targetFloor.id);
      sessionStorage.setItem(`dpr_active_floor_name_${currentProject.id}_${activeWorkArea}`, targetFloor.name);
      setActiveView('cad');
      setCadTakeoffDraft(null);
      return;
    }
    const elementId = `${input.draft.mode === 'wall' ? 'WAL' : 'FLR'}-${Date.now().toString().slice(-6)}`;
    const boundaryIds = input.draft.wallBoundaryEntityIds?.length
      ? input.draft.wallBoundaryEntityIds
      : input.draft.cadEntityId ? [input.draft.cadEntityId] : [];
    const wallBoundaryId = boundaryIds.length > 0 ? `wall:${[...boundaryIds].sort().join('|')}` : undefined;
    const targetDrawingId = targetFloor.drawingsByWorkArea?.[activeWorkArea]?.id
      || Object.values(targetFloor.drawingsByWorkArea || {})[0]?.id;

    const element: ConstructionElement = {
      id: elementId,
      name: input.activity === 'Brickwork' ? `Block Work wall · ${input.draft.cadLayer}` : `${input.activity} takeoff`,
      category: input.draft.rccCategory || (input.draft.mode === 'wall' ? 'Wall' : 'Slab'),
      floorId: targetFloor.id,
      floorName: targetFloor.name,
      cadEntityId: input.draft.cadEntityId,
      cadBoundaryEntityIds: boundaryIds.length > 0 ? boundaryIds : undefined,
      cadLayer: input.draft.cadLayer,
      drawingId: targetDrawingId,
      geometricLength: input.draft.length,
      geometricArea: input.draft.area,
      perimeter: input.draft.perimeter,
      siteWidth: input.thickness,
      siteHeight: input.depth,
      siteThickness: input.thickness,
      openingDeductions: 0,
      cadHighlightGeometry: input.draft.highlightGeometry,
      remarks: input.remarks,
      createdAt: now,
      updatedAt: now,
    };
    const result = calculateElementQuantity({
      element,
      activity: input.activity,
      customLength: input.draft.length,
      customWidth: input.thickness,
      customHeight: input.depth,
      customArea: input.draft.area,
      customThickness: input.thickness,
      customDeductions: 0,
    });
    const record: DPRRecord = {
      slNo: activeWorkAreaRecords.length + 1,
      id: `dpr_${Date.now()}`,
      workArea: activeWorkArea,
      date: input.workDate,
      projectId: currentProject.id,
      projectName: currentProject.name,
      floorId: targetFloor.id,
      floorName: targetFloor.name,
      elementId,
      elementName: element.name,
      wallBoundaryId,
      wallBoundaryEntityIds: boundaryIds.length > 0 ? boundaryIds : undefined,
      activity: input.activity,
      quantity: result.quantity,
      unit: result.unit,
      calculatedFromCad: true,
      remarks: input.remarks || `${result.formula} · ${result.formulaDescription}`,
      status: 'Completed',
      engineerName: currentUser?.name || currentProject.siteEngineer,
      subcontractorName: input.subcontractorName,
    };
    const updatedFloors = activeWorkAreaFloors.map((floor) =>
      floor.id === targetFloor.id ? { ...floor, elements: [...floor.elements, element] } : floor
    );
    const updatedProjects = projects.map((project) =>
      project.id === currentProject.id
        ? { ...setWorkAreaFloors(project, activeWorkArea, updatedFloors), dprRecords: [record, ...project.dprRecords] }
        : project
    );
    saveTakeoffState(updatedProjects, currentProject.id, targetFloor.id, [element], [record]);
    setActiveFloorId(targetFloor.id);
    sessionStorage.setItem(`dpr_active_floor_${currentProject.id}_${activeWorkArea}`, targetFloor.id);
    sessionStorage.setItem(`dpr_active_floor_name_${currentProject.id}_${activeWorkArea}`, targetFloor.name);
    setActiveView('cad');
    setCadTakeoffDraft(null);
  };

  // Update DPR Records
  const handleUpdateDprRecords = (updatedRecords: DPRRecord[]) => {
    if (!currentProject) return;
    const recordsFromOtherWorkAreas = currentProject.dprRecords.filter(
      (record) => record.workArea !== activeWorkArea
    );
    const dprRecords = [
      ...updatedRecords.map((record) => ({ ...record, workArea: activeWorkArea })),
      ...recordsFromOtherWorkAreas,
    ];
    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, dprRecords } : p
    );
    updateProjectsState(updatedProjects);
  };

  // Quick PDF Export
  const handleHeaderExportPdf = async () => {
    if (!currentProject) return;
    const { generateDprPdf } = await import('./utils/pdfExport');
    generateDprPdf({
      project: { ...currentProject, dprRecords: activeWorkAreaRecords },
      records: activeWorkAreaRecords,
    });
  };

  const handleMountViewportApi = useCallback((api: CadViewportApi) => {
    viewportApiRef.current = api;
  }, []);

  const handleChooseConcreteFromDrawing = (
    category: string,
    elementCategory: ConstructionElement['category'],
    mode: 'wall' | 'area'
  ) => {
    setActiveWorkArea('rcc');
    setRccTakeoffPreset({ category, elementCategory, mode });
    setSelectedEntity(null);
    setSelectedWallBoundary([]);
    setCadTakeoffDraft(null);
    setActiveView('cad');
  };

  // Rectification & Quality Snagging Handlers
  const handleNavigateToCadForRectification = (activity: string, floorId?: string) => {
    setRectificationTargetActivity(activity);
    setRectificationDraft(null);
    // Auto-trigger the takeoff mode picker so the engineer picks wall points
    setRectificationTakeoffMode('wall_takeoff');
    if (floorId) {
      setActiveFloorId(floorId);
    }
    setSelectedEntity(null);
    setSelectedWallBoundary([]);
    setCadTakeoffDraft(null);
    setActiveView('cad');
  };

  const handleCancelRectificationMode = () => {
    setRectificationTargetActivity(null);
    setRectificationDraft(null);
    setRectificationTakeoffMode(null);
  };

  const handleRaiseTicket = (ticketInput: Omit<RectificationTicket, 'id' | 'raisedAt' | 'status'>) => {
    if (!currentProject) return;
    const existingTickets = currentProject.rectificationTickets || [];
    const newId = `TKT-${1001 + existingTickets.length}`;
    // Merge in the takeoff draft geometry if present (overwrites any entity-based fields)
    const draftFields = rectificationDraft
      ? {
          cadEntityId: rectificationDraft.cadEntityId ?? ticketInput.cadEntityId,
          wallBoundaryEntityIds: rectificationDraft.wallBoundaryEntityIds ?? ticketInput.wallBoundaryEntityIds,
          cadHighlightGeometry: rectificationDraft.highlightGeometry ?? ticketInput.cadHighlightGeometry,
        }
      : {};
    const newTicket: RectificationTicket = {
      ...ticketInput,
      ...draftFields,
      id: newId,
      projectId: currentProject.id,
      raisedBy: currentUser ? `${currentUser.name} (${currentUser.role})` : (ticketInput.raisedBy || 'Site Engineer'),
      raisedAt: new Date().toISOString(),
      status: 'Open',
    };
    const updatedTickets = [newTicket, ...existingTickets];
    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, rectificationTickets: updatedTickets } : p
    );
    updateProjectsState(updatedProjects);
    setIsRaiseTicketModalOpen(false);
    setRectificationDraft(null);
    setRectificationTargetActivity(null);
    setRectificationTakeoffMode(null);
  };

  const handleUpdateTickets = (updatedTickets: RectificationTicket[]) => {
    if (!currentProject) return;
    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? { ...p, rectificationTickets: updatedTickets } : p
    );
    updateProjectsState(updatedProjects);
  };

  const handleViewTicketOnCad = (ticket: RectificationTicket) => {
    if (ticket.floorId) {
      setActiveFloorId(ticket.floorId);
    }
    if (activeDrawing && ticket.cadEntityId) {
      const match = activeDrawing.entities.find((e) => e.id === ticket.cadEntityId);
      if (match) setSelectedEntity(match);
    }
    setActiveView('cad');
  };

  if (isLoginModalOpen || !currentUser) {
    return (
      <LoginModal
        isOpen
        onSuccess={handleLoginSuccess}
        onCancel={() => setIsLoginModalOpen(false)}
        canClose={!!currentUser}
      />
    );
  }

  if (!currentProject) {
    return (
      <>
        <WorkspaceSetupModal
          isOpen={isWorkspaceSetupOpen}
          initialMode={workspaceSetupMode}
          currentUserName={currentUser.name}
          currentUsername={currentUser.username}
          onSwitchAccount={handleLogout}
          onCreateProject={handleCreateWorkspaceProject}
          onJoinProject={handleJoinWorkspaceProject}
        />
        <div className="h-[100dvh] w-screen flex items-center justify-center bg-neutral-950 text-neutral-300 px-6 text-center">
        <div className="flex flex-col items-center gap-3">
          <span className="w-8 h-8 border-2 border-cyan-400 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs font-medium">Loading project workspace...</span>
          </div>
        </div>
      </>
    );
  }

  const activeWorkAreaProject: Project = {
    ...currentProject,
    floors: activeWorkAreaFloors,
    dprRecords: activeWorkAreaRecords,
  };

  return (
    <div className="app-shell flex flex-col h-[100dvh] w-full min-w-0 max-w-full overflow-hidden bg-neutral-950 font-sans text-neutral-100 antialiased">
      <div className="flex items-center justify-between border-b border-neutral-800 bg-neutral-950/80 px-3 sm:px-4 py-2 shrink-0 z-30">
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setIsMobileMenuOpen((prev) => !prev)}
            className="lg:hidden flex h-10 w-10 -ml-1 items-center justify-center text-neutral-300 hover:text-white rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Toggle Navigation Menu"
            aria-label="Toggle navigation menu"
            aria-expanded={isMobileMenuOpen}
          >
            <Menu className="w-5 h-5 text-cyan-400" />
          </button>
          <span className="text-[11px] font-mono font-bold tracking-wider text-neutral-300 hidden sm:inline shrink-0">PATIL CONSTRUCTION</span>
          <span className="text-neutral-600 hidden sm:inline">·</span>
          <span className="text-[11px] text-cyan-400 font-medium truncate max-w-[120px] xs:max-w-[160px] sm:max-w-xs">{currentProject.name}</span>
          <span className="text-neutral-600 hidden md:inline">·</span>

          {/* Desktop Live Sync Badge */}
          <div className="relative group hidden lg:block">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-mono cursor-pointer transition-colors ${
                isLiveSyncConnected
                  ? 'bg-emerald-950/70 border-emerald-800/80 text-emerald-300'
                  : 'bg-neutral-900 border-neutral-800 text-neutral-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isLiveSyncConnected ? 'bg-emerald-400 animate-pulse' : 'bg-neutral-500'
                }`}
              />
              <span>Live Sync</span>
              <span className="text-neutral-500">·</span>
              <span className="text-neutral-200 font-semibold">{onlineEngineersCount} Online</span>
            </span>

            {/* Hover Tooltip with active engineers */}
            {onlineEngineers.length > 0 && (
              <div className="absolute left-0 mt-1 hidden group-hover:block z-50 w-60 p-2.5 rounded-lg bg-neutral-900 border border-neutral-700 shadow-xl text-[11px] text-neutral-200 animate-fadeIn pointer-events-none">
                <div className="text-[10px] uppercase font-bold text-neutral-400 border-b border-neutral-800 pb-1 mb-1.5 flex items-center gap-1.5">
                  <Users className="w-3 h-3 text-emerald-400" />
                  <span>Online Engineers ({onlineEngineers.length})</span>
                </div>
                <div className="space-y-1">
                  {onlineEngineers.map((eng, idx) => (
                    <div key={idx} className="flex items-center justify-between text-neutral-300">
                      <span className="truncate">{eng.name}</span>
                      <span className="text-[10px] text-neutral-500 font-mono">{eng.role || 'Engineer'}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Mobile Live Sync Pill */}
          <div className="relative group lg:hidden shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[9px] font-mono ${
                isLiveSyncConnected
                  ? 'bg-emerald-950/70 border-emerald-800/80 text-emerald-300'
                  : 'bg-neutral-900 border-neutral-800 text-neutral-400'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isLiveSyncConnected ? 'bg-emerald-400 animate-pulse' : 'bg-neutral-500'
                }`}
              />
              <span>{onlineEngineersCount}</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          {currentProject.ownerUserId === currentUser?.id &&
            (currentProject.members?.filter((m) => m.status === 'pending').length || 0) > 0 && (
              <button
                type="button"
                onClick={() => setActiveView('projects')}
                title="Review pending project join requests"
                className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/50 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500/25 animate-pulse"
              >
                <Bell className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {currentProject.members!.filter((m) => m.status === 'pending').length} Join Request
                  {currentProject.members!.filter((m) => m.status === 'pending').length > 1 ? 's' : ''}
                </span>
              </button>
            )}
          <button
            type="button"
            onClick={() => {
              setWorkspaceSetupMode('join');
              setIsWorkspaceSetupOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2 sm:px-3 py-1.5 text-xs font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20"
          >
            <KeyRound className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Join Project</span>
          </button>
          <UserProfileWidget
            currentUser={currentUser}
            onOpenLogin={() => setIsLoginModalOpen(true)}
            onLogout={handleLogout}
          />
          <button
            type="button"
            onClick={() => setIsSharedFolderModalOpen(true)}
            className="inline-flex items-center gap-1.5 sm:gap-2 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-2 sm:px-3 py-1.5 text-xs font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20"
          >
            <FolderOpen className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Shared Folder</span>
          </button>
        </div>
      </div>

      {/* Real-Time Live Sync Notification Toast */}
      {liveSyncNotification && (
        <div className="fixed top-12 right-4 sm:right-6 z-50 flex items-center gap-2.5 px-3 sm:px-4 py-2 sm:py-2.5 rounded-lg bg-gradient-to-r from-emerald-950 via-neutral-900 to-neutral-900 border border-emerald-500/60 text-emerald-200 text-xs shadow-2xl shadow-emerald-950/80 animate-fadeIn max-w-[90vw]">
          <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-ping shrink-0" />
          <span className="font-semibold truncate">{liveSyncNotification.message}</span>
          <span className="text-[10px] text-emerald-400/80 font-mono ml-2 border-l border-emerald-800/80 pl-2 shrink-0">
            {liveSyncNotification.timestamp}
          </span>
        </div>
      )}

      {/* Main Workspace Frame */}
      <div className="flex flex-1 overflow-hidden relative min-w-0">
        {/* Mobile Sidebar Backdrop Overlay */}
        {isMobileMenuOpen && (
          <div
            className="fixed inset-0 z-40 bg-black/75 backdrop-blur-xs lg:hidden animate-fadeIn"
            onClick={() => setIsMobileMenuOpen(false)}
          />
        )}

        {/* Sidebar Drawer on Mobile / Docked on Desktop */}
        <div
          className={`fixed lg:relative inset-y-0 left-0 z-50 lg:z-20 transition-transform duration-200 ease-out shadow-2xl lg:shadow-none ${
            isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
          } ${activeView === 'cad' ? (isNavigationPanelVisible ? 'lg:translate-x-0' : 'lg:-translate-x-full lg:absolute lg:z-40') : ''}`}
        >
          <Sidebar
            activeView={activeView}
            onNavigate={(view) => {
              setActiveView(view);
              setIsMobileMenuOpen(false);
            }}
            activeWorkArea={activeWorkArea}
            onNavigateToWorkArea={(wa, v) => {
              handleNavigateToWorkArea(wa, v);
              setIsMobileMenuOpen(false);
            }}
            project={activeWorkAreaProject}
            onOpenDwgGuide={() => {
              setIsDwgGuideOpen(true);
              setIsMobileMenuOpen(false);
            }}
            onOpenSharedFolder={() => {
              setIsSharedFolderModalOpen(true);
              setIsMobileMenuOpen(false);
            }}
            onCloseMobile={() => setIsMobileMenuOpen(false)}
          />
        </div>

        {/* Dynamic Viewport Area */}
        <main className="flex-1 flex flex-col h-full overflow-hidden relative min-w-0">
          {activeView === 'dashboard' && (
            <DashboardView
              project={{ ...currentProject, floors: activeWorkAreaFloors }}
              allProjectsCount={projects.length}
              activeWorkArea={activeWorkArea}
              onNavigate={setActiveView}
              onSelectFloor={(flrId) => {
                setActiveFloorId(flrId);
                setActiveView('cad');
              }}
            />
          )}

          {activeView === 'cad' && (
            <div className="flex-1 flex flex-col h-full overflow-hidden">
              {/* Option Bar above CAD Viewport */}
              <div className="flex flex-wrap items-center justify-between border-b border-neutral-800 bg-neutral-900/95 px-3 py-1.5 gap-2 shrink-0 z-20">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCadViewportMode('completed_takeoff')}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      cadViewportMode === 'completed_takeoff'
                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 shadow-sm'
                        : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/80 border border-transparent'
                    }`}
                  >
                    <Compass className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Completed work takeoff</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCadViewportMode('wip_viewport')}
                    className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      cadViewportMode === 'wip_viewport'
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 shadow-sm'
                        : 'text-neutral-400 hover:text-neutral-200 hover:bg-neutral-800/80 border border-transparent'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5 text-rose-400" />
                    <span>Work in Progress Viewport</span>
                    {activeFloorWipCount > 0 && (
                      <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-rose-500/30 text-rose-300 font-bold border border-rose-500/50">
                        {activeFloorWipCount}
                      </span>
                    )}
                  </button>
                </div>

                {/* In WIP mode, show the activities selection and guide */}
                {cadViewportMode === 'wip_viewport' && (
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="text-[11px] text-rose-300/80 font-medium">Activity:</span>
                    <div className="flex items-center gap-1 overflow-x-auto max-w-[50vw] sm:max-w-none py-0.5">
                      {WIP_ACTIVITY_OPTIONS.map((act) => (
                        <button
                          key={act.value}
                          type="button"
                          onClick={() => setSelectedWipActivity(act.value)}
                          className={`px-2 py-1 rounded text-[11px] font-medium transition-all shrink-0 cursor-pointer ${
                            selectedWipActivity === act.value
                              ? 'bg-rose-600 text-white shadow-xs font-bold'
                              : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                          }`}
                        >
                          {act.label}
                        </button>
                      ))}
                    </div>
                    <span className="text-[10px] text-neutral-400 italic hidden md:inline">
                      👉 Tap drawing to place pointer · Expires after 12 hours
                    </span>
                    {(currentProject?.wipMarkers?.length || 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => handleUpdateWipMarkers([])}
                        className="flex items-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-300 transition-colors hover:bg-rose-500/20 hover:text-rose-200"
                        title="Remove every WIP marker from this project"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove all markers</span>
                      </button>
                    )}
                  </div>
                )}

                {cadViewportMode === 'completed_takeoff' && (
                  <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                    {activeFloorWipCount > 0 ? (
                      <span className="flex items-center gap-1.5 text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded text-[11px]">
                        <MapPin className="w-3 h-3 text-amber-400" />
                        <span>{activeFloorWipCount} active WIP reminder pin(s) · Auto turns off within 5000mm takeoff</span>
                      </span>
                    ) : (
                      <span className="text-neutral-500 text-[11px]">Clean drawing · Ready for takeoff</span>
                    )}
                  </div>
                )}
              </div>

              <div className="flex-1 flex h-full overflow-hidden">
                {/* CAD Layers Panel (Toggleable) */}
                {isLayersPanelVisible && activeDrawing && (
                  <CadLayersPanel
                    layers={activeDrawing.layers}
                    onToggleLayer={handleToggleLayer}
                    onToggleAllLayers={handleToggleAllLayers}
                    onUpdateLayerColor={handleUpdateLayerColor}
                    onAutoColorizeAllLayers={handleAutoColorizeAllLayers}
                    selectedLayer={selectedLayer}
                    onSelectLayer={setSelectedLayer}
                    onZoomToLayer={(layerName: string) => viewportApiRef.current?.zoomToLayer(layerName)}
                    onIsolateLayer={(layerName: string) => viewportApiRef.current?.isolateLayer(layerName)}
                  />
                )}

                {/* Central Interactive CAD Canvas */}
                <CadViewport
                  drawing={activeDrawing}
                  workArea={activeWorkArea}
                  floorId={activeFloor?.id || ''}
                  floors={activeWorkAreaFloors.slice().sort((a, b) => a.levelNumber - b.levelNumber)}
                  onSelectFloor={(floorId) => {
                    setActiveFloorId(floorId);
                    setSelectedEntity(null);
                    setSelectedWallBoundary([]);
                    setCadTakeoffDraft(null);
                  }}
                  completedElements={completedCadElements}
                  wallBoundaryHighlights={wallBoundaryHighlights}
                  blockedWallEntityIdsByActivity={loggedWallEntityIdsByActivity}
                  selectedWallBoundary={selectedWallBoundary}
                  pendingTakeoff={cadTakeoffDraft}
                  isLayersPanelVisible={isLayersPanelVisible}
                  onToggleLayersPanel={() => setIsLayersPanelVisible((visible) => !visible)}
                  isNavigationPanelVisible={isNavigationPanelVisible}
                  onToggleNavigationPanel={() => setIsNavigationPanelVisible((visible) => !visible)}
                  selectedEntity={selectedEntity}
                  onSelectEntity={setSelectedEntity}
                  onSelectWallBoundary={setSelectedWallBoundary}
                  onUpdateDrawing={handleUpdateDrawing}
                  onDeleteEntity={handleDeleteEntity}
                  onOpenClassifyModal={() => {
                    setElementToEdit(null);
                    setIsClassifyModalOpen(true);
                  }}
                  onOpenDwgGuide={() => setIsDwgGuideOpen(true)}
                  onLoadSample={handleLoadSample}
                  onOpenSmartScan={() => setIsSmartScanModalOpen(true)}
                  rccTakeoffPreset={rccTakeoffPreset}
                  onCancelRccTakeoffPreset={() => setRccTakeoffPreset(null)}
                  onTakeoffReady={(draft) => {
                    // If we are in rectification mode, route the takeoff draft to the
                    // RaiseTicketModal instead of the normal CadTakeoffModal
                    if (rectificationTargetActivity) {
                      setRectificationDraft(draft);
                      setRectificationTakeoffMode(null);
                      setIsRaiseTicketModalOpen(true);
                    } else {
                      setCadTakeoffDraft(rccTakeoffPreset
                        ? { ...draft, rccCategory: rccTakeoffPreset.elementCategory, rccLabel: rccTakeoffPreset.category }
                        : draft);
                      setRccTakeoffPreset(null);
                    }
                  }}
                  onMountViewportApi={handleMountViewportApi}
                  rectificationActivity={rectificationTargetActivity}
                  onCancelRectificationMode={handleCancelRectificationMode}
                  onOpenRaiseTicketModal={() => setIsRaiseTicketModalOpen(true)}
                  rectificationTickets={currentProject?.rectificationTickets || []}
                  rectificationTakeoffMode={rectificationTakeoffMode}
                  onClearRectificationTakeoffMode={() => setRectificationTakeoffMode(null)}
                  viewportSubMode={cadViewportMode}
                  onSelectViewportSubMode={setCadViewportMode}
                  wipMarkers={unexpiredProjectWipMarkers}
                  onUpdateWipMarkers={handleUpdateWipMarkers}
                  selectedWipActivity={selectedWipActivity}
                  onSelectWipActivity={setSelectedWipActivity}
                  isRectificationView={Boolean(rectificationTargetActivity)}
                />

              </div>

              {/* Bottom DPR Tray (Collapsible) */}
              <div className="border-t border-neutral-800 bg-neutral-900/90 shrink-0 text-xs">
                <div className="px-4 py-2 flex items-center justify-between border-b border-neutral-800/80 bg-neutral-950">
                  <div className="flex items-center gap-3">
                    <span className="font-semibold text-neutral-300">
                      Floor DPR Records ({activeWorkAreaRecords.filter((r) => r.floorId === activeFloor?.id).length})
                    </span>
                    <span className="text-neutral-500">·</span>
                    <span className="text-neutral-400">
                      Floor: <span className="text-neutral-200">{activeFloor?.name}</span>
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setDprDateFilter(getTodayDateKey());
                        setActiveView('dpr');
                      }}
                      className="px-2 py-1 text-[11px] text-cyan-400 hover:text-cyan-300 font-medium transition-colors"
                    >
                      Full Worksheet →
                    </button>
                    <button
                      onClick={() => setIsBottomTrayExpanded(!isBottomTrayExpanded)}
                      className="p-1 text-neutral-400 hover:text-neutral-200"
                    >
                      {isBottomTrayExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isBottomTrayExpanded && (
                  <div className="max-h-48 overflow-y-auto p-2 bg-neutral-950">
                    <table className="w-full text-left font-mono text-[11px]">
                      <thead className="text-neutral-500 border-b border-neutral-800">
                        <tr>
                          <th className="py-1 px-2">Date</th>
                          <th className="py-1 px-2">Element</th>
                          <th className="py-1 px-2">Activity</th>
                          <th className="py-1 px-2 text-right">Quantity</th>
                          <th className="py-1 px-2">Unit</th>
                          <th className="py-1 px-2">Remarks</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-900">
                        {activeWorkAreaRecords
                          .filter((r) => r.floorId === activeFloor?.id)
                          .slice(0, 5)
                          .map((rec) => (
                            <tr key={rec.id} className="hover:bg-neutral-900/40">
                              <td className="py-1 px-2 text-neutral-400 font-sans">{rec.date}</td>
                              <td className="py-1 px-2 font-semibold text-cyan-400">{rec.elementId}</td>
                              <td className="py-1 px-2 font-sans text-neutral-300">{rec.activity}</td>
                              <td className="py-1 px-2 text-right font-bold text-amber-400 tabular-nums">
                                {rec.quantity.toFixed(2)}
                              </td>
                              <td className="py-1 px-2 text-neutral-400">{rec.unit}</td>
                              <td className="py-1 px-2 font-sans text-neutral-400 truncate max-w-xs">{rec.remarks}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeView === 'calculator' && (
            <QuantityCalculatorView
              project={activeWorkAreaProject}
              workArea={activeWorkArea}
              activeFloorId={activeFloor?.id}
              onAddToDpr={handleAddToDpr}
              onChooseConcreteFromDrawing={handleChooseConcreteFromDrawing}
              onNavigateToDpr={() => {
                setDprDateFilter(getTodayDateKey());
                setActiveView('dpr');
              }}
            />
          )}

          {activeView === 'dpr' && (
            <DprWorksheetView
              project={activeWorkAreaProject}
              workArea={activeWorkArea}
              dateFilter={dprDateFilter}
              onDateFilterChange={setDprDateFilter}
              onUpdateDprRecords={handleUpdateDprRecords}
              onSelectFloor={(flrId) => {
                setActiveFloorId(flrId);
                setActiveView('cad');
              }}
            />
          )}

          {activeView === 'projects' && (
            <ProjectsManagerView
              projects={projects}
              activeProjectId={currentProject.id}
              activeWorkArea={activeWorkArea}
              onSelectActiveProject={handleSelectActiveProject}
              onSaveProjects={updateProjectsState}
              currentUser={currentUser}
              onNavigateToCad={(flrId) => {
                if (flrId) setActiveFloorId(flrId);
                setActiveView('cad');
              }}
            />
          )}

          {activeView === 'reports' && (
            <ReportsView project={activeWorkAreaProject} />
          )}

          {activeView === 'calendar' && (
            <DprCalendarView
              project={activeWorkAreaProject}
              selectedDate={dprDateFilter}
              onSelectDate={(date) => {
                setDprDateFilter(date);
                setActiveView('dpr');
              }}
            />
          )}
          {activeView === 'boq' && (
            <BoqView
              project={currentProject}
              onNavigateToDpr={() => {
                setDprDateFilter(getTodayDateKey());
                setActiveView('dpr');
              }}
              onSaveBoqQuantities={async (boqQuantities) => {
                const nextScopeTotals = getBoqScopeTotals(boqQuantities);
                const updatedProjects = projects.map((project) => {
                  if (project.id !== currentProject.id) return project;

                  return {
                    ...project,
                    boqQuantities,
                    workScopeTotals: {
                      ...project.workScopeTotals,
                      concrete: nextScopeTotals.concrete ?? project.workScopeTotals?.concrete,
                      barsUsed: nextScopeTotals.barsUsed ?? project.workScopeTotals?.barsUsed,
                      brickwork: nextScopeTotals.brickwork ?? project.workScopeTotals?.brickwork,
                      plaster: nextScopeTotals.plaster ?? project.workScopeTotals?.plaster,
                      shuttering: nextScopeTotals.shuttering ?? project.workScopeTotals?.shuttering,
                      flooring: nextScopeTotals.flooring ?? project.workScopeTotals?.flooring,
                    },
                    updatedAt: new Date().toISOString(),
                  };
                });
                return updateProjectsState(updatedProjects);
              }}
            />
          )}
          {activeView === 'extractor' && (
            <div className="flex-1 overflow-y-auto bg-neutral-950 p-6 text-xs">
              <section className="mx-auto max-w-5xl rounded-xl border border-neutral-800 bg-neutral-900/80 p-6 shadow-[0_0_0_1px_rgba(34,211,238,0.08),0_20px_60px_rgba(15,23,42,0.7)]">
                <div className="flex flex-col gap-4 border-b border-neutral-800 pb-5 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.2em] text-cyan-400">OTHERS</p>
                    <h2 className="mt-2 text-2xl font-semibold text-neutral-100">Quantity Extractor</h2>
                  </div>

                  <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-md border border-cyan-500/40 bg-cyan-500/10 px-4 py-2.5 font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20">
                    <FolderOpen className="h-4 w-4" />
                    <span>Open extractor output</span>
                    <input
                      type="file"
                      multiple
                      className="hidden"
                      ref={(element) => element?.setAttribute('webkitdirectory', '')}
                      onChange={handleExtractorFiles}
                      accept=".json,.csv"
                    />
                  </label>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 rounded-md border border-neutral-800 bg-neutral-950/60 px-4 py-3 text-sm">
                  <div>
                    <p className="text-[10px] uppercase tracking-[0.18em] text-neutral-500">Status</p>
                    <p className="mt-1 text-neutral-200">{extractorStatus}</p>
                  </div>
                  {extractorData && (
                    <button
                      type="button"
                      onClick={() => void applyExtractorImportToProject(extractorData)}
                      className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 font-medium text-emerald-300 transition-colors hover:bg-emerald-500/20"
                    >
                      Import into current project
                    </button>
                  )}
                </div>

                {!extractorData ? (
                  <div className="mt-6 rounded border border-dashed border-neutral-700 bg-neutral-950/40 p-8 text-center text-neutral-500">
                    No data loaded yet. Select the extractor output folder to scan for latest_bbs_takeoff.json.
                  </div>
                ) : (
                  <>
                    <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                      {[
                        { label: 'Steel Weight', value: `${(extractorData.totalSteelWeightWithWastageKg ?? extractorData.totalSteelWeightKg ?? 0).toFixed(2)} kg`, tone: 'text-cyan-300' },
                        { label: 'Steel Tonnes', value: `${(extractorData.totalSteelTonnes ?? ((extractorData.totalSteelWeightWithWastageKg ?? extractorData.totalSteelWeightKg ?? 0) / 1000)).toFixed(3)} t`, tone: 'text-amber-300' },
                        { label: 'RCC Volume', value: `${(extractorData.totalRCCVolumeM3 ?? 0).toFixed(2)} m³`, tone: 'text-emerald-300' },
                        { label: 'Shuttering', value: `${(extractorData.totalShutteringAreaM2 ?? 0).toFixed(2)} m²`, tone: 'text-violet-300' },
                      ].map((card) => (
                        <div key={card.label} className="rounded-lg border border-neutral-800 bg-gradient-to-br from-neutral-950 to-neutral-900 p-4 shadow-inner shadow-neutral-950/50">
                          <p className="text-[10px] uppercase tracking-[0.18em] text-neutral-500">{card.label}</p>
                          <p className={`mt-3 text-2xl font-bold font-mono ${card.tone}`}>{card.value}</p>
                        </div>
                      ))}
                    </div>

                    <div className="mt-6 grid gap-4 lg:grid-cols-[1.2fr_0.8fr]">
                      <div className="rounded-lg border border-neutral-800 bg-neutral-950/40 p-4">
                        <p className="text-[10px] uppercase tracking-[0.18em] text-neutral-500">Imported file details</p>
                        <div className="mt-3 space-y-2 text-sm text-neutral-300">
                          <div className="flex justify-between gap-4 border-b border-neutral-800 pb-2"><span>Project</span><span className="font-medium text-neutral-100">{extractorData.projectName || 'StructoBBS project'}</span></div>
                          <div className="flex justify-between gap-4 border-b border-neutral-800 pb-2"><span>Code</span><span className="font-medium text-neutral-100">{extractorData.projectCode || 'N/A'}</span></div>
                          <div className="flex justify-between gap-4 border-b border-neutral-800 pb-2"><span>Exported</span><span className="font-medium text-neutral-100">{extractorData.exportTimestamp ? new Date(extractorData.exportTimestamp).toLocaleString() : 'N/A'}</span></div>
                          <div className="flex justify-between gap-4"><span>PCC</span><span className="font-medium text-neutral-100">{(extractorData.totalPCCVolumeM3 ?? 0).toFixed(2)} m³</span></div>
                        </div>
                      </div>

                      <div className="rounded-lg border border-neutral-800 bg-neutral-950/40 p-4">
                        <p className="text-[10px] uppercase tracking-[0.18em] text-neutral-500">Loaded files</p>
                        <ul className="mt-3 space-y-2">
                          {extractorFiles.map((file, index) => (
                            <li key={`${file.name}-${index}`} className="flex items-center justify-between gap-3 rounded border border-neutral-800 bg-neutral-900 p-2">
                              <span className="truncate font-mono text-[11px] text-neutral-300">{file.name}</span>
                              <span className="text-[10px] uppercase text-neutral-500">{file.type || 'file'}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}

          {activeView === 'rectification' && (
            <RectificationView
              project={currentProject}
              onNavigateToCadForRectification={handleNavigateToCadForRectification}
              onUpdateTickets={handleUpdateTickets}
              onViewTicketOnCad={handleViewTicketOnCad}
            />
          )}

          {(activeView === 'store' || activeView === 'materials') && (
            <StoreView
              project={currentProject}
              receivedBy={currentUser?.name || 'Site Store'}
              initialTab={activeView === 'materials' ? 'receipts' : 'stock'}
              onUpdateProject={(updatedProject) => {
                updateProjectsState(projects.map((project) =>
                  project.id === updatedProject.id ? updatedProject : project
                ));
              }}
            />
          )}

          {activeView === 'drawing-register' && (
            <div className="flex-1 overflow-y-auto bg-neutral-950 p-6 text-xs">
              <section className="mx-auto max-w-4xl rounded-lg border border-neutral-800 bg-neutral-900 p-6">
                <h2 className="text-base font-semibold text-neutral-100">Drawing Register</h2>
                <p className="mt-2 text-neutral-400">
                  This workspace is reserved for tracking project drawings and their revisions.
                </p>
                <p className="mt-1 text-neutral-500">The page is not configured yet.</p>
              </section>
            </div>
          )}
        </main>
      </div>

      <nav className="mobile-bottom-nav lg:hidden grid grid-cols-4 shrink-0 border-t border-neutral-800 bg-neutral-950/95 backdrop-blur-md" aria-label="Main navigation">
        <button
          type="button"
          onClick={() => setActiveView('dashboard')}
          aria-current={activeView === 'dashboard' ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
            activeView === 'dashboard' ? 'text-cyan-300' : 'text-neutral-400'
          }`}
        >
          <LayoutDashboard className="h-5 w-5" />
          <span>Home</span>
        </button>
        <button
          type="button"
          onClick={() => handleNavigateToWorkArea(activeWorkArea, 'cad')}
          aria-current={activeView === 'cad' ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
            activeView === 'cad' ? 'text-cyan-300' : 'text-neutral-400'
          }`}
        >
          <Compass className="h-5 w-5" />
          <span>CAD</span>
        </button>
        <button
          type="button"
          onClick={() => handleNavigateToWorkArea(activeWorkArea, 'dpr')}
          aria-current={activeView === 'dpr' ? 'page' : undefined}
          className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
            activeView === 'dpr' ? 'text-amber-300' : 'text-neutral-400'
          }`}
        >
          <FileSpreadsheet className="h-5 w-5" />
          <span>DPR</span>
        </button>
        <button
          type="button"
          onClick={() => setIsMobileMenuOpen(true)}
          aria-expanded={isMobileMenuOpen}
          className="flex min-h-14 flex-col items-center justify-center gap-1 text-[10px] font-medium text-neutral-400 transition-colors"
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Element Classification Modal */}
      <ElementClassificationModal
        isOpen={isClassifyModalOpen}
        onClose={() => {
          setIsClassifyModalOpen(false);
          setElementToEdit(null);
        }}
        entity={selectedEntity}
        floorId={activeFloor?.id || ''}
        floorName={activeFloor?.name || ''}
        drawingId={activeDrawing?.id}
        drawingUnits={activeDrawing?.units || 'm'}
        unitScaleFactor={activeDrawing?.unitScaleFactor || 1.0}
        existingElement={elementToEdit}
        onSaveElement={handleSaveElement}
        onDeleteElement={handleDeleteElement}
      />

      <CadTakeoffModal
        draft={cadTakeoffDraft}
        floorId={activeFloor?.id || ''}
        floorName={activeFloor?.name || ''}
        drawingId={activeDrawing?.id}
        blockworkHistory={cadTakeoffDraft ? (() => {
          const wallEntityIds = new Set([
            ...(cadTakeoffDraft.wallBoundaryEntityIds || []),
            ...(cadTakeoffDraft.cadEntityId ? [cadTakeoffDraft.cadEntityId] : []),
          ]);
          return currentProject.dprRecords.filter((record) =>
            record.workArea === activeWorkArea && record.floorId === cadTakeoffDraft.floorId &&
            record.activity === 'Brickwork' && record.blockworkProgress &&
            record.wallBoundaryEntityIds?.some((entityId) => wallEntityIds.has(entityId))
          );
        })() : []}
        onClose={() => setCadTakeoffDraft(null)}
        onSave={handleSaveCadTakeoff}
      />

      <SharedFolderModal
        isOpen={isSharedFolderModalOpen}
        onClose={() => setIsSharedFolderModalOpen(false)}
        folderName={sharedFolderName || 'No folder selected'}
        files={sharedFiles}
        summary={sharedFolderSummary}
        onSelectFolder={handleSharedFolderSelection}
      />

      {/* DWG Compatibility & Conversion Help Modal */}
      <DwgConverterHelpModal
        isOpen={isDwgGuideOpen}
        onClose={() => setIsDwgGuideOpen(false)}
        onLoadSample={handleLoadSample}
      />

      {/* Smart Auto-Takeoff Scanner Modal */}
      {activeFloor && (
        <SmartScanModal
          isOpen={isSmartScanModalOpen}
          onClose={() => setIsSmartScanModalOpen(false)}
          drawing={activeDrawing}
          activeFloor={activeFloor}
          onImportElements={handleImportScannedElements}
        />
      )}

      {/* Raise Rectification Ticket Modal */}
      <RaiseTicketModal
        isOpen={isRaiseTicketModalOpen}
        onClose={() => {
          setIsRaiseTicketModalOpen(false);
          setRectificationDraft(null);
          setRectificationTakeoffMode(null);
        }}
        onRaiseTicket={handleRaiseTicket}
        initialActivity={rectificationTargetActivity || 'Block work'}
        selectedFloor={activeFloor}
        selectedEntity={selectedEntity}
        selectedWallBoundary={selectedWallBoundary}
        unitScaleFactor={activeDrawing?.unitScaleFactor || 1}
        draft={rectificationDraft || undefined}
      />

      <WorkspaceSetupModal
        isOpen={isWorkspaceSetupOpen}
        initialMode={workspaceSetupMode}
        currentUserName={currentUser.name}
        currentUsername={currentUser.username}
        onSwitchAccount={handleLogout}
        onClose={() => setIsWorkspaceSetupOpen(false)}
        onCreateProject={handleCreateWorkspaceProject}
        onJoinProject={handleJoinWorkspaceProject}
      />

      {/* Engineer Authentication Modal */}
      <LoginModal
        isOpen={isLoginModalOpen}
        onSuccess={handleLoginSuccess}
        onCancel={() => setIsLoginModalOpen(false)}
        canClose={!!currentUser}
      />
    </div>
  );
}
