import { api, setToken } from './apiClient.js';

// Auth now runs against the new independent backend (see ../../../server) instead of
// Supabase Auth - the other half of Phase 1's proof-of-concept slice, alongside Products.
//
// whoami()'s return shape intentionally mimics Supabase's old `user` object
// ({ id, email, user_metadata }), since App.jsx/Layout.jsx/SettingsPage.jsx/
// DashboardGrid.jsx all still read it that way and haven't been migrated yet - adapting
// the new response at this boundary means those files don't need touching in Phase 1.
//
// Everything below the "not yet ported" marker still depends on an active Supabase
// session that no longer exists now that login goes through the new backend instead -
// they're Phase 2+ work (the Profile domain), not silently broken Supabase calls.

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
  const { user } = await api.get('/api/auth/me');
  return {
    id: user.id,
    email: user.email,
    user_metadata: {
      name: user.name,
      imageUrl: user.imageUrl,
      countryCode: user.countryCode,
      phoneNumber: user.phoneNumber,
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

// --- Not yet ported (Phase 2+ Profile domain) ---
// These used to call Supabase Auth directly, which no longer has an active session to
// act on now that login goes through the new backend. Failing clearly here beats
// silently hitting a Supabase error about a missing session.
const notPortedYet = (name) => async () => {
  throw new Error(`${name} isn't available yet - this moves to the new backend in a later phase.`);
};

const updateUser = notPortedYet('Updating your profile');
const changeEmail = notPortedYet('Changing your email');
const deleteAccount = notPortedYet('Deleting your account');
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
};
