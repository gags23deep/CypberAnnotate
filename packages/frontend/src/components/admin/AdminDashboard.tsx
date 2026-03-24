import { useState } from 'react';
import { cn } from '@/lib/utils';

/**
 * Administration panel — institution-wide analytics & troubleshooting.
 *
 * PRD 7.2:
 *  - Central admin dashboard for UW-IT administrators
 *  - Institution-wide usage metrics across all courses
 *  - Department-level and campus-level aggregation (Seattle, Bothell, Tacoma)
 *  - License utilization tracking
 *  - Activity monitoring
 *  - Troubleshooting tools: search by user, course, or assignment
 *  - System health status
 *  - User management
 *  - LTI connection status monitoring
 */

interface AdminMetrics {
  totalUsers: number;
  activeUsers: number;
  totalCourses: number;
  totalAnnotations: number;
  systemHealth: 'healthy' | 'degraded' | 'down';
  uptime: string;
}

interface AdminDashboardProps {
  metrics: AdminMetrics;
  campuses: Array<{ name: string; users: number; courses: number; annotations: number }>;
  onSearch: (query: string, type: 'user' | 'course' | 'assignment') => void;
}

export function AdminDashboard({ metrics, campuses, onSearch }: AdminDashboardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType] = useState<'user' | 'course' | 'assignment'>('user');
  const [campusFilter, setCampusFilter] = useState('all');
  const [activeTab, setActiveTab] = useState<'overview' | 'users' | 'health' | 'troubleshoot'>('overview');

  const filteredCampuses = campusFilter === 'all'
    ? campuses
    : campuses.filter((c) => c.name.toLowerCase() === campusFilter);

  const handleSearch = () => {
    if (searchQuery.trim()) onSearch(searchQuery, searchType);
  };

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto" role="main" aria-label="Admin dashboard">
      <h1 className="text-2xl font-bold">Administration Dashboard</h1>

      {/* Tab navigation */}
      <nav aria-label="Dashboard sections">
        <div className="flex border-b" role="tablist">
          {(['overview', 'users', 'health', 'troubleshoot'] as const).map((tab) => (
            <button
              key={tab}
              role="tab"
              aria-selected={activeTab === tab}
              aria-controls={`panel-${tab}`}
              onClick={() => setActiveTab(tab)}
              className={cn(
                'px-4 py-2 text-sm font-medium capitalize transition-colors',
                'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-inset',
                activeTab === tab
                  ? 'border-b-2 border-primary text-primary'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {tab}
            </button>
          ))}
        </div>
      </nav>

      {/* Overview tab */}
      {activeTab === 'overview' && (
        <div id="panel-overview" role="tabpanel" className="space-y-6">
          {/* Metric cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4" role="list" aria-label="Key metrics">
            <MetricCard label="Total Users" value={metrics.totalUsers.toLocaleString()} />
            <MetricCard label="Active Users" value={metrics.activeUsers.toLocaleString()} />
            <MetricCard label="Courses" value={metrics.totalCourses.toLocaleString()} />
            <MetricCard label="Annotations" value={metrics.totalAnnotations.toLocaleString()} />
          </div>

          {/* Campus filter (PRD 7.2: Seattle, Bothell, Tacoma) */}
          <div>
            <fieldset>
              <legend className="text-sm font-medium mb-2">Filter by campus</legend>
              <div className="flex gap-2 flex-wrap">
                {['all', 'seattle', 'bothell', 'tacoma'].map((c) => (
                  <button
                    key={c}
                    onClick={() => setCampusFilter(c)}
                    aria-pressed={campusFilter === c}
                    className={cn(
                      'px-3 py-1 text-sm border rounded capitalize',
                      'focus:outline-none focus:ring-2 focus:ring-ring',
                      campusFilter === c ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>

          {/* Campus breakdown table */}
          <div className="border rounded-lg overflow-hidden">
            <table className="w-full text-sm" aria-label="Campus usage breakdown">
              <thead className="bg-muted">
                <tr>
                  <th className="text-left px-4 py-2 font-medium" scope="col">Campus</th>
                  <th className="text-right px-4 py-2 font-medium" scope="col">Users</th>
                  <th className="text-right px-4 py-2 font-medium" scope="col">Courses</th>
                  <th className="text-right px-4 py-2 font-medium" scope="col">Annotations</th>
                </tr>
              </thead>
              <tbody>
                {filteredCampuses.map((c) => (
                  <tr key={c.name} className="border-t">
                    <td className="px-4 py-2 capitalize">{c.name}</td>
                    <td className="px-4 py-2 text-right">{c.users.toLocaleString()}</td>
                    <td className="px-4 py-2 text-right">{c.courses.toLocaleString()}</td>
                    <td className="px-4 py-2 text-right">{c.annotations.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Health tab */}
      {activeTab === 'health' && (
        <div id="panel-health" role="tabpanel" className="space-y-4">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                'w-3 h-3 rounded-full',
                metrics.systemHealth === 'healthy' && 'bg-green-500',
                metrics.systemHealth === 'degraded' && 'bg-yellow-500',
                metrics.systemHealth === 'down' && 'bg-red-500',
              )}
              aria-hidden="true"
            />
            <span className="font-medium capitalize" aria-live="polite">
              System: {metrics.systemHealth}
            </span>
            <span className="text-sm text-muted-foreground">Uptime: {metrics.uptime}</span>
          </div>
        </div>
      )}

      {/* Troubleshooting tab (PRD 7.2) */}
      {activeTab === 'troubleshoot' && (
        <div id="panel-troubleshoot" role="tabpanel" className="space-y-4">
          <h2 className="text-lg font-semibold">Troubleshooting Tools</h2>
          <div className="flex gap-2">
            <select
              value={searchType}
              onChange={(e) => setSearchType(e.target.value as any)}
              aria-label="Search type"
              className="border rounded px-3 py-2 bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="user">User</option>
              <option value="course">Course</option>
              <option value="assignment">Assignment</option>
            </select>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder={`Search by ${searchType}...`}
              aria-label={`Search ${searchType}`}
              className="flex-1 border rounded px-3 py-2 bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
            <button
              onClick={handleSearch}
              className="px-4 py-2 bg-primary text-primary-foreground rounded text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            >
              Search
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="border rounded-lg p-4" role="listitem">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="text-2xl font-bold mt-1">{value}</div>
    </div>
  );
}
