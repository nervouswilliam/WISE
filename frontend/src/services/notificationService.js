import { api } from './apiClient.js';

const getNotifications = async (_userId, recent) => {
  try {
    const data = await api.get(`/api/notifications?limit=${encodeURIComponent(recent)}`);
    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
};

const getNotificationList = async (_userId) => {
  try {
    const data = await api.get('/api/notifications');
    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
};

const markNotificationAsRead = async (notificationId) => {
  try {
    const data = await api.patch(`/api/notifications/${encodeURIComponent(notificationId)}/read`);
    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
};

const deleteNotification = async (notificationId) => {
  try {
    await api.delete(`/api/notifications/${encodeURIComponent(notificationId)}`);
    return { data: null, error: null };
  } catch (error) {
    return { data: null, error };
  }
};

export default {
  getNotifications,
  getNotificationList,
  markNotificationAsRead,
  deleteNotification,
};
