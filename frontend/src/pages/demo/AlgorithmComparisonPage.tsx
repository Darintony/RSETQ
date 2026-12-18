import React, { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Play, Plus, Trash2 } from 'lucide-react';
import { Button, Card, SourceBadge, formatDuration } from '../../components/ui/Primitives';
import { useToast } from '../../context/ToastContext';
import { api } from '../../services/api';

interface CustomJob {
  job_id: string;
  label: string;
  source: 'online' | 'walkin' | 'batch_segment';
  arrival_sec: number;
  pages: number;
  copies: number;
  is_color: boolean;
  is_duplex: boolean;
}

export const AlgorithmComparisonPage: React.FC = () => {
  const { toast } = useToast();

  const [preset, setPreset] = useState<'lunch_rush' | 'starvation_test' | 'batch_vs_walkin' | 'custom'>('starvation_test');
  const [numJobs, setNumJobs] = useState(14);
  const [numPrinters, setNumPrinters] = useState(2);
  const [ppmBw, setPpmBw] = useState(35);
  const [agingFactor, setAgingFactor] = useState(0.5);
  const [maxWaitThreshold, setMaxWaitThreshold] = useState(180);
  const [selectedGanttAlg, setSelectedGanttAlg] = useState<'FCFS' | 'SJF' | 'AGING_SJF'>('AGING_SJF');
  const [customJobs, setCustomJobs] = useState<CustomJob[]>([
    { job_id: 'J01', label: 'Thesis Report (160p)', source: 'online', arrival_sec: 0, pages: 160, copies: 1, is_color: false, is_duplex: true },
    { job_id: 'J02', label: 'Walk-in Form (3p)', source: 'walkin', arrival_sec: 15, pages: 3, copies: 1, is_color: false, is_duplex: false },
    { job_id: 'J03', label: 'Lab Sheet (4p)', source: 'online', arrival_sec: 30, pages: 4, copies: 1, is_color: false, is_duplex: false },
    { job_id: 'J04', label: 'Walk-in ID (2p)', source: 'walkin', arrival_sec: 45, pages: 2, copies: 1, is_color: true, is_duplex: false },
    { job_id: 'J05', label: 'Batch Seg 1 (60p)', source: 'batch_segment', arrival_sec: 60, pages: 60, copies: 1, is_color: false, is_duplex: true },
  ]);
  const [newJob, setNewJob] = useState<CustomJob>({
    job_id: 'J06',
    label: 'Quick Assignment',
    source: 'online',
    arrival_sec: 75,
    pages: 6,
    copies: 1,
    is_color: false,
    is_duplex: false,
  });

  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const runComparison = async () => {
    setLoading(true);
    try {
      const payload: any = {
        preset,
        num_jobs: numJobs,
        seed: 42,
        num_printers: numPrinters,
        ppm_bw: ppmBw,
        ppm_color: 18,
        aging_factor: agingFactor,
        max_wait_threshold_sec: maxWaitThreshold,
      };
      if (preset === 'custom') {
        payload.custom_jobs = customJobs;
      }
      const res = await api.post<any>('/simulation/compare', payload);
      setComparison(res);
    } catch (err: any) {
      toast(err.message || 'Simulation failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void runComparison();
  }, []);

  const results = comparison?.results;
  const chartData = results
    ? [
        {
          metric: 'Avg Wait (s)',
          FCFS: results.FCFS.metrics.avg_wait_sec,
          SJF: results.SJF.metrics.avg_wait_sec,
          'Aging-SJF': results.AGING_SJF.metrics.avg_wait_sec,
        },
        {
          metric: 'Max Wait (s)',
          FCFS: results.FCFS.metrics.max_wait_sec,
          SJF: results.SJF.metrics.max_wait_sec,
          'Aging-SJF': results.AGING_SJF.metrics.max_wait_sec,
        },
        {
          metric: 'P95 Wait (s)',
          FCFS: results.FCFS.metrics.p95_wait_sec,
          SJF: results.SJF.metrics.p95_wait_sec,
          'Aging-SJF': results.AGING_SJF.metrics.p95_wait_sec,
        },
        {
          metric: 'Avg Turnaround (s)',
          FCFS: results.FCFS.metrics.avg_turnaround_sec,
          SJF: results.SJF.metrics.avg_turnaround_sec,
          'Aging-SJF': results.AGING_SJF.metrics.avg_turnaround_sec,
        },
      ]
    : [];

  const activeTimeline: any[] = results ? results[selectedGanttAlg]?.timeline || [] : [];
  const maxEnd = Math.max(1, ...activeTimeline.map((t) => t.end_sec));

  const sourceColor = (src: string) => {
    if (src === 'walkin') return 'bg-purple-600';
    if (src === 'batch_segment') return 'bg-teal-600';
    return 'bg-blue-600';
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-blue-600">
            <Activity className="w-3.5 h-3.5" /> RSETQ Technical Innovation Lab
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
            Queue Scheduling Algorithm Comparison
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Compare FCFS, SJF, and RSETQ&apos;s Aging-Based SJF on identical synthetic campus workloads.
          </p>
        </div>
        <Button onClick={() => void runComparison()} loading={loading}>
          <Play className="w-4 h-4" /> Run Simulation
        </Button>
      </div>

      {/* Formula & Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <Card className="lg:col-span-8 p-5 space-y-4">
          <h2 className="font-bold text-slate-900 text-sm">Workload &amp; Scheduler Configuration</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <label className="col-span-2 sm:col-span-1">
              Scenario Preset
              <select
                value={preset}
                onChange={(e) => setPreset(e.target.value as any)}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 mt-1 bg-white"
              >
                <option value="starvation_test">Starvation Test (180p + small)</option>
                <option value="lunch_rush">Lunch Break Rush</option>
                <option value="batch_vs_walkin">Batch vs Walk-in</option>
                <option value="custom">Custom Jobs</option>
              </select>
            </label>
            <label>
              Jobs Count
              <input
                type="number"
                min={4}
                max={40}
                disabled={preset === 'custom'}
                value={numJobs}
                onChange={(e) => setNumJobs(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 mt-1"
              />
            </label>
            <label>
              Printers
              <input
                type="number"
                min={1}
                max={5}
                value={numPrinters}
                onChange={(e) => setNumPrinters(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 mt-1"
              />
            </label>
            <label>
              B&amp;W Speed (PPM)
              <input
                type="number"
                min={15}
                max={80}
                value={ppmBw}
                onChange={(e) => setPpmBw(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 mt-1"
              />
            </label>
            <label>
              Aging Factor
              <input
                type="number"
                step="0.1"
                min={0.1}
                max={3.0}
                value={agingFactor}
                onChange={(e) => setAgingFactor(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-300 px-2.5 py-2 mt-1"
              />
            </label>
          </div>

          {preset === 'custom' && (
            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex flex-wrap gap-2 items-end text-xs">
                <input
                  type="text"
                  value={newJob.label}
                  onChange={(e) => setNewJob({ ...newJob, label: e.target.value })}
                  placeholder="Job Label"
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5"
                />
                <select
                  value={newJob.source}
                  onChange={(e) => setNewJob({ ...newJob, source: e.target.value as any })}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 bg-white"
                >
                  <option value="online">Online</option>
                  <option value="walkin">Walk-in</option>
                  <option value="batch_segment">Batch</option>
                </select>
                <input
                  type="number"
                  value={newJob.arrival_sec}
                  onChange={(e) => setNewJob({ ...newJob, arrival_sec: Number(e.target.value) })}
                  className="w-20 rounded-lg border border-slate-300 px-2 py-1.5"
                  placeholder="Arr(s)"
                />
                <input
                  type="number"
                  value={newJob.pages}
                  onChange={(e) => setNewJob({ ...newJob, pages: Number(e.target.value) })}
                  className="w-20 rounded-lg border border-slate-300 px-2 py-1.5"
                  placeholder="Pages"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const nextId = `J${String(customJobs.length + 1).padStart(2, '0')}`;
                    setCustomJobs([...customJobs, { ...newJob, job_id: nextId }]);
                  }}
                >
                  <Plus className="w-3.5 h-3.5" /> Add Job
                </Button>
              </div>
              <div className="flex flex-wrap gap-2">
                {customJobs.map((j, idx) => (
                  <span
                    key={j.job_id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-xs"
                  >
                    <strong>{j.job_id}</strong> {j.label} ({j.pages}p @ {j.arrival_sec}s)
                    <button
                      type="button"
                      onClick={() => setCustomJobs(customJobs.filter((_, i) => i !== idx))}
                      className="text-red-500 hover:text-red-700"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card className="lg:col-span-4 p-5 bg-slate-900 text-white border-slate-800 space-y-2.5">
          <p className="text-xs font-bold uppercase text-blue-300">RSETQ Priority Formula</p>
          <p className="font-mono text-xs bg-slate-800 p-3 rounded-xl text-blue-200">
            Score = Est_Duration − (Aging × Wait_Time)
          </p>
          <p className="text-xs text-slate-300 leading-relaxed">
            Lower score prints first. Short jobs finish fast (cutting average wait), while waiting large jobs gain
            priority every second and enter a guaranteed boost band at{' '}
            <strong className="text-white">{maxWaitThreshold}s</strong> so starvation never occurs.
          </p>
          <div className="flex items-center gap-2 pt-1 text-xs">
            <span>Max Wait Safeguard (s):</span>
            <input
              type="number"
              min={30}
              max={900}
              value={maxWaitThreshold}
              onChange={(e) => setMaxWaitThreshold(Number(e.target.value))}
              className="w-20 rounded-lg bg-slate-800 border border-slate-700 px-2 py-1 text-white"
            />
          </div>
        </Card>
      </div>

      {/* Metrics Comparison Table + Chart */}
      {results && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(['FCFS', 'SJF', 'AGING_SJF'] as const).map((alg) => {
              const m = results[alg].metrics;
              return (
                <Card
                  key={alg}
                  className={`p-5 space-y-2 ${alg === 'AGING_SJF' ? 'border-2 border-blue-600 ring-2 ring-blue-100' : ''}`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900">{alg === 'AGING_SJF' ? 'Aging-Based SJF (RSETQ)' : alg}</h3>
                    {alg === 'AGING_SJF' && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-600 text-white">
                        Proposed
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-y-1.5 text-xs pt-1">
                    <span className="text-slate-500">Avg Wait Time:</span>
                    <span className="font-bold text-slate-900">{formatDuration(m.avg_wait_sec)}</span>
                    <span className="text-slate-500">Max Wait Time:</span>
                    <span className="font-bold text-slate-900">{formatDuration(m.max_wait_sec)}</span>
                    <span className="text-slate-500">P95 Wait Time:</span>
                    <span className="font-bold text-slate-900">{formatDuration(m.p95_wait_sec)}</span>
                    <span className="text-slate-500">Avg Turnaround:</span>
                    <span className="font-bold text-slate-900">{formatDuration(m.avg_turnaround_sec)}</span>
                    <span className="text-slate-500">Throughput:</span>
                    <span className="font-bold text-slate-900">{m.throughput_jobs_per_min} jobs/min</span>
                    <span className="text-slate-500">Printer Utilization:</span>
                    <span className="font-bold text-slate-900">{m.printer_utilization_pct}%</span>
                    <span className="text-slate-500">Starved Jobs (&gt;{maxWaitThreshold}s):</span>
                    <span className={`font-bold ${m.starved_jobs_count > 0 ? 'text-red-600' : 'text-emerald-600'}`}>
                      {m.starved_jobs_count}
                    </span>
                    <span className="text-slate-500">Online vs Walk-in Wait:</span>
                    <span className="font-medium text-slate-800">
                      {m.online_avg_wait_sec}s / {m.walkin_avg_wait_sec}s
                    </span>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="p-5 space-y-3">
            <h2 className="font-bold text-slate-900 text-sm">Waiting &amp; Turnaround Comparison (Lower is Better)</h2>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="metric" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="FCFS" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="SJF" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Aging-SJF" fill="#2563eb" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Interactive Gantt Timeline */}
          <Card className="p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900 text-sm">Printer Execution Gantt Timeline</h2>
                <p className="text-xs text-slate-500">
                  Color legend: Blue = Online · Purple = Walk-in · Teal = Batch Segment
                </p>
              </div>
              <div className="flex gap-1.5">
                {(['FCFS', 'SJF', 'AGING_SJF'] as const).map((alg) => (
                  <button
                    key={alg}
                    onClick={() => setSelectedGanttAlg(alg)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      selectedGanttAlg === alg ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {alg}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              {Array.from({ length: numPrinters }).map((_, pIdx) => {
                const jobsOnPrinter = activeTimeline.filter((t) => t.printer_index === pIdx);
                return (
                  <div key={pIdx} className="space-y-1">
                    <p className="text-xs font-semibold text-slate-700">Printer {pIdx + 1}</p>
                    <div className="relative h-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden">
                      {jobsOnPrinter.map((item) => {
                        const leftPct = (item.start_sec / maxEnd) * 100;
                        const widthPct = Math.max(2.5, (item.duration_sec / maxEnd) * 100);
                        return (
                          <div
                            key={item.job_id}
                            title={`${item.job_id}: ${item.label} | Wait: ${item.wait_sec}s | Run: ${item.start_sec}s–${item.end_sec}s`}
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            className={`absolute top-1 bottom-1 rounded-lg ${sourceColor(item.source)} text-white text-[10px] font-mono font-bold flex items-center justify-center border border-white/40 truncate px-1`}
                          >
                            {item.job_id}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Execution Table */}
            <div className="overflow-x-auto pt-2">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Job</th>
                    <th className="px-3 py-2">Source</th>
                    <th className="px-3 py-2">Printer</th>
                    <th className="px-3 py-2">Arrival</th>
                    <th className="px-3 py-2">Start–End</th>
                    <th className="px-3 py-2">Wait Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeTimeline.map((item) => (
                    <tr key={item.job_id}>
                      <td className="px-3 py-2 font-medium">
                        <span className="font-mono font-bold">{item.job_id}</span> · {item.label}
                      </td>
                      <td className="px-3 py-2">
                        <SourceBadge source={item.source === 'walkin' ? 'walkin_staff' : item.source === 'batch_segment' ? 'batch' : 'online'} />
                      </td>
                      <td className="px-3 py-2">{item.printer_name}</td>
                      <td className="px-3 py-2 font-mono">{item.arrival_sec}s</td>
                      <td className="px-3 py-2 font-mono">
                        {item.start_sec}s – {item.end_sec}s
                      </td>
                      <td className="px-3 py-2 font-semibold">{item.wait_sec}s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </div>
  );
};
