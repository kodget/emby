"use client";

import { AxoLoader } from "@/components/brand/axo";
import { WorkspaceHeader, WorkspaceEmpty } from "@/components/ui/workspace-header";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authApi, classApi } from "@/lib/api";
import { UserProfile } from "@/lib/api";
import AuthGuard from "@/components/auth/auth-guard";
import { isClassHead } from "@/lib/guards";
import { Crown, Award, TrendingUp, ArrowLeft } from "lucide-react";
import { studyIcons } from "@/components/brand/study-icon";

type ClassMember = {
  id: number;
  user: {
    first_name: string;
    last_name: string;
    email: string;
  };
  profile_image: string | null;
  role: string;
  total_points: number;
  streak_days: number;
  rank: number | null;
};

export default function RosterPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [filteredMembers, setFilteredMembers] = useState<ClassMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (searchQuery) {
      const filtered = members.filter((member) => {
        const fullName = `${member.user.first_name} ${member.user.last_name}`.toLowerCase();
        return fullName.includes(searchQuery.toLowerCase());
      });
      setFilteredMembers(filtered);
    } else {
      setFilteredMembers(members);
    }
  }, [searchQuery, members]);

  const loadData = async () => {
    try {
      const profileData = await authApi.getProfile();
      setProfile(profileData);

      try {
        const membersData = await classApi.getClassMembers();
        if (membersData && Array.isArray(membersData)) {
          setMembers(membersData);
          setFilteredMembers(membersData);
        } else {
          setMembers([]);
          setFilteredMembers([]);
        }
      } catch (classErr) {
        console.error("Failed to load class members from API:", classErr);
        setMembers([]);
        setFilteredMembers([]);
      }
    } catch (error) {
      console.error("Failed to load data:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <AuthGuard>
        <AxoLoader label="Loading classmates…" />
      </AuthGuard>
    );
  }

  const isHead = isClassHead();

  return (
    <AuthGuard>
      <div className="workspace-page">
        <div>
          {/* Header */}
          <WorkspaceHeader symbol="class" className="mb-6" title="Class roster" description={profile?.set_name || "Find classmates and class heads."} />

          {/* Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="text-3xl font-bold text-primary mb-1">{members.length}</div>
              <div className="text-sm text-muted-foreground">Total Members</div>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="text-3xl font-bold text-blue-600 mb-1">
                {members.filter((m) => m.role === "class_head").length}
              </div>
              <div className="text-sm text-muted-foreground">Class Heads</div>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="text-3xl font-bold text-green-600 mb-1">
                {Math.round(members.reduce((sum, m) => sum + m.total_points, 0) / members.length || 0)}
              </div>
              <div className="text-sm text-muted-foreground">Avg Points</div>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <div className="text-3xl font-bold text-orange-600 mb-1">
                {Math.round(members.reduce((sum, m) => sum + m.streak_days, 0) / members.length || 0)}
              </div>
              <div className="text-sm text-muted-foreground">Avg Streak</div>
            </div>
          </div>

          {/* Search */}
          <div className="rounded-2xl border border-border bg-card p-5 mb-6">
            <div className="relative">
              <studyIcons.search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search members" placeholder="Search members..."
                className="w-full pl-12 pr-4 py-3 border border-input rounded-lg focus:ring-2 focus:ring-primary focus:border-transparent"
              />
            </div>
          </div>

          {/* Members List */}
          {filteredMembers.length === 0 ? (
            <WorkspaceEmpty icon={studyIcons.class} title="No classmates found"
              description={searchQuery ? "Try searching for a different name." : "Classmates will appear here when they join."} />
          ) : (
            <div className="bg-card border rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead className="bg-background border-b">
                    <tr>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-foreground">Member</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-foreground">Role</th>
                      <th className="px-6 py-4 text-center text-sm font-semibold text-foreground">Rank</th>
                      <th className="px-6 py-4 text-center text-sm font-semibold text-foreground">Points</th>
                      <th className="px-6 py-4 text-center text-sm font-semibold text-foreground">Streak</th>
                      {isHead && (
                        <th className="px-6 py-4 text-center text-sm font-semibold text-foreground">Actions</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredMembers.map((member) => (
                      <tr key={member.id} className="hover:bg-background transition-colors">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-purple-400 to-blue-400 flex items-center justify-center text-white font-semibold">
                              {member.profile_image ? (
                                <img
                                  src={member.profile_image}
                                  alt=""
                                  className="w-full h-full rounded-full object-cover"
                                />
                              ) : (
                                `${member.user.first_name[0]}${member.user.last_name[0]}`
                              )}
                            </div>
                            <div>
                              <div className="font-semibold text-foreground">
                                {member.user.first_name} {member.user.last_name}
                              </div>
                              <div className="text-sm text-muted-foreground">{member.user.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          {member.role === "class_head" ? (
                            <span className="inline-flex items-center gap-1 px-3 py-1 bg-gradient-to-r from-yellow-500 to-orange-500 text-white text-sm font-semibold rounded-full">
                              <Crown className="w-3 h-3" />
                              Class Head
                            </span>
                          ) : (
                            <span className="text-muted-foreground capitalize">{member.role}</span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <Award className="w-4 h-4 text-primary" />
                            <span className="font-semibold text-foreground">#{member.rank || "N/A"}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <span className="font-semibold text-blue-600">{member.total_points}</span>
                        </td>
                        <td className="px-6 py-4 text-center">
                          <div className="flex items-center justify-center gap-1">
                            <TrendingUp className="w-4 h-4 text-orange-600" />
                            <span className="font-semibold text-foreground">{member.streak_days}</span>
                          </div>
                        </td>
                        {isHead && (
                          <td className="px-6 py-4 text-center">
                            <button
                              onClick={() => router.push(`/profile/${member.id}`)}
                              className="text-primary hover:text-purple-700 font-semibold text-sm"
                            >
                              View Profile
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </AuthGuard>
  );
}
