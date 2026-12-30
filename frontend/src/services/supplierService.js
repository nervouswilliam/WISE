import { api } from './apiClient.js';

// Suppliers now run against the new independent backend (see ../../../server), same as
// Products/Categories - see server/README.md. Return shapes below deliberately match
// what callers already expect from the Supabase era ({data}/{error}-style wrappers,
// snake_case field names) so this domain's call sites didn't all need rewriting too.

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

const getSupplierList = async (_user) => {
  try {
    const data = await api.get('/api/suppliers');
    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
};

const getSupplierDetail = async (id) => {
  try {
    const data = await api.get(`/api/suppliers/${encodeURIComponent(id)}`);
    return { data, error: null };
  } catch (error) {
    return { data: null, error };
  }
};

// Looks up a supplier's id by name (case-insensitive) - suppliers are few enough per
// business that fetching the list and matching client-side is simpler than adding a
// dedicated backend lookup route.
const getSupplierId = async (supplierName, user) => {
  const { data: suppliers, error } = await getSupplierList(user);
  if (error) {
    console.error('Error fetching supplier ID:', error);
    return null;
  }
  const match = suppliers.find((s) => s.name?.toLowerCase() === supplierName?.toLowerCase());
  return match?.id ?? null;
};

const addSupplier = async (data) => {
  try {
    const newSupplier = await api.post('/api/suppliers', toApiPayload(data));
    return { newData: [newSupplier], error: null };
  } catch (error) {
    return { newData: null, error };
  }
};

const editSupplier = async (id, data) => {
  try {
    await api.put(`/api/suppliers/${encodeURIComponent(id)}`, toApiPayload(data));
    return { updatedData: [{ id, ...toApiPayload(data) }], error: null };
  } catch (error) {
    return { updatedData: null, error };
  }
};

const deleteSupplier = async (id) => {
  try {
    await api.delete(`/api/suppliers/${encodeURIComponent(id)}`);
    return { data: null, error: null };
  } catch (error) {
    return { data: null, error };
  }
};

export default {
  editSupplier,
  addSupplier,
  getSupplierDetail,
  getSupplierList,
  getSupplierId,
  deleteSupplier,
};
