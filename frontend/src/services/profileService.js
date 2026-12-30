import { api } from './apiClient.js';

// The single source of truth for a user's name/picture, visible to anyone in the same
// business. Runs against the new independent backend now.

const getProfiles = async (userIds) => {
  if (!userIds || userIds.length === 0) return [];
  try {
    return await api.get(`/api/profiles?ids=${userIds.map(encodeURIComponent).join(',')}`);
  } catch (error) {
    console.error('Error fetching profiles:', error);
    return [];
  }
};

const upsertOwnProfile = async (_authId, { name, avatarUrl }) => {
  try {
    await api.put('/api/profiles/me', { name, avatarUrl });
  } catch (error) {
    console.error('Error saving profile:', error);
    throw error;
  }
};

export default {
  getProfiles,
  upsertOwnProfile,
};
