import React, { useEffect, useState } from 'react';
import { Upload, Download, CheckCircle, AlertTriangle } from 'lucide-react';
import api from '../api/client';
import { useToastStore } from '../store/useToastStore';

const CRM_FIELDS = [
  { key: 'name', label: 'Lead Name (Required)' },
  { key: 'company_name', label: 'Company Name' },
  { key: 'email', label: 'Email' },
  { key: 'phone', label: 'Phone' },
  { key: 'source', label: 'Source' },
  { key: 'service_interested', label: 'Service Interested In' },
  { key: 'estimated_value', label: 'Estimated Value' },
];

export default function LeadImportExportPage() {
  const { addToast } = useToastStore();
  const [file, setFile] = useState(null);
  const [previewData, setPreviewData] = useState(null);
  const [mapping, setMapping] = useState({});
  const [importResult, setImportResult] = useState(null);
  const [statuses, setStatuses] = useState([]);
  const [exportFilter, setExportFilter] = useState({ format: 'xlsx', status_id: '', source: '' });

  useEffect(() => {
    api.get('/leads/statuses').then((r) => setStatuses(r.data.statuses || []));
  }, []);

  const handlePreview = async (e) => {
    e.preventDefault();
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      const { data } = await api.post('/leads/import/preview', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setPreviewData(data);
      setImportResult(null);
      const autoMap = {};
      CRM_FIELDS.forEach((f) => {
        const match = data.headers.find((h) => h.toLowerCase().includes(f.key.split('_')[0]));
        if (match) autoMap[f.key] = match;
      });
      setMapping(autoMap);
    } catch (err) {
      addToast(err.response?.data?.error || 'Preview failed', 'error');
    }
  };

  const handleConfirmImport = async () => {
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('mapping', JSON.stringify(mapping));
    try {
      const { data } = await api.post('/leads/import', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      setImportResult(data);
      addToast(`Imported ${data.successCount} leads`);
    } catch (err) {
      addToast(err.response?.data?.error || 'Import failed', 'error');
    }
  };

  const handleExport = async () => {
    const params = new URLSearchParams();
    Object.entries(exportFilter).forEach(([k, v]) => { if (v) params.set(k, v); });
    const res = await api.get(`/leads/export?${params.toString()}`, { responseType: 'blob' });
    const url = window.URL.createObjectURL(new Blob([res.data]));
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `worksphere-leads.${exportFilter.format}`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Lead Import & Export</h1>
        <p className="text-sm text-slate-500">Bulk import leads from CSV/XLSX/XLS with column mapping and duplicate checks, or export filtered leads.</p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Import Card */}
        <div className="card p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Import Leads (CSV / XLSX / XLS)</h2>
          <form onSubmit={handlePreview} className="space-y-3">
            <input
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="block w-full text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-4 file:py-2 file:text-sm file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
            />
            <button type="submit" disabled={!file} className="btn-primary">
              <Upload size={16} /> Upload & Preview
            </button>
          </form>

          {previewData && (
            <div className="space-y-4 border-t border-slate-100 pt-4">
              <p className="text-xs font-semibold text-slate-700">Map Spreadsheet Columns ({previewData.totalRows} rows detected)</p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {CRM_FIELDS.map((f) => (
                  <div key={f.key}>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600">{f.label}</label>
                    <select
                      value={mapping[f.key] || ''}
                      onChange={(e) => setMapping({ ...mapping, [f.key]: e.target.value })}
                      className="input py-1.5 text-xs"
                    >
                      <option value="">-- Ignore --</option>
                      {previewData.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                    </select>
                  </div>
                ))}
              </div>
              <button onClick={handleConfirmImport} className="btn-primary w-full">
                Confirm & Import Leads
              </button>
            </div>
          )}

          {importResult && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle size={15} /> {importResult.successCount} Imported
                </span>
                <span className="flex items-center gap-1 font-semibold text-rose-600">
                  <AlertTriangle size={15} /> {importResult.failedCount} Failed / Skipped
                </span>
              </div>
              {importResult.errors?.length > 0 && (
                <div className="max-h-32 overflow-y-auto space-y-1 text-rose-600">
                  {importResult.errors.map((err, idx) => (
                    <p key={idx}>Row {err.row}: {err.error}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Export Card */}
        <div className="card p-6 space-y-4">
          <h2 className="text-base font-semibold text-slate-900">Export Leads</h2>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Format</label>
              <select value={exportFilter.format} onChange={(e) => setExportFilter({ ...exportFilter, format: e.target.value })} className="input">
                <option value="xlsx">Excel (.xlsx)</option>
                <option value="csv">CSV (.csv)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Filter by Status</label>
              <select value={exportFilter.status_id} onChange={(e) => setExportFilter({ ...exportFilter, status_id: e.target.value })} className="input">
                <option value="">All Statuses</option>
                {statuses.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Filter by Source</label>
              <input value={exportFilter.source} onChange={(e) => setExportFilter({ ...exportFilter, source: e.target.value })} placeholder="e.g. LinkedIn, Referral" className="input" />
            </div>
            <button onClick={handleExport} className="btn-secondary w-full">
              <Download size={16} /> Download Export
            </button>
          </div>
        </div>
      </div>

      {previewData?.preview?.length > 0 && (
        <div className="card overflow-x-auto p-4">
          <h3 className="mb-3 text-sm font-semibold">Import Preview (First {previewData.preview.length} rows)</h3>
          <table className="w-full text-left text-xs">
            <thead className="border-b bg-slate-50">
              <tr>
                {previewData.headers.map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y">
              {previewData.preview.slice(0, 10).map((row, idx) => (
                <tr key={idx}>
                  {previewData.headers.map((h) => <td key={h} className="px-3 py-2 text-slate-600">{String(row[h] ?? '')}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
