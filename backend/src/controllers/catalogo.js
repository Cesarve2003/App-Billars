import {
  createCategory, createProduct, createSupplier, listCategories, listKardex, listProducts,
  listSuppliers, registerStockAdjustment, registerStockEntry, updateCategory, updateProduct, updateSupplier,
} from '../services/catalogo.js';

export function createCatalogController({ pool }) {
  return {
    listCategories: async (req, res) => res.json({ categorias: await listCategories(pool, req.actor.tenantId) }),
    createCategory: async (req, res) => res.status(201).json({ categoria: await createCategory(pool, {
      actor: req.actor, input: req.validatedBody,
    }) }),
    updateCategory: async (req, res) => res.json({ categoria: await updateCategory(pool, {
      actor: req.actor, categoryId: req.params.categoryId, input: req.validatedBody,
    }) }),
    listSuppliers: async (req, res) => res.json({ proveedores: await listSuppliers(pool, req.actor.tenantId) }),
    createSupplier: async (req, res) => res.status(201).json({ proveedor: await createSupplier(pool, {
      actor: req.actor, input: req.validatedBody,
    }) }),
    updateSupplier: async (req, res) => res.json({ proveedor: await updateSupplier(pool, {
      actor: req.actor, supplierId: req.params.supplierId, input: req.validatedBody,
    }) }),
    listProducts: async (req, res) => res.json({ productos: await listProducts(pool, req.actor.tenantId) }),
    createProduct: async (req, res) => res.status(201).json({ producto: await createProduct(pool, {
      actor: req.actor, input: req.validatedBody,
    }) }),
    updateProduct: async (req, res) => res.json({ producto: await updateProduct(pool, {
      actor: req.actor, productId: req.params.productId, input: req.validatedBody,
    }) }),
    stockEntry: async (req, res) => res.status(201).json(await registerStockEntry(pool, {
      actor: req.actor, productId: req.params.productId, input: req.validatedBody,
    })),
    stockAdjustment: async (req, res) => res.status(201).json(await registerStockAdjustment(pool, {
      actor: req.actor, productId: req.params.productId, input: req.validatedBody,
    })),
    listKardex: async (req, res) => res.json({ movimientos: await listKardex(
      pool, req.actor.tenantId, req.params.productId,
    ) }),
  };
}
