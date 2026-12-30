import { api } from './apiClient.js';

const getTransactionsByPeriod = async (_user, period) => {
  try {
    return await api.get(`/api/transactions?period=${encodeURIComponent(period)}`);
  } catch (error) {
    console.error('Error fetching transactions:', error);
    return [];
  }
};

const getSalesTransactions = async (_user) => {
  try {
    return await api.get('/api/transactions?period=all&type=sale&order=asc');
  } catch (error) {
    console.error('Error fetching sales transactions:', error);
    return [];
  }
};

// Replaces the complete_sale RPC - see server/src/routes/transactions.js. Returns the
// new transaction's id, same as the old supabase.rpc('complete_sale', ...) call's `data`.
const completeSale = async (userId, items, paymentMethod, customerId) => {
  const { id } = await api.post('/api/transactions/complete-sale', {
    items,
    payment_method: paymentMethod,
    customer_id: customerId ?? null,
  });
  return id;
};

// addHistoricalSale creates the transaction header + its one line item atomically on
// the backend now (both used to be two separate client-side inserts with manual
// rollback-on-failure; the backend does it in one request instead).
const addHistoricalSale = async (transactionData, itemData) => {
  try {
    const { id } = await api.post('/api/transactions/historical-sale', {
      transaction: { created_at: transactionData.created_at },
      item: {
        product_id: itemData.product_id,
        quantity: itemData.quantity,
        price_per_unit: itemData.price_per_unit,
        subtotal: itemData.subtotal,
        payment_method: itemData.payment_method,
      },
    });
    return { id };
  } catch (error) {
    console.error('Error creating historical sale:', error);
    throw error;
  }
};

const getTransactionItemsById = async (_user, transactionId) => {
  try {
    return await api.get(`/api/transactions/${encodeURIComponent(transactionId)}/items`);
  } catch (error) {
    console.error('Error fetching transaction items:', error);
    return [];
  }
};

const getAllTransactionItems = async (_user) => {
  try {
    return await api.get('/api/transactions/items');
  } catch (error) {
    console.error('Error fetching all transaction items:', error);
    return [];
  }
};

export default {
  getTransactionsByPeriod,
  getSalesTransactions,
  completeSale,
  addHistoricalSale,
  getTransactionItemsById,
  getAllTransactionItems,
};
