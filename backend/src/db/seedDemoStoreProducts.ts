import { pool } from '../config/db';
import { config } from '../config/env';

interface DemoProductSeed {
  category: string;
  name: string;
  barcode: string;
  sellingPrice: number;
  costPrice: number;
  minStock: number;
  initialStock: number;
}

const DEMO_PRODUCTS: DemoProductSeed[] = [
  {
    category: 'Minuman',
    name: 'Es Kopi Susu Gula Aren',
    barcode: '899900100001',
    sellingPrice: 22000,
    costPrice: 9000,
    minStock: 10,
    initialStock: 50,
  },
  {
    category: 'Minuman',
    name: 'Americano Dingin',
    barcode: '899900100002',
    sellingPrice: 18000,
    costPrice: 6000,
    minStock: 10,
    initialStock: 40,
  },
  {
    category: 'Minuman',
    name: 'Matcha Latte',
    barcode: '899900100003',
    sellingPrice: 26000,
    costPrice: 11000,
    minStock: 5,
    initialStock: 30,
  },
  {
    category: 'Minuman',
    name: 'Air Mineral 600ml',
    barcode: '899900100004',
    sellingPrice: 5000,
    costPrice: 2500,
    minStock: 15,
    initialStock: 80,
  },
  {
    category: 'Makanan',
    name: 'Nasi Goreng Spesial',
    barcode: '899900100005',
    sellingPrice: 28000,
    costPrice: 13000,
    minStock: 5,
    initialStock: 25,
  },
  {
    category: 'Makanan',
    name: 'Mie Ayam Bakso',
    barcode: '899900100006',
    sellingPrice: 24000,
    costPrice: 11000,
    minStock: 5,
    initialStock: 25,
  },
  {
    category: 'Snack',
    name: 'Butter Croissant',
    barcode: '899900100007',
    sellingPrice: 20000,
    costPrice: 8500,
    minStock: 5,
    initialStock: 20,
  },
  {
    category: 'Snack',
    name: 'Kentang Goreng',
    barcode: '899900100008',
    sellingPrice: 18000,
    costPrice: 7000,
    minStock: 5,
    initialStock: 4,
  },
];

async function seedDemoStoreProducts() {
  const argIdx = process.argv.indexOf('--store-id');
  const cliStoreId = argIdx !== -1 ? (process.argv[argIdx + 1] || '').trim() : '';
  const targetStoreId = cliStoreId || config.reviewerDemoStoreId;

  if (!targetStoreId) {
    throw new Error('REVIEWER_DEMO_STORE_ID atau --store-id wajib diisi.');
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const storeRes = await client.query(
      'SELECT id, company_id, name FROM stores WHERE id = $1 LIMIT 1',
      [targetStoreId]
    );
    if (storeRes.rows.length === 0) {
      throw new Error(`Store dengan id ${targetStoreId} tidak ditemukan.`);
    }

    const store = storeRes.rows[0];
    const companyId: string = store.company_id;
    const categoryIds = new Map<string, string>();

    const existingCats = await client.query(
      'SELECT id, name FROM categories WHERE company_id = $1',
      [companyId]
    );
    for (const row of existingCats.rows) {
      categoryIds.set(String(row.name).toLowerCase(), row.id);
    }

    for (const item of DEMO_PRODUCTS) {
      const key = item.category.toLowerCase();
      if (!categoryIds.has(key)) {
        const catRes = await client.query(
          `INSERT INTO categories (company_id, name)
           VALUES ($1, $2)
           RETURNING id`,
          [companyId, item.category]
        );
        categoryIds.set(key, catRes.rows[0].id);
      }
    }

    let createdCount = 0;
    let skippedCount = 0;

    for (const item of DEMO_PRODUCTS) {
      const existingProd = await client.query(
        `SELECT id FROM products
         WHERE company_id = $1 AND (barcode = $2 OR LOWER(name) = LOWER($3))
         LIMIT 1`,
        [companyId, item.barcode, item.name]
      );

      if (existingProd.rows.length > 0) {
        skippedCount += 1;
        continue;
      }

      const categoryId = categoryIds.get(item.category.toLowerCase()) || null;
      const prodRes = await client.query(
        `INSERT INTO products (company_id, category_id, barcode, name, selling_price, min_stock, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, true)
         RETURNING id`,
        [companyId, categoryId, item.barcode, item.name, item.sellingPrice, item.minStock]
      );
      const productId: string = prodRes.rows[0].id;

      await client.query(
        `INSERT INTO product_store_costs (company_id, store_id, product_id, average_cost, last_restock_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (store_id, product_id) DO NOTHING`,
        [companyId, targetStoreId, productId, item.costPrice]
      );

      await client.query(
        `INSERT INTO inventory_ledger (company_id, store_id, product_id, change_type, quantity, unit_cost, notes)
         VALUES ($1, $2, $3, 'RESTOCK', $4, $5, 'Seed produk demo store')`,
        [companyId, targetStoreId, productId, item.initialStock, item.costPrice]
      );

      createdCount += 1;
    }

    await client.query('COMMIT');
    console.log(
      `[SeedDemoProducts] Store "${store.name}" (${targetStoreId}): ${createdCount} produk ditambahkan, ${skippedCount} sudah ada.`
    );
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('[SeedDemoProducts] Gagal:', error);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seedDemoStoreProducts();
