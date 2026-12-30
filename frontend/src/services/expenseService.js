import { api } from './apiClient.js';

const getExpenseList = async (_user) => {
  try {
    return await api.get('/api/expenses');
  } catch (error) {
    console.error('Error fetching expenses:', error);
    return [];
  }
};

const addExpense = async (expenseData) => {
  try {
    const expense = await api.post('/api/expenses', {
      category: expenseData.category,
      amount: Number(expenseData.amount),
      description: expenseData.description ?? null,
      expenseDate: expenseData.expense_date,
    });
    return [expense];
  } catch (error) {
    console.error('Error adding expense:', error);
    throw error;
  }
};

const updateExpense = async (id, expenseData, _user) => {
  try {
    const expense = await api.put(`/api/expenses/${encodeURIComponent(id)}`, {
      category: expenseData.category,
      amount: expenseData.amount !== undefined ? Number(expenseData.amount) : undefined,
      description: expenseData.description,
      expenseDate: expenseData.expense_date,
    });
    return [expense];
  } catch (error) {
    console.error('Error updating expense:', error);
    throw error;
  }
};

const deleteExpense = async (id, _user) => {
  try {
    await api.delete(`/api/expenses/${encodeURIComponent(id)}`);
  } catch (error) {
    console.error('Error deleting expense:', error);
    throw error;
  }
};

export default {
  getExpenseList,
  addExpense,
  updateExpense,
  deleteExpense,
};
