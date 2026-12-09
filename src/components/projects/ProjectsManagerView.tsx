import React, { useEffect, useRef, useState } from 'react';
import { Floor, Project, ProjectWorkScopeKey, ProjectWorkScopeTotals, WorkArea } from '../../types/project';
import { User } from '../../types/auth';
import { getStoredAuth } from '../../utils/auth';
import { parseDxfString } from '../../utils/cadParser';
import { SAMPLE_ARCHITECTURAL_DXF, SAMPLE_STRUCTURAL_DXF } from '../../utils/sampleDxfDrawings';
import { getWorkAreaFloors, initializeWorkAreaFloors, setWorkAreaFloors } from '../../utils/workAreaFloors';
import {
  Building2,
  Edit2,
  FolderPlus,
  FileUp,
  Layers,
  Plus,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface ProjectsManagerViewProps {
  projects: Project[];
  activeProjectId: string;
  activeWorkArea: WorkArea;
  onSelectActiveProject: (projectId: string) => void;
  onSaveProjects: (projects: Project[]) => void;
  onNavigateToCad: (floorId?: string) => void;
  currentUser?: User | null;
}

const WORK_AREA_LABELS: Record<WorkArea, string> = {
  rcc: 'RCC',
  finishing: 'Finishing Work',
  electrical: 'Electrical',
  hvac: 'HVAC',
};

const WORK_SCOPE_FIELDS: { key: ProjectWorkScopeKey; label: string; unit: string }[] = [
  { key: 'concrete', label: 'Total Concrete', unit: 'm³' },
  { key: 'barsUsed', label: 'Total Reinforcement Bars', unit: 'kg' },
  { key: 'brickwork', label: 'Total Brickwork', unit: 'm³' },
  { key: 'plaster', label: 'Total Plastering', unit: 'm²' },
  { key: 'shuttering', label: 'Total Shuttering', unit: 'm²' },
  { key: 'flooring', label: 'Total Flooring', unit: 'm²' },
];

const getWorkScopeInputValues = (project?: Project): Record<ProjectWorkScopeKey, string> => ({
  concrete: project?.workScopeTotals?.concrete?.toString() || '',
  barsUsed: project?.workScopeTotals?.barsUsed?.toString() || '',
  brickwork: project?.workScopeTotals?.brickwork?.toString() || '',
  plaster: project?.workScopeTotals?.plaster?.toString() || '',
  shuttering: project?.workScopeTotals?.shuttering?.toString() || '',
  flooring: project?.workScopeTotals?.flooring?.toString() || '',
});

export const ProjectsManagerView: React.FC<ProjectsManagerViewProps> = ({
  projects,
  activeProjectId,
  activeWorkArea,
  onSelectActiveProject,
  onSaveProjects,
  onNavigateToCad,
  currentUser,
}) => {
  const currentProject = projects.find((p) => p.id === activeProjectId) || projects[0];

  // Project Edit state
  const [isEditingProject, setIsEditingProject] = useState(false);
  const [projName, setProjName] = useState(currentProject?.name || '');
  const [projCode, setProjCode] = useState(currentProject?.code || '');
  const [projLocation, setProjLocation] = useState(currentProject?.location || '');
  const [projClient, setProjClient] = useState(currentProject?.client || '');
  const [projContractor, setProjContractor] = useState(currentProject?.contractor || '');
  const [projEngineer, setProjEngineer] = useState(currentProject?.siteEngineer || '');
  const [projManager, setProjManager] = useState(currentProject?.projectManager || '');
  const [startDate, setStartDate] = useState(currentProject?.startDate || '');
  const [targetEndDate, setTargetEndDate] = useState(currentProject?.targetEndDate || '');
  const [workScopeInputs, setWorkScopeInputs] = useState(() => getWorkScopeInputValues(currentProject));
  const [workScopeError, setWorkScopeError] = useState('');

  // New Floor state
  const [isAddingFloor, setIsAddingFloor] = useState(false);
  const [newFloorLevel, setNewFloorLevel] = useState<number>(1);
  const [newFloorDirection, setNewFloorDirection] = useState<'positive' | 'negative' | 'ground'>('positive');
  const [newFloorHeight, setNewFloorHeight] = useState<number>(3.2);
  const [selectedFloorId, setSelectedFloorId] = useState(currentProject ? getWorkAreaFloors(currentProject, activeWorkArea)[0]?.id || '' : '');
  const [isDeleteProjectConfirmOpen, setIsDeleteProjectConfirmOpen] = useState(false);
  const [floorBeingEdited, setFloorBeingEdited] = useState<Floor | null>(null);
  const [editFloorName, setEditFloorName] = useState('');
  const [editFloorLevel, setEditFloorLevel] = useState(0);
  const [editFloorHeight, setEditFloorHeight] = useState(3.2);
  const [floorEditError, setFloorEditError] = useState('');
  const [drawingFileToReplace, setDrawingFileToReplace] = useState<File | null>(null);
  const drawingFileInputRef = useRef<HTMLInputElement>(null);

  // New Project modal state
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [npName, setNpName] = useState('');
  const [npCode, setNpCode] = useState('');
  const [npLocation, setNpLocation] = useState('');
  const [npClient, setNpClient] = useState('');
  const [memberRoles, setMemberRoles] = useState<Record<string, string>>({});

  const currentWorkAreaFloors = currentProject ? getWorkAreaFloors(currentProject, activeWorkArea) : [];
  const orderedFloors = currentWorkAreaFloors.slice().sort((a, b) => a.levelNumber - b.levelNumber);
  const selectedFloor = orderedFloors.find((floor) => floor.id === selectedFloorId) || orderedFloors[0];

  useEffect(() => {
    setWorkScopeInputs(getWorkScopeInputValues(currentProject));
    setWorkScopeError('');
  }, [currentProject?.id, currentProject?.workScopeTotals]);

  useEffect(() => {
    if (!currentProject) return;
    if (!currentWorkAreaFloors.some((floor) => floor.id === selectedFloorId)) {
      setSelectedFloorId(orderedFloors[0]?.id || '');
    }
  }, [currentProject?.id, currentWorkAreaFloors, selectedFloorId]);

  // Handle Project Details Save
  const handleSaveProjectDetails = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProject) return;

    const workScopeTotals: ProjectWorkScopeTotals = {};
    for (const { key } of WORK_SCOPE_FIELDS) {
      const input = workScopeInputs[key].trim();
      if (!input) continue;
      const quantity = Number(input);
      if (!Number.isFinite(quantity) || quantity < 0) {
        setWorkScopeError('Enter a valid non-negative quantity for each full project quantity.');
        return;
      }
      workScopeTotals[key] = quantity;
    }

    setWorkScopeError('');
    const updated = projects.map((p) => {
      if (p.id === currentProject.id) {
        return {
          ...p,
          name: projName,
          code: projCode,
          location: projLocation,
          client: projClient,
          contractor: projContractor,
          siteEngineer: projEngineer,
          projectManager: projManager,
          startDate,
          targetEndDate,
          workScopeTotals,
          updatedAt: new Date().toISOString(),
        };
      }
      return p;
    });

    onSaveProjects(updated);
    setIsEditingProject(false);
  };

  // Handle Add Floor
  const handleAddFloor = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProject) return;

    const newFloor: Floor = {
      id: `flr_${Date.now()}`,
      name: newFloorDirection === 'ground' ? 'Ground Level' : `Level ${newFloorDirection === 'positive' ? '+' : '-'}${Math.abs(newFloorLevel)}`,
      levelNumber: newFloorDirection === 'ground' ? 0 : newFloorDirection === 'positive' ? Math.abs(newFloorLevel) : -Math.abs(newFloorLevel),
      height: Number(newFloorHeight) || 3.0,
      elements: [],
      createdAt: new Date().toISOString(),
    };

    const updatedFloors = [...currentWorkAreaFloors, newFloor];
    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? setWorkAreaFloors(p, activeWorkArea, updatedFloors) : p
    );

    onSaveProjects(updatedProjects);
    setSelectedFloorId(newFloor.id);
    setIsAddingFloor(false);
  };

  const openAddFloor = (direction: 'positive' | 'negative') => {
    if (!currentProject) return;
    const levels = currentWorkAreaFloors.map((floor) => floor.levelNumber);
    const nextLevel = direction === 'positive'
      ? Math.max(0, ...levels) + 1
      : Math.min(0, ...levels) - 1;
    setNewFloorDirection(direction);
    setNewFloorLevel(Math.abs(nextLevel));
    setIsAddingFloor(true);
  };

  const openAddGroundFloor = () => {
    if (!currentProject || currentWorkAreaFloors.some((floor) => floor.levelNumber === 0)) return;
    setNewFloorDirection('ground');
    setNewFloorLevel(0);
    setIsAddingFloor(true);
  };

  const handleDeleteProject = async () => {
    if (!currentProject || projects.length <= 1) return;
    const deletedId = currentProject.id;
    const remainingProjects = projects.filter((project) => project.id !== deletedId);
    onSaveProjects(remainingProjects);
    onSelectActiveProject(remainingProjects[0].id);
    setIsDeleteProjectConfirmOpen(false);
    const stored = getStoredAuth();
    if (stored?.token) {
      fetch(`/api/projects/${deletedId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${stored.token}` },
      }).catch(() => {});
    }
  };

  // Handle Delete Floor
  const handleDeleteFloor = (floorId: string) => {
    if (!currentProject) return;
    if (confirm('Delete this floor and its elements?')) {
      const updatedFloors = currentWorkAreaFloors.filter((f) => f.id !== floorId);
      const updatedProjects = projects.map((p) =>
        p.id === currentProject.id ? setWorkAreaFloors(p, activeWorkArea, updatedFloors) : p
      );
      onSaveProjects(updatedProjects);
    }
  };

  const openEditFloor = (floor: Floor) => {
    setFloorBeingEdited(floor);
    setEditFloorName(floor.name);
    setEditFloorLevel(floor.levelNumber);
    setEditFloorHeight(floor.height);
    setFloorEditError('');
  };

  const handleSaveFloorDetails = (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentProject || !floorBeingEdited) return;
    const levelNumber = Math.trunc(editFloorLevel);
    if (!editFloorName.trim()) {
      setFloorEditError('Enter a floor name.');
      return;
    }
    if (currentWorkAreaFloors.some((floor) => floor.id !== floorBeingEdited.id && floor.levelNumber === levelNumber)) {
      setFloorEditError(`Level ${levelNumber > 0 ? '+' : ''}${levelNumber} is already in this project.`);
      return;
    }

    const updatedFloors = currentWorkAreaFloors.map((floor) =>
      floor.id === floorBeingEdited.id
        ? {
            ...floor,
            name: editFloorName.trim(),
            levelNumber,
            height: Number(editFloorHeight) || 3.0,
            elements: floor.elements.map((element) => ({ ...element, floorName: editFloorName.trim() })),
          }
        : floor
    );
    const updatedRecords = currentProject.dprRecords.map((record) =>
      record.workArea === activeWorkArea && record.floorId === floorBeingEdited.id
        ? { ...record, floorName: editFloorName.trim() }
        : record
    );
    const updatedProjects = projects.map((project) =>
      project.id === currentProject.id
        ? { ...setWorkAreaFloors(project, activeWorkArea, updatedFloors), dprRecords: updatedRecords }
        : project
    );
    onSaveProjects(updatedProjects);
    setFloorBeingEdited(null);
  };

  const handleChooseReplacementDrawing = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.dxf')) {
      alert('Choose a DXF file. Convert DWG files to DXF before replacing the drawing.');
      event.target.value = '';
      return;
    }
    setDrawingFileToReplace(file);
  };

  const handleReplaceDrawing = () => {
    if (!currentProject || !selectedFloor || !drawingFileToReplace) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const drawing = parseDxfString(String(reader.result || ''), drawingFileToReplace.name, currentProject.defaultUnits);
        if (drawing.entities.length === 0) {
          alert('This DXF contains no readable drawing entities. The current drawing was not changed.');
          return;
        }
        const updatedFloors = currentWorkAreaFloors.map((floor) =>
          floor.id === selectedFloor.id
            ? { ...floor, drawingsByWorkArea: { ...floor.drawingsByWorkArea, [activeWorkArea]: drawing } }
            : floor
        );
        const updatedProjects = projects.map((project) =>
          project.id === currentProject.id ? setWorkAreaFloors(project, activeWorkArea, updatedFloors) : project
        );
        onSaveProjects(updatedProjects);
        setDrawingFileToReplace(null);
        if (drawingFileInputRef.current) drawingFileInputRef.current.value = '';
      } catch {
        alert('Could not read this DXF file. The current drawing was not changed.');
      }
    };
    reader.onerror = () => alert('Could not read this DXF file. The current drawing was not changed.');
    reader.readAsText(drawingFileToReplace);
  };

  // Handle Attach Sample DXF to a Floor
  const handleAttachSampleDxf = (floorId: string, type: 'arch' | 'struct') => {
    if (!currentProject) return;
    const dxfString = type === 'arch' ? SAMPLE_ARCHITECTURAL_DXF : SAMPLE_STRUCTURAL_DXF;
    const fileName = type === 'arch' ? 'Floor_Architectural_Plan.dxf' : 'Floor_Structural_Framing.dxf';
    const drawing = parseDxfString(dxfString, fileName, 'm');

    const updatedFloors = currentWorkAreaFloors.map((f) => {
      if (f.id === floorId) {
        return { ...f, drawingsByWorkArea: { ...f.drawingsByWorkArea, [activeWorkArea]: drawing } };
      }
      return f;
    });

    const updatedProjects = projects.map((p) =>
      p.id === currentProject.id ? setWorkAreaFloors(p, activeWorkArea, updatedFloors) : p
    );

    onSaveProjects(updatedProjects);
  };

  // Handle Create New Project
  const handleCreateNewProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!npName.trim()) return;

    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let joinCode = '';
    for (let index = 0; index < 6; index++) joinCode += alphabet[Math.floor(Math.random() * alphabet.length)];

    const newProj: Project = {
      id: `proj_${Date.now()}`,
      name: npName.trim(),
      code: npCode.trim() || `PRJ-${Date.now().toString().slice(-4)}`,
      location: npLocation.trim() || 'Site Area',
      client: npClient.trim() || 'Client Org',
      contractor: 'Main Contractor',
      siteEngineer: 'Site In-Charge',
      projectManager: 'Lead PM',
      startDate: new Date().toISOString().split('T')[0],
      targetEndDate: '2027-12-31',
      status: 'Active',
      defaultUnits: 'm',
      floors: [],
      dprRecords: [],
      joinCode,
      ownerUserId: currentUser?.id,
      members: currentUser ? [{
        userId: currentUser.id,
        name: currentUser.name,
        username: currentUser.username,
        role: 'Project Manager',
        status: 'approved' as const,
        joinedAt: new Date().toISOString(),
      }] : undefined,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    const updated = [initializeWorkAreaFloors(newProj), ...projects];
    onSaveProjects(updated);
    onSelectActiveProject(newProj.id);
    setIsNewProjectModalOpen(false);
    setNpName('');
    setNpCode('');
    setNpLocation('');
    setNpClient('');
  };

  const handleMemberApproval = async (userId: string, status: 'approved' | 'rejected') => {
    const stored = getStoredAuth();
    if (!stored?.token || !currentProject) return;

    const response = await fetch(`/api/projects/${currentProject.id}/members/${userId}/approval`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${stored.token}`,
      },
      body: JSON.stringify({
        status,
        role: memberRoles[userId] || 'Site Engineer',
      }),
    });

    if (response.ok) {
      const result = await response.json();
      if (result.project) {
        const updated = projects.map((project) => project.id === result.project.id ? result.project : project);
        onSaveProjects(updated);
      }
    }
  };

  if (!currentProject) {
    return <div className="p-8 text-neutral-400">Loading projects...</div>;
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-neutral-950 overflow-y-auto text-xs">
      {/* Top Bar */}
      <div className="px-6 py-4 bg-neutral-900 border-b border-neutral-800 flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-cyan-400" />
            <h2 className="text-base font-semibold text-neutral-100">Project & Floor Hierarchy Management</h2>
          </div>
          <p className="text-xs text-neutral-400 mt-0.5">
            Manage {WORK_AREA_LABELS[activeWorkArea]} floor levels and drawings independently from other work areas.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Project Switcher */}
          <select
            value={currentProject.id}
            onChange={(e) => onSelectActiveProject(e.target.value)}
            className="px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-200 text-xs focus:outline-hidden"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.code})
              </option>
            ))}
          </select>

          <button
            onClick={() => setIsNewProjectModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-semibold rounded transition-colors"
          >
            <FolderPlus className="w-4 h-4" />
            <span>New Project</span>
          </button>
          <button
            type="button"
            onClick={() => setIsDeleteProjectConfirmOpen(true)}
            disabled={projects.length <= 1}
            title={projects.length <= 1 ? 'At least one project must remain' : 'Delete current project'}
            className="flex items-center gap-1.5 rounded border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 font-medium text-rose-300 transition-colors hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete Project</span>
          </button>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {currentProject.ownerUserId === currentUser?.id && (
          <div className="rounded-lg border border-cyan-500/30 bg-cyan-500/5 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">Project team access</p>
                <p className="mt-1 text-neutral-400">Share this code with approved project staff.</p>
              </div>
              <div className="rounded-lg border border-cyan-500/40 bg-neutral-950 px-4 py-2 text-center">
                <p className="text-[9px] uppercase text-neutral-500">Join code</p>
                <p className="mt-0.5 font-mono text-lg font-bold tracking-[0.25em] text-cyan-300">{currentProject.joinCode || 'NOT-SET'}</p>
              </div>
            </div>

            {currentProject.members?.some((member) => member.status === 'pending') && (
              <div className="mt-4 space-y-2 border-t border-neutral-800 pt-4">
                <p className="text-[11px] font-semibold text-amber-300">Access requests waiting for approval</p>
                {currentProject.members.filter((member) => member.status === 'pending').map((member) => (
                  <div key={member.userId} className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-800 bg-neutral-950/70 p-3">
                    <div className="min-w-32 flex-1">
                      <p className="font-semibold text-neutral-200">{member.name}</p>
                      <p className="text-[10px] text-neutral-500">@{member.username}</p>
                    </div>
                    <select
                      value={memberRoles[member.userId] || 'Site Engineer'}
                      onChange={(event) => setMemberRoles((current) => ({ ...current, [member.userId]: event.target.value }))}
                      className="rounded border border-neutral-700 bg-neutral-900 px-2 py-2 text-neutral-200"
                    >
                      {['Project Coordinator', 'Project Manager', 'Senior Engineer (RCC & Structures)', 'Senior Engineer (Finishes & Quality)', 'Site Engineer', 'Junior Site Engineer', 'Quality QA/QC Engineer', 'Billing & Quantity Surveyor'].map((role) => (
                        <option key={role} value={role}>{role}</option>
                      ))}
                    </select>
                    <button type="button" onClick={() => handleMemberApproval(member.userId, 'approved')} className="rounded bg-emerald-500 px-3 py-2 font-semibold text-neutral-950">Approve</button>
                    <button type="button" onClick={() => handleMemberApproval(member.userId, 'rejected')} className="rounded border border-rose-500/40 px-3 py-2 text-rose-300">Reject</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {/* Project Details Card */}
        <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="font-semibold uppercase tracking-wider text-[11px] text-neutral-400">
                Project Profile & Metadata
              </span>
              <span className="text-emerald-400 text-xs">· {currentProject.status}</span>
            </div>

            <button
              onClick={() => setIsEditingProject(!isEditingProject)}
              className="flex items-center gap-1.5 px-2.5 py-1 text-xs text-neutral-300 hover:text-white bg-neutral-800 hover:bg-neutral-700 rounded transition-colors"
            >
              <Edit2 className="w-3.5 h-3.5" />
              <span>{isEditingProject ? 'Cancel Editing' : 'Edit Details'}</span>
            </button>
          </div>

          {isEditingProject ? (
            <form onSubmit={handleSaveProjectDetails} className="space-y-4 pt-2">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-neutral-400 mb-1">Project Name</label>
                  <input
                    type="text"
                    required
                    value={projName}
                    onChange={(e) => setProjName(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">Project Code</label>
                  <input
                    type="text"
                    required
                    value={projCode}
                    onChange={(e) => setProjCode(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">Location</label>
                  <input
                    type="text"
                    value={projLocation}
                    onChange={(e) => setProjLocation(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                <div>
                  <label className="block text-neutral-400 mb-1">Client Org</label>
                  <input
                    type="text"
                    value={projClient}
                    onChange={(e) => setProjClient(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">General Contractor</label>
                  <input
                    type="text"
                    value={projContractor}
                    onChange={(e) => setProjContractor(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">Site Engineer</label>
                  <input
                    type="text"
                    value={projEngineer}
                    onChange={(e) => setProjEngineer(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">Project Manager</label>
                  <input
                    type="text"
                    value={projManager}
                    onChange={(e) => setProjManager(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-neutral-400 mb-1">Start Date</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                  />
                </div>
                <div>
                  <label className="block text-neutral-400 mb-1">Target End Date</label>
                  <input
                    type="date"
                    value={targetEndDate}
                    onChange={(e) => setTargetEndDate(e.target.value)}
                    className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                  />
                </div>
              </div>

              <section className="space-y-3 rounded-md border border-neutral-800 bg-neutral-950/60 p-4">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-300">
                    Full Project Work Quantities
                  </h3>
                  <p className="mt-1 text-[11px] text-neutral-500">
                    Enter the total scope for each work type. The dashboard compares DPR quantities completed against these totals.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {WORK_SCOPE_FIELDS.map(({ key, label, unit }) => (
                    <label key={key} className="block text-neutral-400">
                      {label} ({unit})
                      <div className="mt-1 flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={workScopeInputs[key]}
                          onChange={(event) => setWorkScopeInputs((current) => ({
                            ...current,
                            [key]: event.target.value,
                          }))}
                          placeholder="Enter full quantity"
                          className="w-full px-3 py-1.5 bg-neutral-900 border border-neutral-800 rounded text-neutral-100 font-mono"
                        />
                        <span className="font-mono text-neutral-500">{unit}</span>
                      </div>
                    </label>
                  ))}
                </div>
                {workScopeError && <p role="alert" className="text-xs text-rose-400">{workScopeError}</p>}
              </section>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="px-4 py-2 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-semibold rounded text-xs"
                >
                  Save Project Changes
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-neutral-500 block text-[11px]">Project Name & Code</span>
                <span className="font-semibold text-neutral-100">{currentProject.name}</span>
                <span className="font-mono text-cyan-400 block text-[11px]">{currentProject.code}</span>
              </div>
              <div>
                <span className="text-neutral-500 block text-[11px]">Location & Client</span>
                <span className="text-neutral-200 block">{currentProject.location}</span>
                <span className="text-neutral-400 text-[11px]">{currentProject.client}</span>
              </div>
              <div>
                <span className="text-neutral-500 block text-[11px]">Key Personnel</span>
                <span className="text-neutral-200 block">Eng: {currentProject.siteEngineer}</span>
                <span className="text-neutral-400 text-[11px]">PM: {currentProject.projectManager}</span>
              </div>
              <div>
                <span className="text-neutral-500 block text-[11px]">Schedule</span>
                <span className="text-neutral-200 block">Started: {currentProject.startDate}</span>
                <span className="text-neutral-400 text-[11px]">Target: {currentProject.targetEndDate}</span>
              </div>
            </div>
          )}
        </div>

        {/* Floor Hierarchy & CAD Attachments */}
        <div className="p-5 bg-neutral-900 border border-neutral-800 rounded-lg space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-400" />
              <span className="font-semibold uppercase tracking-wider text-[11px] text-neutral-400">
                Floor Levels & CAD Drawing Registry · {WORK_AREA_LABELS[activeWorkArea]} ({currentWorkAreaFloors.length} Floors)
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openAddFloor('negative')}
                className="flex items-center gap-1.5 rounded border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 font-medium text-sky-300 transition-colors hover:bg-sky-500/20"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Negative Floor
              </button>
              <button
                type="button"
                onClick={openAddGroundFloor}
                disabled={currentWorkAreaFloors.some((floor) => floor.levelNumber === 0)}
                className="flex items-center gap-1.5 rounded border border-neutral-700 bg-neutral-800 px-3 py-1.5 font-medium text-neutral-300 transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Ground Level
              </button>
              <button
                type="button"
                onClick={() => openAddFloor('positive')}
                className="flex items-center gap-1.5 rounded border border-cyan-500/30 bg-cyan-500/10 px-3 py-1.5 font-medium text-cyan-300 transition-colors hover:bg-cyan-500/20"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Positive Floor
              </button>
            </div>
          </div>

          {/* Add Floor Form */}
          {isAddingFloor && (
            <form onSubmit={handleAddFloor} className="p-4 bg-neutral-950 border border-neutral-800 rounded-md space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {newFloorDirection !== 'ground' ? <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <label className="block text-neutral-400 mb-1">{newFloorDirection === 'positive' ? 'Positive Floor Number' : 'Negative Floor Number'}</label>
                    <input
                      type="number"
                      min="1"
                      required
                      value={newFloorLevel}
                      onChange={(e) => setNewFloorLevel(Math.max(1, Math.abs(parseInt(e.target.value, 10) || 1)))}
                      className="w-full px-3 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-neutral-100 font-mono"
                    />
                  </div>
                  <span className="pb-2 font-mono text-lg text-cyan-300">{newFloorDirection === 'positive' ? `+${newFloorLevel}` : `-${newFloorLevel}`}</span>
                </div> : <div className="flex items-end pb-2 text-sm font-semibold text-neutral-100">Ground Level (0)</div>}
                <div>
                  <label className="block text-neutral-400 mb-1">Clear Height (m)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={newFloorHeight}
                    onChange={(e) => setNewFloorHeight(parseFloat(e.target.value) || 3.0)}
                    className="w-full px-3 py-1.5 bg-neutral-900 border border-neutral-700 rounded text-neutral-100 font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsAddingFloor(false)}
                  className="px-3 py-1 text-neutral-400 hover:text-neutral-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1 bg-cyan-400 text-neutral-950 font-semibold rounded"
                >
                  Add Floor
                </button>
              </div>
            </form>
          )}

          <div role="tablist" aria-label="Project floors" className="flex max-w-full gap-1 overflow-x-auto border-b border-neutral-800">
            {orderedFloors.map((floor) => {
              const label = floor.levelNumber === 0 ? 'Ground Level' : `${floor.levelNumber > 0 ? '+' : ''}${floor.levelNumber}`;
              const isSelected = selectedFloor?.id === floor.id;
              return (
                <button
                  key={floor.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedFloorId(floor.id)}
                  className={`shrink-0 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${isSelected ? 'border-cyan-400 text-cyan-300' : 'border-transparent text-neutral-400 hover:text-neutral-100'}`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {selectedFloor && (() => {
            const flr = selectedFloor;
            const floorLevelLabel = flr.levelNumber === 0 ? 'Ground Level' : `Level ${flr.levelNumber > 0 ? '+' : ''}${flr.levelNumber}`;
            return (
              <section role="tabpanel" className="space-y-4 rounded-b-md border border-t-0 border-neutral-800 bg-neutral-950 p-4" aria-label={flr.name}>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-neutral-100 text-sm">{flr.name}</span>
                    <span className="font-mono text-neutral-500 text-[11px]">{floorLevelLabel}</span>
                    <span className="text-neutral-600">·</span>
                    <span className="font-mono text-neutral-400 text-[11px]">Height: {flr.height}m</span>
                  </div>

                  <div className="flex items-center gap-3 text-neutral-400 text-[11px]">
                    <span>{flr.elements.length} Identified Construction Elements</span>
                    <span>·</span>
                    {flr.drawingsByWorkArea?.[activeWorkArea] ? (
                      <span className="text-cyan-400 font-mono">
                        Drawing: {flr.drawingsByWorkArea[activeWorkArea].fileName} ({flr.drawingsByWorkArea[activeWorkArea].entities.length} entities)
                      </span>
                    ) : (
                      <span className="text-neutral-500">No CAD drawing attached</span>
                    )}
                  </div>
                </div>

                {/* Floor Actions */}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEditFloor(flr)}
                    className="flex items-center gap-1.5 rounded border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-[11px] text-neutral-300 transition-colors hover:bg-neutral-800"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Edit Floor Details
                  </button>

                  <button
                    type="button"
                    onClick={() => drawingFileInputRef.current?.click()}
                    className="flex items-center gap-1.5 rounded border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] text-cyan-300 transition-colors hover:bg-cyan-500/20"
                  >
                    <FileUp className="h-3.5 w-3.5" />
                    Change Drawing
                  </button>
                  <input
                    ref={drawingFileInputRef}
                    type="file"
                    accept=".dxf"
                    onChange={handleChooseReplacementDrawing}
                    className="hidden"
                  />

                  <button
                    onClick={() => handleAttachSampleDxf(flr.id, 'arch')}
                    title="Attach Architectural Plan DXF"
                    className="px-2.5 py-1 text-[11px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded transition-colors"
                  >
                    Attach Arch DXF
                  </button>

                  <button
                    onClick={() => handleAttachSampleDxf(flr.id, 'struct')}
                    title="Attach Structural Framing DXF"
                    className="px-2.5 py-1 text-[11px] bg-neutral-900 hover:bg-neutral-800 text-neutral-300 border border-neutral-800 rounded transition-colors"
                  >
                    Attach Struct DXF
                  </button>

                  <button
                    onClick={() => onNavigateToCad(flr.id)}
                    className="px-3 py-1 text-xs font-semibold bg-cyan-400 hover:bg-cyan-300 text-neutral-950 rounded transition-colors"
                  >
                    Open in CAD
                  </button>

                  {currentWorkAreaFloors.length > 1 && (
                    <button
                      onClick={() => handleDeleteFloor(flr.id)}
                      className="p-1.5 text-neutral-500 hover:text-rose-400 rounded transition-colors"
                      title="Delete Floor"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </section>
            );
          })()}
        </div>
      </div>

      {floorBeingEdited && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <form onSubmit={handleSaveFloorDetails} className="w-full max-w-md overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl">
            <div className="border-b border-neutral-800 bg-neutral-950 px-5 py-4">
              <h3 className="text-sm font-semibold text-neutral-100">Edit Floor Details</h3>
            </div>
            <div className="space-y-4 p-5 text-xs">
              <label className="block text-neutral-400">Floor name
                <input value={editFloorName} onChange={(event) => setEditFloorName(event.target.value)} required className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 text-neutral-100" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-neutral-400">Level number (negative / 0 / positive)
                  <input type="number" step="1" value={editFloorLevel} onChange={(event) => setEditFloorLevel(Number(event.target.value))} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-neutral-100" />
                </label>
                <label className="block text-neutral-400">Clear height (m)
                  <input type="number" min="0.1" step="0.1" value={editFloorHeight} onChange={(event) => setEditFloorHeight(Number(event.target.value))} className="mt-1 w-full rounded border border-neutral-700 bg-neutral-950 px-3 py-2 font-mono text-neutral-100" />
                </label>
              </div>
              {floorEditError && <p role="alert" className="text-rose-300">{floorEditError}</p>}
              <div className="flex justify-end gap-2 border-t border-neutral-800 pt-3">
                <button type="button" onClick={() => setFloorBeingEdited(null)} className="rounded px-3 py-2 text-neutral-300 hover:bg-neutral-800">Cancel</button>
                <button type="submit" className="rounded bg-cyan-400 px-3 py-2 font-semibold text-neutral-950 hover:bg-cyan-300">Save Floor Details</button>
              </div>
            </div>
          </form>
        </div>
      )}

      {drawingFileToReplace && selectedFloor && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl">
            <div className="border-b border-neutral-800 bg-neutral-950 px-5 py-4">
              <h3 className="text-sm font-semibold text-neutral-100">Replace Floor Drawing?</h3>
            </div>
            <div className="space-y-4 p-5 text-xs text-neutral-300">
              <p>Replace the drawing for <strong className="text-neutral-100">{selectedFloor.name}</strong> with <strong className="text-cyan-300">{drawingFileToReplace.name}</strong>?</p>
              <p className="rounded border border-amber-500/30 bg-amber-500/10 p-3 text-amber-200">The current drawing will be replaced. Saved construction elements and DPR entries will remain, but their measurements may refer to the old drawing. Review them after replacement.</p>
              <div className="flex justify-end gap-2 border-t border-neutral-800 pt-3">
                <button type="button" onClick={() => { setDrawingFileToReplace(null); if (drawingFileInputRef.current) drawingFileInputRef.current.value = ''; }} className="rounded px-3 py-2 text-neutral-300 hover:bg-neutral-800">Cancel</button>
                <button type="button" onClick={handleReplaceDrawing} className="flex items-center gap-1.5 rounded bg-cyan-400 px-3 py-2 font-semibold text-neutral-950 hover:bg-cyan-300"><Upload className="h-3.5 w-3.5" />Replace Drawing</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isDeleteProjectConfirmOpen && currentProject && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-2xl">
            <div className="border-b border-neutral-800 bg-neutral-950 px-5 py-4">
              <h3 className="text-sm font-semibold text-neutral-100">Delete Project?</h3>
            </div>
            <div className="space-y-4 p-5 text-xs text-neutral-300">
              <p>
                Delete <strong className="text-neutral-100">{currentProject.name}</strong> and all its floors, CAD drawings, construction elements, and DPR entries? This cannot be undone.
              </p>
              <div className="flex justify-end gap-2 border-t border-neutral-800 pt-3">
                <button type="button" onClick={() => setIsDeleteProjectConfirmOpen(false)} className="rounded px-3 py-2 text-neutral-300 hover:bg-neutral-800">Cancel</button>
                <button type="button" onClick={handleDeleteProject} className="rounded bg-rose-500 px-3 py-2 font-semibold text-white hover:bg-rose-400">Delete Project</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* New Project Modal */}
      {isNewProjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4">
          <div className="relative w-full max-w-md bg-neutral-900 border border-neutral-700 rounded-lg shadow-2xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-neutral-100">Create New Construction Project</h3>
            <form onSubmit={handleCreateNewProject} className="space-y-3">
              <div>
                <label className="block text-neutral-400 mb-1">Project Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Apex High-Rise Tower C"
                  value={npName}
                  onChange={(e) => setNpName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                />
              </div>
              <div>
                <label className="block text-neutral-400 mb-1">Project Code</label>
                <input
                  type="text"
                  placeholder="e.g. DPR-2026-TWR-C"
                  value={npCode}
                  onChange={(e) => setNpCode(e.target.value)}
                  className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100 font-mono"
                />
              </div>
              <div>
                <label className="block text-neutral-400 mb-1">Location</label>
                <input
                  type="text"
                  placeholder="e.g. Sector 18, Commercial Belt"
                  value={npLocation}
                  onChange={(e) => setNpLocation(e.target.value)}
                  className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                />
              </div>
              <div>
                <label className="block text-neutral-400 mb-1">Client Name</label>
                <input
                  type="text"
                  placeholder="e.g. Horizon Urban Ltd."
                  value={npClient}
                  onChange={(e) => setNpClient(e.target.value)}
                  className="w-full px-3 py-1.5 bg-neutral-950 border border-neutral-800 rounded text-neutral-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setIsNewProjectModalOpen(false)}
                  className="px-3 py-1.5 text-neutral-400 hover:text-neutral-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-cyan-400 hover:bg-cyan-300 text-neutral-950 font-semibold rounded"
                >
                  Create Project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
