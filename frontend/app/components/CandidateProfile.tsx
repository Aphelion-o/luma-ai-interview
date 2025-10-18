"use client";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { 
  User, 
  Mail, 
  Calendar, 
  Award, 
  Shield, 
  Clock, 
  MessageSquare,
  Star,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Brain,
  Code,
  Users
} from 'lucide-react';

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

interface CandidateProfileProps {
  candidate: Candidate;
}

export default function CandidateProfile({ candidate }: CandidateProfileProps) {
  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'selected': return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'rejected': return <XCircle className="h-4 w-4 text-red-600" />;
      case 'interviewed': return <MessageSquare className="h-4 w-4 text-blue-600" />;
      default: return <Clock className="h-4 w-4 text-yellow-600" />;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'selected': return 'bg-green-100 text-green-800';
      case 'interviewed': return 'bg-blue-100 text-blue-800';
      case 'pending': return 'bg-yellow-100 text-yellow-800';
      case 'rejected': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  const getProctoringStatusIcon = (status: string) => {
    switch (status) {
      case 'clean': return <CheckCircle className="h-4 w-4 text-green-600" />;
      case 'minor_issues': return <AlertTriangle className="h-4 w-4 text-yellow-600" />;
      case 'major_issues': return <XCircle className="h-4 w-4 text-red-600" />;
      default: return <Shield className="h-4 w-4 text-gray-600" />;
    }
  };

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-green-600';
    if (score >= 60) return 'text-yellow-600';
    return 'text-red-600';
  };

  return (
    <div className="space-y-6">
      {/* Candidate Header */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-16 h-16 bg-primary rounded-full flex items-center justify-center">
                <span className="text-xl font-bold text-primary-foreground">
                  {candidate.name.split(' ').map(n => n[0]).join('')}
                </span>
              </div>
              <div>
                <CardTitle className="text-2xl">{candidate.name}</CardTitle>
                <CardDescription className="flex items-center gap-2 mt-1">
                  <User className="h-4 w-4" />
                  {candidate.position}
                </CardDescription>
                <CardDescription className="flex items-center gap-2 mt-1">
                  <Mail className="h-4 w-4" />
                  {candidate.email}
                </CardDescription>
                <CardDescription className="flex items-center gap-2 mt-1">
                  <Calendar className="h-4 w-4" />
                  Applied: {new Date(candidate.appliedDate).toLocaleDateString()}
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {getStatusIcon(candidate.status)}
              <Badge className={getStatusColor(candidate.status)}>
                {candidate.status.charAt(0).toUpperCase() + candidate.status.slice(1)}
              </Badge>
            </div>
          </div>
        </CardHeader>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Skills & Assessment */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Code className="h-5 w-5" />
              Skills & Assessment
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Skills */}
            <div>
              <h4 className="font-medium mb-2">Technical Skills</h4>
              <div className="flex flex-wrap gap-2">
                {candidate.skills.map((skill, index) => (
                  <Badge key={index} variant="secondary">
                    {skill}
                  </Badge>
                ))}
              </div>
            </div>

            <Separator />

            {/* Assessment Score */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="font-medium flex items-center gap-2">
                  <Award className="h-4 w-4" />
                  Assessment Score
                </h4>
                <span className={`font-bold text-lg ${getScoreColor(candidate.assessmentScore)}`}>
                  {candidate.assessmentScore}%
                </span>
              </div>
              <Progress value={candidate.assessmentScore} className="h-2" />
            </div>
          </CardContent>
        </Card>

        {/* Proctoring Logs */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5" />
              Proctoring Analysis
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-medium">Status</span>
              <div className="flex items-center gap-2">
                {getProctoringStatusIcon(candidate.proctoringLogs.status)}
                <span className="capitalize">
                  {candidate.proctoringLogs.status.replace('_', ' ')}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-medium">Duration</span>
              <span>{candidate.proctoringLogs.duration} minutes</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="font-medium">Violations</span>
              <span className={candidate.proctoringLogs.violations === 0 ? 'text-green-600' : 'text-yellow-600'}>
                {candidate.proctoringLogs.violations}
              </span>
            </div>

            {candidate.proctoringLogs.violations > 0 && (
              <div className="p-3 bg-yellow-50 border border-yellow-200 rounded-lg">
                <p className="text-sm text-yellow-800">
                  Minor violations detected. Review proctoring footage for details.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Interview Insights */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5" />
            Interview Insights
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Score Breakdown */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium flex items-center gap-1">
                  <Brain className="h-4 w-4" />
                  Technical
                </span>
                <span className={`font-bold ${getScoreColor(candidate.interviewInsights.technicalScore * 10)}`}>
                  {candidate.interviewInsights.technicalScore}/10
                </span>
              </div>
              <Progress value={candidate.interviewInsights.technicalScore * 10} className="h-2" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium flex items-center gap-1">
                  <Users className="h-4 w-4" />
                  Communication
                </span>
                <span className={`font-bold ${getScoreColor(candidate.interviewInsights.communicationScore * 10)}`}>
                  {candidate.interviewInsights.communicationScore}/10
                </span>
              </div>
              <Progress value={candidate.interviewInsights.communicationScore * 10} className="h-2" />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium flex items-center gap-1">
                  <Award className="h-4 w-4" />
                  Problem Solving
                </span>
                <span className={`font-bold ${getScoreColor(candidate.interviewInsights.problemSolvingScore * 10)}`}>
                  {candidate.interviewInsights.problemSolvingScore}/10
                </span>
              </div>
              <Progress value={candidate.interviewInsights.problemSolvingScore * 10} className="h-2" />
            </div>
          </div>

          <Separator />

          {/* Overall Rating */}
          <div className="flex items-center justify-between p-4 bg-gray-50 rounded-lg">
            <div className="flex items-center gap-2">
              <Star className="h-5 w-5 text-yellow-500" />
              <span className="font-medium">Overall Rating</span>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-2xl font-bold ${getScoreColor(candidate.interviewInsights.overallRating * 10)}`}>
                {candidate.interviewInsights.overallRating}/10
              </span>
            </div>
          </div>

          {/* Interview Notes */}
          <div>
            <h4 className="font-medium mb-2">Interview Notes</h4>
            <div className="p-3 bg-gray-50 border rounded-lg">
              <p className="text-sm text-gray-700">
                {candidate.interviewInsights.notes}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Action Buttons */}
      <div className="flex gap-4">
        <Button 
          className="flex-1"
          disabled={candidate.status === 'selected'}
        >
          {candidate.status === 'selected' ? 'Already Selected' : 'Select Candidate'}
        </Button>
        <Button 
          variant="outline" 
          className="flex-1"
          disabled={candidate.status === 'rejected'}
        >
          {candidate.status === 'rejected' ? 'Already Rejected' : 'Reject Candidate'}
        </Button>
        <Button variant="outline">
          Schedule Interview
        </Button>
      </div>
    </div>
  );
}