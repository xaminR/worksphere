import React, { useEffect, useState } from 'react';
import { DndContext, useDraggable, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { addDays, format, parseISO, differenceInDays } from 'date-fns';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

function DraggableGanttBar({ task, startOffsetDays, spanDays, colWidth }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `gantt-${task.id}`,
    data: { task },
  });

  const style = {
    left: `${Math.max(0, startOffsetDays * colWidth)}px`,
    width: `${Math.max(colWidth, spanDays * colWidth)}px`,
    transform: transform ? `translate3d(${transform.x}px, 0, 0)` : undefined,
    opacity: isDragging ? 0.75 : 1,
  };

  const color =
    task.status === 'Completed'
      ? 'bg-emerald-500'
      : task.status === 'Blocked'
      ? 'bg-rose-500'
      : 'bg-indigo-600';

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      title={`${task.title} (${task.start_date || '?'} → ${task.due_date || '?'})`}
      className={`absolute top-1.5 flex h-7 cursor-ew-resize items-center rounded-md px-2 text-xs font-medium text-white shadow-sm ${color}`}
    >
      <span className="truncate">{task.title}</span>
    </div>
  );
}

export default function TimelinePage() {
  const { user } = useAuthStore();
  const { addToast } = useToastStore();
  const canSchedule = ['super_admin', 'manager'].includes(user?.role_slug);

  const [projects, setProjects] = useState([]);
  const [selectedProject, setSelectedProject] = useState('');
  const [timeline, setTimeline] = useState(null);
  const [viewMode, setViewMode] = useState('Monthly'); // Daily | Weekly | Monthly | Quarterly

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  useEffect(() => {
    api.get('/projects').then((res) => {
      const list = res.data.projects || [];
      setProjects(list);
      if (list.length) setSelectedProject(String(list[0].id));
    });
  }, []);

  const loadTimeline = async (pid) => {
    if (!pid) return;
    const { data } = await api.get(`/projects/${pid}/timeline`);
    setTimeline(data);
  };

  useEffect(() => {
    if (selectedProject) loadTimeline(selectedProject);
  }, [selectedProject]);

  const colWidth = viewMode === 'Daily' ? 56 : viewMode === 'Weekly' ? 36 : viewMode === 'Monthly' ? 24 : 14;
  const baseDateStr = timeline?.project?.start_date || new Date().toISOString().slice(0, 10);
  const baseDate = parseISO(baseDateStr);
  const totalDays = viewMode === 'Quarterly' ? 90 : 45;
  const days = Array.from({ length: totalDays }, (_, i) => addDays(baseDate, i));

  const handleDragEnd = async (event) => {
    if (!canSchedule) return;
    const { active, delta } = event;
    if (!delta || Math.abs(delta.x) < colWidth / 2) return;

    const shiftDays = Math.round(delta.x / colWidth);
    if (shiftDays === 0) return;

    const taskId = Number(String(active.id).replace('gantt-', ''));
    const task = timeline?.tasks?.find((t) => t.id === taskId);
    if (!task) return;

    const curStart = task.start_date ? parseISO(task.start_date) : baseDate;
    const curEnd = task.due_date ? parseISO(task.due_date) : addDays(curStart, 3);
    const nextStart = format(addDays(curStart, shiftDays), 'yyyy-MM-dd');
    const nextEnd = format(addDays(curEnd, shiftDays), 'yyyy-MM-dd');

    try {
      await api.patch(`/tasks/${taskId}/schedule`, { start_date: nextStart, due_date: nextEnd });
      addToast(`Rescheduled "${task.title}" (${nextStart} → ${nextEnd})`);
      loadTimeline(selectedProject);
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to reschedule', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Project Timeline & Gantt Chart</h1>
          <p className="text-sm text-slate-500">Drag task bars horizontally to reschedule dates in the database.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select value={selectedProject} onChange={(e) => setSelectedProject(e.target.value)} className="input w-64">
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <div className="flex rounded-lg border border-slate-200 bg-white p-0.5">
            {['Daily', 'Weekly', 'Monthly', 'Quarterly'].map((m) => (
              <button
                key={m}
                onClick={() => setViewMode(m)}
                className={`rounded-md px-3 py-1 text-xs font-medium ${viewMode === m ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-50'}`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </div>

      {timeline && (
        <div className="card overflow-x-auto p-4">
          <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
            <div style={{ minWidth: `${260 + totalDays * colWidth}px` }}>
              {/* Header Dates */}
              <div className="flex border-b border-slate-200 pb-2 text-xs font-semibold text-slate-500">
                <div className="w-64 shrink-0 px-2">Task / Deliverable</div>
                <div className="flex">
                  {days.map((d, idx) => (
                    <div key={idx} style={{ width: `${colWidth}px` }} className="shrink-0 text-center text-[10px]">
                      {idx % (viewMode === 'Quarterly' ? 7 : 2) === 0 ? format(d, 'MM/dd') : ''}
                    </div>
                  ))}
                </div>
              </div>

              {/* Task Rows */}
              <div className="divide-y divide-slate-100">
                {timeline.tasks.map((t) => {
                  const sDate = t.start_date ? parseISO(t.start_date) : baseDate;
                  const eDate = t.due_date ? parseISO(t.due_date) : addDays(sDate, 3);
                  const startOffset = differenceInDays(sDate, baseDate);
                  const span = Math.max(1, differenceInDays(eDate, sDate) + 1);
                  return (
                    <div key={t.id} className="flex items-center py-1">
                      <div className="w-64 shrink-0 px-2 pr-4">
                        <p className="truncate text-xs font-semibold text-slate-800">{t.title}</p>
                        <p className="text-[11px] text-slate-400">{t.assigned_name || 'Unassigned'} · {t.status}</p>
                      </div>
                      <div className="relative h-10 flex-1 bg-slate-50/60">
                        <DraggableGanttBar
                          task={t}
                          startOffsetDays={startOffset}
                          spanDays={span}
                          colWidth={colWidth}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </DndContext>

          {/* Milestones */}
          {timeline.milestones?.length > 0 && (
            <div className="mt-6 border-t border-slate-200 pt-4">
              <h3 className="mb-2 text-xs font-bold uppercase text-slate-500">Project Milestones</h3>
              <div className="flex flex-wrap gap-3">
                {timeline.milestones.map((m) => (
                  <div key={m.id} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-semibold text-slate-800">{m.title}</span>
                    <span className="ml-2 text-slate-500">({m.due_date}) · {m.status}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
