import { api } from './apiClient.js';

// Team members (staff) now run against the new independent backend. Invite-claiming and
// owner/staff resolution (formerly acceptPendingInviteIfAny/getActiveMembership here)
// moved server-side - see server/src/routes/auth.js (login) and
// server/src/lib/businessContext.js - so App.jsx's checkAuth no longer calls this service
// at all; only the Team settings page does now.

const getTeamMembers = async () => {
  try {
    return await api.get('/api/team');
  } catch (error) {
    console.error('Error fetching team members:', error);
    return [];
  }
};

const inviteMember = async (email, role) => {
  try {
    const member = await api.post('/api/team/invite', { email, role });
    return [member];
  } catch (error) {
    console.error('Error inviting team member:', error);
    throw error;
  }
};

const revokeMember = async (id) => {
  try {
    await api.delete(`/api/team/${encodeURIComponent(id)}`);
  } catch (error) {
    console.error('Error revoking team member:', error);
    throw error;
  }
};

export default {
  getTeamMembers,
  inviteMember,
  revokeMember,
};
