import React, { useEffect, useState } from 'react';
import { DndContext, useDraggable, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import { Plus, AlertTriangle, MessageSquare } from 'lucide-react';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

const STATUSES = ['To Do', 'In Progress', 'Review', 'Completed', 'Blocked'];

function TaskCard({ task, onOpenComments }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `task-${task.id}`,
  });
  const style = transform
    ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`, opacity: isDragging ? 0.6 : 1 }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className="cursor-grab rounded-lg border border-slate-200 bg-white p-3 shadow-sm hover:border-indigo-300"
    >
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-indigo-600">{task.task_code}</span>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600">{task.priority}</span>
      </div>
      <p className="mt-1 text-sm font-semibold text-slate-900">{task.title}</p>
      <p className="text-xs text-slate-500">{task.project_name}</p>
      {task.hasIncompleteDependency && (
        <div className="mt-2 flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-700">
          <AlertTriangle size={12} /> Prerequisite incomplete
        </div>
      )}
      <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500">
        <span>{task.assigned_name || 'Unassigned'}</span>
        <div className="flex items-center gap-2">
          <span>{task.due_date || ''}</span>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onOpenComments(task)}
            className="text-slate-400 hover:text-indigo-600"
            title="Comments"
          >
            <MessageSquare size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function TaskColumn({ status, tasks, onOpenComments }) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  return (
    <div
      ref={setNodeRef}
      className={`flex w-72 shrink-0 flex-col rounded-xl border p-3 ${
        isOver ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-200 bg-slate-100/70'
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-bold uppercase tracking-wide text-slate-700">{status}</h3>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600">{tasks.length}</span>
      </div>
      <div className="flex-1 space-y-2.5 min-h-[240px]">
        {tasks.map((t) => <TaskCard key={t.id} task={t} onOpenComments={onOpenComments} />)}
      </div>
    </div>
  );
}

export default function TasksPage() {
  const { user } = useAuthStore();
  const { addToast } = useToastStore();
  const canManage = ['super_admin', 'manager'].includes(user?.role_slug);

  const [tasks, setTasks] = useState([]);
  const [projects, setProjects] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [projectFilter, setProjectFilter] = useState('');
  const [mineOnly, setMineOnly] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [commentTask, setCommentTask] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');

  const [form, setForm] = useState({
    project_id: '', title: '', description: '', assigned_to: '',
    start_date: '', due_date: '', priority: 'Medium', estimated_hours: 8,
  });

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const load = async () => {
    const params = new URLSearchParams();
    if (projectFilter) params.set('project_id', projectFilter);
    if (mineOnly) params.set('mine', 'true');
    const [tRes, pRes, uRes] = await Promise.all([
      api.get(`/tasks?${params.toString()}`),
      api.get('/projects'),
      api.get('/users').catch(() => ({ data: { users: [] } })),
    ]);
    setTasks(tRes.data.tasks || []);
    setProjects(pRes.data.projects || []);
    setEmployees((uRes.data.users || []).filter((u) => u.role_slug !== 'client'));
  };

  useEffect(() => { load(); }, [projectFilter, mineOnly]);

  const handleDragEnd = async (event) => {
    const { active, over } = event;
    if (!over) return;
    const taskId = Number(String(active.id).replace('task-', ''));
    const nextStatus = String(over.id);
    const task = tasks.find((t) => t.id === taskId);
    if (!task || task.status === nextStatus) return;

    setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status: nextStatus } : t)));
    try {
      await api.patch(`/tasks/${taskId}/status`, { status: nextStatus });
      addToast(`Moved task to ${nextStatus}`);
    } catch (err) {
      load();
      addToast(err.response?.data?.error || 'Cannot update task', 'error');
    }
  };

  const createTask = async (e) => {
    e.preventDefault();
    try {
      await api.post('/tasks', form);
      addToast('Task created');
      setModalOpen(false);
      load();
    } catch (err) {
      addToast(err.response?.data?.error || 'Failed to create task', 'error');
    }
  };

  const openComments = async (task) => {
    setCommentTask(task);
    const { data } = await api.get(`/tasks/${task.id}/comments`);
    setComments(data.comments || []);
  };

  const sendComment = async (e) => {
    e.preventDefault();
    if (!commentText.trim() || !commentTask) return;
    await api.post(`/tasks/${commentTask.id}/comments`, { comment: commentText });
    setCommentText('');
    openComments(commentTask);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Task Board</h1>
          <p className="text-sm text-slate-500">Drag and drop tasks across workflow stages.</p>
        </div>
        <div className="flex items-center gap-2">
          <select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className="input w-48">
            <option value="">All Projects</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
            <input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} />
            My Tasks
          </label>
          {canManage && (
            <button onClick={() => setModalOpen(true)} className="btn-primary">
              <Plus size={16} /> Add Task
            </button>
          )}
        </div>
      </div>

      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STATUSES.map((st) => (
            <TaskColumn
              key={st}
              status={st}
              tasks={tasks.filter((t) => t.status === st)}
              onOpenComments={openComments}
            />
          ))}
        </div>
      </DndContext>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="mb-4 text-lg font-bold">Create Task</h2>
            <form onSubmit={createTask} className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Project *</label>
                <select required value={form.project_id} onChange={(e) => setForm({ ...form, project_id: e.target.value })} className="input">
                  <option value="">Select Project...</option>
                  {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Task Title *</label>
                <input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="input" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Assign To</label>
                  <select value={form.assigned_to} onChange={(e) => setForm({ ...form, assigned_to: e.target.value })} className="input">
                    <option value="">Unassigned</option>
                    {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Priority</label>
                  <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="input">
                    {['Low', 'Medium', 'High', 'Urgent'].map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Start Date</label>
                  <input type="date" value={form.start_date} onChange={(e) => setForm({ ...form, start_date: e.target.value })} className="input" />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Due Date</label>
                  <input type="date" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} className="input" />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Description</label>
                <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Create Task</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {commentTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">{commentTask.title}</h3>
              <button onClick={() => setCommentTask(null)} className="text-xs text-slate-500">Close</button>
            </div>
            <div className="mb-4 max-h-60 space-y-2 overflow-y-auto">
              {comments.map((c) => (
                <div key={c.id} className="rounded-lg bg-slate-50 p-2.5 text-xs">
                  <p className="font-semibold text-slate-800">{c.user_name}</p>
                  <p className="text-slate-600">{c.comment}</p>
                </div>
              ))}
              {!comments.length && <p className="text-xs text-slate-400">No comments yet.</p>}
            </div>
            <form onSubmit={sendComment} className="flex gap-2">
              <input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Add a comment..." className="input" />
              <button type="submit" className="btn-primary">Post</button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
