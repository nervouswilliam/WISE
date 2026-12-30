import { api } from './apiClient.js';

// Talks to the new backend's /api/chatbot route (ported from the `chatbot` Supabase Edge
// Function - see server/src/routes/chatbot.js), which proxies to Groq with a snapshot of
// this business's own data as grounding context.
const askChatbot = async (message) => {
  const { reply } = await api.post('/api/chatbot', { message });
  return reply;
};

export default { askChatbot };
