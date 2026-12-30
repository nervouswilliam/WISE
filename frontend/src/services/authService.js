import { api, setToken } from './apiClient.js';

// Auth runs against the new independent backend (see ../../../server) instead of
// Supabase Auth.
//
// whoami()'s return shape intentionally mimics Supabase's old `user` object
// ({ id, email, user_metadata }), since App.jsx/Layout.jsx/SettingsPage.jsx/
// DashboardGrid.jsx all still read it that way - adapting the new response at this
// boundary means those files don't need touching.

const login = async (email, password) => {
  const { token } = await api.post('/api/auth/login', { email, password }, { auth: false });
  setToken(token);
  return token;
};

const signup = async (formData) => {
  const { email, password, name, countryCode, phoneNumber, imageUrl } = formData;
  const { token, user } = await api.post(
    '/api/auth/signup',
    { email, password, name, countryCode, phoneNumber, imageUrl },
    { auth: false }
  );
  setToken(token);
  return user;
};

const whoami = async () => {
  const { user, businessId, role, isStaff } = await api.get('/api/auth/me');
  return {
    id: user.id,
    email: user.email,
    businessId,
    role,
    isStaff,
    user_metadata: {
      name: user.name,
      email: user.email,
      imageUrl: user.imageUrl,
      countryCode: user.countryCode,
      phoneNumber: user.phoneNumber,
      dashboardLayout: user.dashboardLayout,
    },
  };
};

const logout = async () => {
  setToken(null);
};

const resetPassword = async (email) => {
  return api.post('/api/auth/password-reset/request', { email }, { auth: false });
};

const confirmPasswordReset = async (token, newPassword) => {
  return api.post('/api/auth/password-reset/confirm', { token, newPassword }, { auth: false });
};

// userFields mirrors whoami()'s user_metadata shape (name/imageUrl/countryCode/
// phoneNumber/dashboardLayout) - DashboardGrid/SettingsPage both call this with that
// object spread with their own changes, same as the old Supabase updateUser(metadata) did.
const updateUser = async (userFields) => {
  const { user } = await api.put('/api/auth/me', userFields);
  return user;
};

const changeEmail = async (newEmail) => {
  return api.post('/api/auth/email-change/request', { newEmail });
};

const confirmEmailChange = async (token) => {
  return api.post('/api/auth/email-change/confirm', { token }, { auth: false });
};

const deleteAccount = async () => {
  await api.delete('/api/auth/me');
  setToken(null);
};

const validateToken = async () => true; // the backend verifies the token on every request anyway

export default {
  login,
  logout,
  signup,
  whoami,
  resetPassword,
  confirmPasswordReset,
  validateToken,
  updateUser,
  deleteAccount,
  changeEmail,
  confirmEmailChange,
};
