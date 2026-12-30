import { supabase } from '../supabaseClient.js';
import { api } from './apiClient.js';

// Products/Categories/Suppliers now run against the new independent backend (see
// ../../../server) instead of Supabase - the first domain ported as Phase 1's proof of
// the whole migration pattern. addImageUrl is the one exception: file storage hasn't been
// migrated off Supabase Storage yet, so uploads still go there directly for now.

const getProductList = async () => {
  try {
    return await api.get('/api/products');
  } catch (err) {
    console.error('Error fetching data:', err);
    return [];
  }
};

const searchProduct = async (_user, parameter) => {
  try {
    return await api.get(`/api/products/search?q=${encodeURIComponent(parameter)}`);
  } catch (err) {
    console.error('Error fetching data:', err);
    return [];
  }
};

const getProductDetail = async (id) => {
  try {
    return await api.get(`/api/products/${encodeURIComponent(id)}`);
  } catch (err) {
    console.error('Error fetching data:', err);
    return null;
  }
};

const getProductsCategory = async () => {
  try {
    return await api.get('/api/categories');
  } catch (err) {
    console.error('Error fetching data:', err);
    return [];
  }
};

// Unchanged: file storage is a separate, not-yet-migrated concern (see server/README.md).
const addImageUrl = async (file, bucketName, fileName = null) => {
  if (!file || !(file instanceof File)) {
    console.error('No file provided or invalid file object');
    return null;
  }

  const ext = file.name.split('.').pop();
  const finalFileName = fileName ? `${fileName}.${ext}` : file.name;
  const filePath = `${finalFileName}`;

  const { error: uploadError } = await supabase.storage
    .from(bucketName)
    .upload(filePath, file, { cacheControl: '3600', upsert: true });

  if (uploadError) {
    console.error('Error uploading file:', uploadError);
    return null;
  }

  const { data: urlData, error: urlError } = supabase.storage
    .from(bucketName)
    .getPublicUrl(filePath);

  if (urlError) {
    console.error('Error getting public URL:', urlError);
    return null;
  }

  return urlData.publicUrl;
};

// categoryName/supplierName are plain names now, not pre-resolved ids - the backend
// resolves (or creates) them server-side in the same request. productData uses the same
// field names the forms already produce (id, name, price, selling_price/sellingPrice,
// stock, low_stock/lowStock, image_url/imageUrl) - normalized here so callers don't all
// need to be rewritten to a new casing convention.
const addProductDetail = async (productData, categoryName, supplierName) => {
  await api.post('/api/products', toApiPayload(productData, categoryName, supplierName));
};

const editProductDetail = async (id, productData, categoryName, supplierName) => {
  return api.put(`/api/products/${encodeURIComponent(id)}`, toApiPayload(productData, categoryName, supplierName));
};

const deleteProduct = async (id) => {
  try {
    await api.delete(`/api/products/${encodeURIComponent(id)}`);
  } catch (err) {
    console.error('Error delete Data', err);
  }
};

const createCategory = async (name) => {
  const category = await api.post('/api/categories', { name });
  return category.id;
};

function toApiPayload(productData, categoryName, supplierName) {
  return {
    id: productData.id,
    name: productData.name,
    price: Number(productData.price),
    sellingPrice: Number(productData.selling_price ?? productData.sellingPrice),
    stock: Number(productData.stock),
    lowStock: Number(productData.low_stock ?? productData.lowStock ?? 0),
    imageUrl: productData.image_url ?? productData.imageUrl ?? null,
    category: categoryName || null,
    supplier: supplierName || null,
  };
}

export default {
  getProductList,
  searchProduct,
  getProductDetail,
  getProductsCategory,
  addImageUrl,
  addProductDetail,
  editProductDetail,
  deleteProduct,
  createCategory,
};
