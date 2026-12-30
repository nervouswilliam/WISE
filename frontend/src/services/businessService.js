import { api } from './apiClient.js';

// Per-business branding (company name + logo). Runs against the new independent backend
// now - scoped server-side to the caller's resolved business id, not a passed ownerId.

const getBusinessProfile = async (_ownerId) => {
  try {
    return await api.get('/api/business-profile');
  } catch (error) {
    console.error('Error fetching business profile:', error);
    return null;
  }
};

const upsertBusinessProfile = async (_ownerId, { businessName, logoUrl }) => {
  try {
    return await api.put('/api/business-profile', { businessName, logoUrl });
  } catch (error) {
    console.error('Error saving business profile:', error);
    throw error;
  }
};

export default {
  getBusinessProfile,
  upsertBusinessProfile,
};
