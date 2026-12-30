import { api } from './apiClient.js';

const getOrderListByUser = async (_user) => {
    try {
        return await api.get('/api/orders');
    } catch (error) {
        console.error('Error fetching orders:', error);
        return [];
    }
};

const getOrderDetailsById = async (_user, orderId) => {
    try {
        return await api.get(`/api/orders/${encodeURIComponent(orderId)}`);
    } catch (error) {
        console.error('Error fetching order details:', error);
        return null;
    }
};

const addOrder = async (orderData) => {
    try {
        const order = await api.post('/api/orders', orderData);
        return [order];
    } catch (error) {
        console.error('Error adding order:', error);
        return null;
    }
};

const updateOrderItems = async (order_id, order_items, _user) => {
    try {
        const order = await api.put(`/api/orders/${encodeURIComponent(order_id)}`, order_items);
        return [order];
    } catch (error) {
        console.log("error update order items", error)
        return null
    }
}

const cancelOrder = async (order_id, _user) => {
    try {
        const order = await api.patch(`/api/orders/${encodeURIComponent(order_id)}/cancel`);
        return [order];
    } catch (error) {
        console.log("Error cancel order", error)
        return null;
    }
}

export default {
    getOrderListByUser,
    getOrderDetailsById,
    addOrder,
    updateOrderItems,
    cancelOrder,
};
