import React, { useEffect, useState } from 'react';
import { DndContext, useDraggable, useDroppable, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import api from '../api/client';
import { useAuthStore } from '../store/useAuthStore';
import { useToastStore } from '../store/useToastStore';

function LeadCard({ lead, sym }) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `lead-${lead.id}`,
    data: { lead },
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
      className="cursor-grab rounded-lg border border-slate-200 bg-white p-3 shadow-sm hover:border-indigo-300 active:cursor-grabbing"
    >
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-indigo-600">{lead.lead_code}</span>
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">{lead.priority}</span>
      </div>
      <p className="mt-1 text-sm font-semibold text-slate-900">{lead.name}</p>
      <p className="text-xs text-slate-500">{lead.company_name || 'Individual'}</p>
      <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
        <span className="font-semibold text-emerald-700">{sym}{Number(lead.estimated_value || 0).toLocaleString()}</span>
        <span>{lead.assigned_name || 'Unassigned'}</span>
      </div>
    </div>
  );
}

function PipelineColumn({ status, leads, sym }) {
  const { setNodeRef, isOver } = useDroppable({ id: `status-${status.id}` });
  const totalVal = leads.reduce((sum, l) => sum + Number(l.estimated_value || 0), 0);

  return (
    <div
      ref={setNodeRef}
      className={`flex w-72 shrink-0 flex-col rounded-xl border p-3 transition-colors ${
        isOver ? 'border-indigo-400 bg-indigo-50/50' : 'border-slate-200 bg-slate-100/70'
      }`}
    >
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: status.color }} />
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-800">{status.name}</h3>
        </div>
        <span className="rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-slate-600">{leads.length}</span>
      </div>
      <p className="mb-2 text-[11px] font-medium text-slate-500">Value: {sym}{totalVal.toLocaleString()}</p>
      <div className="flex-1 space-y-2.5 min-h-[200px]">
        {leads.map((l) => <LeadCard key={l.id} lead={l} sym={sym} />)}
      </div>
    </div>
  );
}

export default function SalesPipelinePage() {
  const { settings } = useAuthStore();
  const { addToast } = useToastStore();
  const sym = settings?.currency_symbol || '$';
  const [statuses, setStatuses] = useState([]);
  const [leads, setLeads] = useState([]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const load = async () => {
    const [sRes, lRes] = await Promise.all([api.get('/leads/statuses'), api.get('/leads')]);
    setStatuses(sRes.data.statuses || []);
    setLeads(lRes.data.leads || []);
  };

  useEffect(() => { load(); }, []);

  const handleDragEnd = async (event) => {
    const { active, over } = event;
    if (!over) return;
    const leadId = Number(String(active.id).replace('lead-', ''));
    const nextStatusId = Number(String(over.id).replace('status-', ''));
    const lead = leads.find((l) => l.id === leadId);
    if (!lead || lead.status_id === nextStatusId) return;

    setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status_id: nextStatusId } : l)));
    try {
      await api.patch(`/leads/${leadId}/status`, { status_id: nextStatusId });
      addToast('Pipeline stage updated');
    } catch {
      load();
      addToast('Failed to move lead', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Sales Pipeline Kanban</h1>
        <p className="text-sm text-slate-500">Drag and drop leads across stages to update pipeline status.</p>
      </div>
      <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
        <div className="flex gap-4 overflow-x-auto pb-4">
          {statuses.map((st) => (
            <PipelineColumn
              key={st.id}
              status={st}
              sym={sym}
              leads={leads.filter((l) => l.status_id === st.id)}
            />
          ))}
        </div>
      </DndContext>
    </div>
  );
}
