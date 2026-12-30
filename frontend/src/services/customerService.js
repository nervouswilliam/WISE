import { api } from './apiClient.js';

function toApiPayload(data) {
    return {
        name: data.name,
        countryCode: data.country_code ?? data.countryCode ?? null,
        phone: data.phone ?? null,
        email: data.email ?? null,
        address: data.address ?? null,
        notes: data.notes ?? null,
    };
}

const getCustomerList = async (_user) => {
    try {
        const data = await api.get('/api/customers');
        return { data, error: null };
    } catch (error) {
        return { data: null, error };
    }
};

const searchCustomer = async (_user, query) => {
    try {
        return await api.get(`/api/customers/search?q=${encodeURIComponent(query)}`);
    } catch (error) {
        console.error('Error searching customers:', error);
        return [];
    }
};

const getCustomerDetail = async (id) => {
    try {
        const data = await api.get(`/api/customers/${encodeURIComponent(id)}`);
        return { data, error: null };
    } catch (error) {
        return { data: null, error };
    }
};

const addCustomer = async (customerData) => {
    try {
        const customer = await api.post('/api/customers', toApiPayload(customerData));
        return { data: [customer], error: null };
    } catch (error) {
        return { data: null, error };
    }
};

const editCustomer = async (id, customerData) => {
    try {
        const customer = await api.put(`/api/customers/${encodeURIComponent(id)}`, toApiPayload(customerData));
        return { data: [customer], error: null };
    } catch (error) {
        return { data: null, error };
    }
};

const deleteCustomer = async (id) => {
    try {
        await api.delete(`/api/customers/${encodeURIComponent(id)}`);
        return { data: null, error: null };
    } catch (error) {
        return { data: null, error };
    }
};

const getPurchaseHistory = async (_user, customerId) => {
    try {
        return await api.get(`/api/customers/${encodeURIComponent(customerId)}/purchase-history`);
    } catch (error) {
        console.error('Error fetching customer purchase history:', error);
        return [];
    }
};

export default {
    getCustomerList,
    searchCustomer,
    getCustomerDetail,
    addCustomer,
    editCustomer,
    deleteCustomer,
    getPurchaseHistory,
};
