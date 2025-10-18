'use client';

import { useEffect, useState } from 'react';
import { Briefcase, Clock, Search, TrendingUp, Users } from 'lucide-react';
import CandidateProfile from '@/app/components/CandidateProfile';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface Candidate {
  id: string;
  name: string;
  email: string;
  position: string;
  skills: string[];
  assessmentScore: number;
  proctoringLogs: {
    violations: number;
    duration: number;
    status: 'clean' | 'minor_issues' | 'major_issues';
  };
  interviewInsights: {
    technicalScore: number;
    communicationScore: number;
    problemSolvingScore: number;
    overallRating: number;
    notes: string;
  };
  appliedDate: string;
  status: 'pending' | 'interviewed' | 'selected' | 'rejected';
}

export default function RecruiterDashboard() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Mock data - Replace with actual API call
  useEffect(() => {
    const mockCandidates: Candidate[] = [
      {
        id: '1',
        name: 'John Doe',
        email: 'john.doe@email.com',
        position: 'Frontend Developer',
        skills: ['React', 'TypeScript', 'Next.js', 'CSS', 'JavaScript'],
        assessmentScore: 85,
        proctoringLogs: {
          violations: 0,
          duration: 45,
          status: 'clean',
        },
        interviewInsights: {
          technicalScore: 8.5,
          communicationScore: 9.0,
          problemSolvingScore: 8.0,
          overallRating: 8.5,
          notes:
            'Strong technical skills, excellent communication, shows good problem-solving approach.',
        },
        appliedDate: '2024-01-15',
        status: 'interviewed',
      },
      {
        id: '2',
        name: 'Sarah Smith',
        email: 'sarah.smith@email.com',
        position: 'Full Stack Developer',
        skills: ['React', 'Node.js', 'MongoDB', 'Express', 'TypeScript'],
        assessmentScore: 92,
        proctoringLogs: {
          violations: 1,
          duration: 50,
          status: 'minor_issues',
        },
        interviewInsights: {
          technicalScore: 9.0,
          communicationScore: 8.5,
          problemSolvingScore: 9.5,
          overallRating: 9.0,
          notes: 'Exceptional problem-solving skills, strong full-stack knowledge.',
        },
        appliedDate: '2024-01-18',
        status: 'selected',
      },
    ];

    setTimeout(() => {
      setCandidates(mockCandidates);
      setIsLoading(false);
    }, 1000);
  }, []);

  const filteredCandidates = candidates.filter(
    (candidate) =>
      candidate.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      candidate.position.toLowerCase().includes(searchTerm.toLowerCase()) ||
      candidate.skills.some((skill) => skill.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const stats = {
    totalCandidates: candidates.length,
    interviewed: candidates.filter((c) => c.status === 'interviewed').length,
    selected: candidates.filter((c) => c.status === 'selected').length,
    pending: candidates.filter((c) => c.status === 'pending').length,
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'selected':
        return 'bg-green-100 text-green-800';
      case 'interviewed':
        return 'bg-blue-100 text-blue-800';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800';
      case 'rejected':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-center">
          <div className="border-primary mx-auto h-12 w-12 animate-spin rounded-full border-b-2"></div>
          <p className="text-muted-foreground mt-4">Loading candidates...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Dashboard Header */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Recruiter Dashboard</h1>
        <p className="text-muted-foreground">
          Comprehensive candidate profiles and hiring insights
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Candidates</CardTitle>
            <Users className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalCandidates}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Interviewed</CardTitle>
            <Briefcase className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.interviewed}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Selected</CardTitle>
            <TrendingUp className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.selected}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Clock className="text-muted-foreground h-4 w-4" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.pending}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Candidates List */}
        <div className="space-y-4 lg:col-span-1">
          <Card>
            <CardHeader>
              <CardTitle>Candidates</CardTitle>
              <CardDescription>
                Click on a candidate to view their comprehensive profile
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {/* Search */}
                <div className="relative">
                  <Search className="text-muted-foreground absolute top-3 left-3 h-4 w-4" />
                  <Input
                    placeholder="Search candidates..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>

                {/* Candidates List */}
                <div className="max-h-96 space-y-2 overflow-y-auto">
                  {filteredCandidates.map((candidate) => (
                    <div
                      key={candidate.id}
                      onClick={() => setSelectedCandidate(candidate)}
                      className={`cursor-pointer rounded-lg border p-3 transition-colors ${
                        selectedCandidate?.id === candidate.id
                          ? 'border-primary bg-primary/5'
                          : 'hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div className="flex-1">
                          <h4 className="font-medium">{candidate.name}</h4>
                          <p className="text-muted-foreground text-sm">{candidate.position}</p>
                          <div className="mt-1 flex items-center gap-2">
                            <Badge className={getStatusColor(candidate.status)}>
                              {candidate.status}
                            </Badge>
                            <span className="text-muted-foreground text-xs">
                              Score: {candidate.assessmentScore}%
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Candidate Profile */}
        <div className="lg:col-span-2">
          {selectedCandidate ? (
            <CandidateProfile candidate={selectedCandidate} />
          ) : (
            <Card className="h-full">
              <CardContent className="flex h-64 items-center justify-center">
                <div className="text-center">
                  <Users className="text-muted-foreground mx-auto mb-4 h-12 w-12" />
                  <p className="text-muted-foreground">
                    Select a candidate to view their comprehensive profile
                  </p>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
