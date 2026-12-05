import { useMemo, useState } from 'react';
import { Compass, ExternalLink, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { DUBAI_SECTORS } from '../shared/constants.ts';
import type { NavModuleId } from '../shared/types.ts';
import {
  AdultEligibilityGateNotice,
  EmptyStatePanel,
  SectionCard,
} from '../components/common/StatePanels.tsx';

interface JobDiscoveryPageProps {
  onNavigate: (module: NavModuleId) => void;
}

export function JobDiscoveryPage({ onNavigate }: JobDiscoveryPageProps) {
  const { user, summary, verifiedJobs, signInWithGoogle } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [sectorFilter, setSectorFilter] = useState<string>('all');

  const filteredJobs = useMemo(() => {
    return verifiedJobs.filter((job) => {
      const matchesSector = sectorFilter === 'all' || job.sector === sectorFilter;
      const matchesQuery =
        !searchTerm.trim() ||
        job.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
        job.employerName.toLowerCase().includes(searchTerm.toLowerCase());
      return matchesSector && matchesQuery;
    });
  }, [verifiedJobs, searchTerm, sectorFilter]);

  if (!user || !summary?.isAdultConfirmed) {
    return (
      <AdultEligibilityGateNotice
        isSignedIn={Boolean(user)}
        onSignIn={signInWithGoogle}
        onGoToRegistration={() => onNavigate('registration')}
        moduleName="Dubai Job Discovery & Verification"
      />
    );
  }

  return (
    <div className="space-y-6">
      <SectionCard
        title="Search & Verification Filters"
        subtitle="Only MOHRE-referenced, administrator-verified Dubai vacancies appear in this directory."
      >
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter verified roles or employers..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-emerald-700"
            />
          </div>
          <select
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            aria-label="Filter by Dubai sector"
            className="px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
          >
            <option value="all">All Dubai Sectors</option>
            {DUBAI_SECTORS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </SectionCard>

      {filteredJobs.length === 0 ? (
        <EmptyStatePanel
          icon={Compass}
          title="No Verified Dubai Vacancies Loaded"
          description="JOBBRIDGE AI never generates synthetic or fake job listings. Verified opportunities appear here once added and audited against valid MOHRE employer references."
          footnote="Verification Policy: Active Dubai Trade License · MOHRE Reference · Direct Employer URL"
        />
      ) : (
        <SectionCard title="Verified Dubai Employment Directory">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2.5 pr-4 font-medium">Role Title</th>
                  <th className="py-2.5 pr-4 font-medium">Employer</th>
                  <th className="py-2.5 pr-4 font-medium">Sector</th>
                  <th className="py-2.5 pr-4 font-medium">MOHRE Ref</th>
                  <th className="py-2.5 font-medium text-right">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredJobs.map((job) => (
                  <tr key={job.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-medium text-slate-900">{job.title}</td>
                    <td className="py-3 pr-4 text-slate-700">{job.employerName}</td>
                    <td className="py-3 pr-4 text-slate-600">
                      {DUBAI_SECTORS.find((s) => s.value === job.sector)?.label ?? job.sector}
                    </td>
                    <td className="py-3 pr-4 font-mono text-xs text-slate-600">
                      {job.mohreLicenseRef}
                    </td>
                    <td className="py-3 text-right">
                      <a
                        href={job.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:text-emerald-900"
                      >
                        <span>Verify</span>
                        <ExternalLink className="w-3 h-3" aria-hidden="true" />
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}
    </div>
  );
}
