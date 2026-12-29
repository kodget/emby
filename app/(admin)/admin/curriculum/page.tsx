"use client";

import { WorkspaceHeader } from "@/components/ui/workspace-header";
import { useEffect, useState } from "react";
import { adminApi } from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Building, GraduationCap, ChevronRight } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";
import { Input } from "@/components/ui/input";

type CurriculumData = {
  schools: any[];
  classes: any[];
  subjects: any[];
};

export default function CurriculumAdminPage() {
  const [data, setData] = useState<CurriculumData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const fetchData = async () => {
      try {
        const curriculumData = await adminApi.getCurriculum();
        if (!Array.isArray(curriculumData?.schools) || !Array.isArray(curriculumData?.classes) || !Array.isArray(curriculumData?.subjects)) {
          setError("We couldn’t load schools and classes. Refresh this page to try again.");
          return;
        }
        setData(curriculumData);
      } catch (err: any) {
        setError(err.message || "Failed to load curriculum data");
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-5">
        <WorkspaceHeader title="Curriculum Management" symbol="library" />
        <p role="alert" className="workspace-empty">{error}</p>
      </div>
    );
  }

  const filteredSchools = data.schools.filter((s: any) =>
    s.name.toLowerCase().includes(search.toLowerCase())
  );

  const filteredClasses = data.classes.filter((c: any) =>
    c.school_name.toLowerCase().includes(search.toLowerCase()) ||
    (c.set_name && c.set_name.toLowerCase().includes(search.toLowerCase())) ||
    c.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-5">
      <WorkspaceHeader
        symbol="library"
        title="Curriculum Management"
        description="Manage schools, classes and subjects."
      />

      <div className="relative w-full sm:max-w-md">
        <studyIcons.search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
        <Input
          placeholder="Search schools or classes..."
          className="pl-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

        {/* Schools List */}
        <Card className="border-border shadow-none lg:col-span-1 h-[600px] flex flex-col">
          <CardHeader className="pb-3 border-b">
            <div className="flex items-center gap-2">
              <Building className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg">Schools ({data.schools.length})</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-y-auto flex-1">
            <div className="divide-y">
              {filteredSchools.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">No schools found.</div>
              ) : (
                filteredSchools.map((school: any) => (
                  <div key={school.id} className="p-4 hover:bg-muted transition-colors flex items-center justify-between cursor-pointer">
                    <span className="font-medium text-sm text-foreground">{school.name}</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        {/* Classes List */}
        <Card className="border-border shadow-none lg:col-span-2 h-[600px] flex flex-col">
          <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <GraduationCap className="h-5 w-5 text-emerald-600" />
              <CardTitle className="text-lg">Active Classes ({data.classes.length})</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-0 overflow-y-auto flex-1">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-muted sticky top-0 border-b border-border">
                <tr>
                  <th className="px-4 py-3 font-medium">Class Code</th>
                  <th className="px-4 py-3 font-medium">School / Set</th>
                  <th className="px-4 py-3 font-medium">Members</th>
                  <th className="px-4 py-3 font-medium">Class Heads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-200">
                {filteredClasses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-muted-foreground">
                      No classes found.
                    </td>
                  </tr>
                ) : (
                  filteredClasses.map((cls: any) => (
                    <tr key={cls.id} className="hover:bg-muted">
                      <td className="px-4 py-4">
                        <Badge variant="outline" className="font-mono bg-card">{cls.code}</Badge>
                      </td>
                      <td className="px-4 py-4">
                        <div className="font-medium text-foreground">{cls.school_name}</div>
                        <div className="text-muted-foreground text-xs">{cls.set_name || 'General'}</div>
                      </td>
                      <td className="px-4 py-4">
                        <span className="font-medium">{cls.member_count}</span> students
                      </td>
                      <td className="px-4 py-4 text-xs text-muted-foreground">
                        {cls.class_heads && cls.class_heads.length > 0 ? (
                          <div className="flex flex-col gap-1">
                            {cls.class_heads.map((head: any) => (
                              <span key={head.id}>{head.name}</span>
                            ))}
                          </div>
                        ) : (
                          <span className="italic text-muted-foreground">None assigned</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

      </div>

      {/* Subjects section */}
      <Card className="border-border shadow-none">
        <CardHeader className="pb-4">
          <div className="flex items-center gap-2">
            <studyIcons.read className="h-5 w-5 text-amber-600" />
            <CardTitle className="text-lg">Platform Subjects ({data.subjects.length})</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {data.subjects.length === 0 ? (
              <span className="text-sm text-muted-foreground">No subjects registered yet.</span>
            ) : (
              data.subjects.map((sub: any) => (
                <Badge key={sub.id} variant="secondary" className="px-3 py-1 bg-amber-50 text-amber-900 hover:bg-amber-100 border-none">
                  {sub.name}
                </Badge>
              ))
            )}
          </div>
        </CardContent>
      </Card>

    </div>
  );
}
