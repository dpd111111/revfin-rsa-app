import React, { useState } from 'react';
import { Wrench, Package, Plus, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { LocalInventoryHandlers, MasterPart, MasterTool } from '../types';
import { addMasterPart, addMasterTool } from '../services/inventoryService';
import { AccordionPanel } from './AccordionPanel';

interface InventoryCatalogPanelProps {
  tools: MasterTool[];
  parts: MasterPart[];
  actorName: string;
  actorRole: 'FIELD_MANAGER' | 'OPS_MANAGER';
  isCloudReady?: boolean;
  onNotify?: (type: 'success' | 'error', message: string) => void;
  localHandlers?: LocalInventoryHandlers;
}

export const InventoryCatalogPanel: React.FC<InventoryCatalogPanelProps> = ({
  tools,
  parts,
  actorName,
  actorRole,
  onNotify,
  localHandlers,
}) => {
  const [toolsOpen, setToolsOpen] = useState(true);
  const [partsOpen, setPartsOpen] = useState(true);
  const [newToolName, setNewToolName] = useState('');
  const [newToolCategory, setNewToolCategory] = useState('General');
  const [newPartName, setNewPartName] = useState('');
  const [newPartCategory, setNewPartCategory] = useState('Electrical');
  const [busyTool, setBusyTool] = useState(false);
  const [busyPart, setBusyPart] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(null);

  const handleAddTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newToolName.trim() || busyTool) return;
    setBusyTool(true);
    setToast(null);
    try {
      const res = await (localHandlers?.addTool ?? addMasterTool)({
        name: newToolName,
        category: newToolCategory,
        addedBy: actorName,
        addedByRole: actorRole,
      });
      setToast(res);
      onNotify?.(res.ok ? 'success' : 'error', res.message);
      if (res.ok) setNewToolName('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save tool.';
      setToast({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setBusyTool(false);
    }
  };

  const handleAddPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPartName.trim() || busyPart) return;
    setBusyPart(true);
    setToast(null);
    try {
      const res = await (localHandlers?.addPart ?? addMasterPart)({
        name: newPartName,
        category: newPartCategory,
        addedBy: actorName,
        addedByRole: actorRole,
      });
      setToast(res);
      onNotify?.(res.ok ? 'success' : 'error', res.message);
      if (res.ok) setNewPartName('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save spare part.';
      setToast({ ok: false, message: msg });
      onNotify?.('error', msg);
    } finally {
      setBusyPart(false);
    }
  };

  return (
    <div className="space-y-4">

      {toast && (
        <div
          className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs font-medium ${
            toast.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {toast.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span className="break-words">{toast.message}</span>
          </div>
          <button type="button" onClick={() => setToast(null)} className="underline shrink-0">
            OK
          </button>
        </div>
      )}

      {/* TOOLS CATALOG */}
      <AccordionPanel
        title="Master Tools Catalog (master_tools)"
        subtitle="Shared live with Technicians & Managers"
        countLabel={`${tools.length}`}
        isOpen={toolsOpen}
        onToggle={() => setToolsOpen((v) => !v)}
      >
        <div className="space-y-3.5">
          <form onSubmit={(e) => void handleAddTool(e)} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              disabled={busyTool}
              value={newToolName}
              onChange={(e) => setNewToolName(e.target.value)}
              placeholder="New tool name (e.g. Torque Wrench)"
              className="flex-1 min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
            />
            <select
              disabled={busyTool}
              value={newToolCategory}
              onChange={(e) => setNewToolCategory(e.target.value)}
              className="min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
            >
              <option value="Electrical">Electrical</option>
              <option value="Wrenches">Wrenches</option>
              <option value="Pliers">Pliers</option>
              <option value="Tyre">Tyre</option>
              <option value="Consumables">Consumables</option>
              <option value="General">General</option>
            </select>
            <button
              type="submit"
              disabled={busyTool}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {busyTool ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>+ Add New Tool</span>
            </button>
          </form>

          {tools.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Syncing standard EV tool catalog automatically...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {tools.map((t) => (
                <div
                  key={t.id}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2 text-xs"
                >
                  <Wrench className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{t.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {t.category} · {t.addedBy}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </AccordionPanel>

      {/* SPARE PARTS CATALOG */}
      <AccordionPanel
        title="Master Spare Parts Catalog (master_parts)"
        subtitle="Only Managers can add new spare parts"
        countLabel={`${parts.length}`}
        isOpen={partsOpen}
        onToggle={() => setPartsOpen((v) => !v)}
      >
        <div className="space-y-3.5">
          <form onSubmit={(e) => void handleAddPart(e)} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              required
              disabled={busyPart}
              value={newPartName}
              onChange={(e) => setNewPartName(e.target.value)}
              placeholder="New spare part name (e.g. Motor Relay)"
              className="flex-1 min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
            />
            <select
              disabled={busyPart}
              value={newPartCategory}
              onChange={(e) => setNewPartCategory(e.target.value)}
              className="min-h-[42px] px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs"
            >
              <option value="Electrical">Electrical</option>
              <option value="Powertrain">Powertrain</option>
              <option value="Brakes">Brakes</option>
              <option value="Controls">Controls</option>
              <option value="Lighting">Lighting</option>
              <option value="Chassis">Chassis</option>
            </select>
            <button
              type="submit"
              disabled={busyPart}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {busyPart ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              <span>+ Add New Part</span>
            </button>
          </form>

          {parts.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              Syncing standard EV spare parts catalog automatically...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {parts.map((p) => (
                <div
                  key={p.id}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2 text-xs"
                >
                  <Package className="w-3.5 h-3.5 text-indigo-600 mt-0.5 shrink-0" />
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {p.category} · {p.addedBy}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </AccordionPanel>
    </div>
  );
};
