import bcrypt from 'bcryptjs';
import { pool } from '../config/db';

export async function seedDemoData() {
  console.log('[Seed] Starting comprehensive Chryspar demo data seeding...');
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Clean existing demo data if any
    console.log('[Seed] Cleaning previous demo data...');
    await client.query(`
      DELETE FROM audit_logs WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM inventory_ledger WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM order_items WHERE order_id IN (
        SELECT id FROM orders WHERE company_id IN (
          SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
        )
      );
      DELETE FROM orders WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM devices WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM cash_shifts WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM product_store_costs WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM products WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM categories WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM refresh_tokens WHERE user_id IN (
        SELECT id FROM users WHERE email IN ('owner@kopisenja.com', 'manager@kopisenja.com', 'owner@berkahjaya.com')
      );
      DELETE FROM users WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM stores WHERE company_id IN (
        SELECT id FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya')
      );
      DELETE FROM companies WHERE name IN ('Kopi Kenangan Senja', 'Minimarket Berkah Jaya');
    `);

    const standardPasswordHash = await bcrypt.hash('password123', 10);
    const pin123456Hash = await bcrypt.hash('123456', 10);
    const pin654321Hash = await bcrypt.hash('654321', 10);
    const pin112233Hash = await bcrypt.hash('112233', 10);
    const pin888999Hash = await bcrypt.hash('888999', 10);
    const pin999000Hash = await bcrypt.hash('999000', 10);

    // =========================================================================
    // TENANT 1: KOPI KENANGAN SENJA (F&B Coffee Shop)
    // =========================================================================
    console.log('[Seed] Seeding Company 1: Kopi Kenangan Senja...');
    const comp1Res = await client.query(`
      INSERT INTO companies (name)
      VALUES ('Kopi Kenangan Senja')
      RETURNING id, name
    `);
    const comp1 = comp1Res.rows[0];

    // Stores for Company 1
    const store1Res = await client.query(`
      INSERT INTO stores (company_id, name, address, phone, is_default)
      VALUES 
        ($1, 'Outlet Senopati (Utama)', 'Jl. Senopati No. 45, Kebayoran Baru, Jakarta Selatan', '081122334455', true),
        ($1, 'Outlet Dago Bandung', 'Jl. Ir. H. Juanda No. 102, Dago, Bandung', '081177889900', false)
      RETURNING id, name, is_default
    `, [comp1.id]);
    const storeSenopati = store1Res.rows.find((s: any) => s.is_default);
    const storeDago = store1Res.rows.find((s: any) => !s.is_default);

    // Users for Company 1
    const userOwner1 = await client.query(`
      INSERT INTO users (company_id, store_id, firebase_uid, name, email, password_hash, auth_provider, role, mfa_enabled, is_active)
      VALUES ($1, $2, 'seed-firebase-owner-kopisenja', 'Pak Arya (Owner Kopi)', 'owner@kopisenja.com', $3, 'FIREBASE', 'OWNER', true, true)
      RETURNING id, name, role
    `, [comp1.id, storeSenopati.id, standardPasswordHash]);

    const userManager1 = await client.query(`
      INSERT INTO users (company_id, store_id, firebase_uid, name, email, password_hash, pin_hash, pin_updated_at, auth_provider, role, mfa_enabled, is_active)
      VALUES ($1, $2, 'seed-firebase-manager-kopisenja', 'Diana Manager', 'manager@kopisenja.com', $3, $4, NOW(), 'FIREBASE', 'MANAGER', true, true)
      RETURNING id, name, role
    `, [comp1.id, storeSenopati.id, standardPasswordHash, pin888999Hash]);

    const cashier1 = await client.query(`
      INSERT INTO users (company_id, store_id, name, pin_hash, pin_updated_at, auth_provider, role, is_active)
      VALUES ($1, $2, 'Budi Pratama (Kasir 1)', $3, NOW(), 'LOCAL_PIN', 'CASHIER', true)
      RETURNING id, name, role
    `, [comp1.id, storeSenopati.id, pin123456Hash]);

    const cashier2 = await client.query(`
      INSERT INTO users (company_id, store_id, name, pin_hash, pin_updated_at, auth_provider, role, is_active)
      VALUES ($1, $2, 'Siti Rahma (Kasir 2)', $3, NOW(), 'LOCAL_PIN', 'CASHIER', true)
      RETURNING id, name, role
    `, [comp1.id, storeSenopati.id, pin654321Hash]);

    const cashier3 = await client.query(`
      INSERT INTO users (company_id, store_id, name, pin_hash, pin_updated_at, auth_provider, role, is_active)
      VALUES ($1, $2, 'Asep Sunandar (Kasir Dago)', $3, NOW(), 'LOCAL_PIN', 'CASHIER', true)
      RETURNING id, name, role
    `, [comp1.id, storeDago.id, pin112233Hash]);

    // Bound POS Devices for Company 1
    const dev1Res = await client.query(`
      INSERT INTO devices (company_id, store_id, device_fingerprint, device_name, registered_by, is_active, last_sync_at)
      VALUES
        ($1, $2, 'kopisenja-senopati-pos-01', 'Tablet Kasir Senopati 1', $4, true, NOW()),
        ($1, $3, 'kopisenja-dago-pos-01', 'Tablet Kasir Dago 1', $4, true, NOW())
      RETURNING id, store_id
    `, [comp1.id, storeSenopati.id, storeDago.id, userOwner1.rows[0].id]);
    const devSenopatiId = dev1Res.rows.find((d: any) => d.store_id === storeSenopati.id).id;

    // Categories for Company 1
    const cat1Res = await client.query(`
      INSERT INTO categories (company_id, name)
      VALUES 
        ($1, 'Signature Coffee'),
        ($1, 'Non-Coffee & Tea'),
        ($1, 'Pastry & Bakery'),
        ($1, 'Merchandise')
      RETURNING id, name
    `, [comp1.id]);
    const catCoffee = cat1Res.rows.find((c: any) => c.name === 'Signature Coffee').id;
    const catNonCoffee = cat1Res.rows.find((c: any) => c.name === 'Non-Coffee & Tea').id;
    const catPastry = cat1Res.rows.find((c: any) => c.name === 'Pastry & Bakery').id;
    const catMerch = cat1Res.rows.find((c: any) => c.name === 'Merchandise').id;

    // Products for Company 1 (Integer Rupiah ADR-005, Soft delete ADR-009)
    const productsData1 = [
      { name: 'Es Kopi Susu Senja', barcode: '899100100001', cat: catCoffee, price: 22000, minStock: 10, stock: 50, cost: 9500 },
      { name: 'Americano Robusta', barcode: '899100100002', cat: catCoffee, price: 18000, minStock: 10, stock: 40, cost: 6000 },
      { name: 'Caramel Macchiato', barcode: '899100100003', cat: catCoffee, price: 28000, minStock: 5, stock: 25, cost: 12000 },
      { name: 'Matcha Latte Ice', barcode: '899100100004', cat: catNonCoffee, price: 26000, minStock: 5, stock: 30, cost: 11000 },
      { name: 'Earl Grey Milk Tea', barcode: '899100100005', cat: catNonCoffee, price: 24000, minStock: 5, stock: 20, cost: 9000 },
      { name: 'Butter Croissant', barcode: '899100100006', cat: catPastry, price: 20000, minStock: 5, stock: 15, cost: 8500 },
      { name: 'Almond Croissant', barcode: '899100100007', cat: catPastry, price: 25000, minStock: 5, stock: 3, cost: 11000 }, // LOW STOCK!
      { name: 'Tumbler Stainless 500ml', barcode: '899100100008', cat: catMerch, price: 150000, minStock: 2, stock: 8, cost: 80000 },
    ];

    const insertedProds1: any = {};
    for (const p of productsData1) {
      const pRes = await client.query(`
        INSERT INTO products (company_id, category_id, barcode, name, selling_price, min_stock, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, true)
        RETURNING id, name, selling_price
      `, [comp1.id, p.cat, p.barcode, p.name, p.price, p.minStock]);
      const prod = pRes.rows[0];
      insertedProds1[p.name] = { ...prod, cost: p.cost, stock: p.stock };

      // Initialize Moving Average Cost in product_store_costs (ADR-005)
      await client.query(`
        INSERT INTO product_store_costs (company_id, store_id, product_id, average_cost, last_restock_at)
        VALUES ($1, $2, $3, $4, NOW())
      `, [comp1.id, storeSenopati.id, prod.id, p.cost]);

      // Record initial inventory in inventory_ledger (ADR-004)
      await client.query(`
        INSERT INTO inventory_ledger (company_id, store_id, product_id, change_type, quantity, unit_cost, notes)
        VALUES ($1, $2, $3, 'RESTOCK', $4, $5, 'Saldo awal persediaan demo')
      `, [comp1.id, storeSenopati.id, prod.id, p.stock, p.cost]);
    }

    // Cash Shift for Cashier 1 (ADR-007)
    const shiftRes = await client.query(`
      INSERT INTO cash_shifts (company_id, store_id, user_id, start_cash, status, opened_at)
      VALUES ($1, $2, $3, 200000, 'OPEN', NOW() - INTERVAL '3 hours')
      RETURNING id
    `, [comp1.id, storeSenopati.id, cashier1.rows[0].id]);
    const shiftId = shiftRes.rows[0].id;

    // Demo Orders & Sales Today (to populate Dashboard statistics)
    const order1Res = await client.query(`
      INSERT INTO orders (company_id, store_id, cashier_id, shift_id, device_id, invoice_number, total_amount, total_cogs, payment_method, payment_amount, change_amount, status, created_at)
      VALUES ($1, $2, $3, $4, $5, 'INV/20261108/0001', 64000, 27500, 'CASH', 100000, 36000, 'COMPLETED', NOW() - INTERVAL '2 hours')
      RETURNING id
    `, [comp1.id, storeSenopati.id, cashier1.rows[0].id, shiftId, devSenopatiId]);
    const o1Id = order1Res.rows[0].id;

    // Order 1 Items (2x Es Kopi Susu Senja + 1x Butter Croissant)
    const pKopi = insertedProds1['Es Kopi Susu Senja'];
    const pCroissant = insertedProds1['Butter Croissant'];
    await client.query(`
      INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal, unit_cost_snapshot)
      VALUES 
        ($1, $2, 2, $3, 44000, $4),
        ($1, $5, 1, $6, 20000, $7)
    `, [o1Id, pKopi.id, pKopi.selling_price, pKopi.cost, pCroissant.id, pCroissant.selling_price, pCroissant.cost]);

    // Inventory Ledger for Order 1 (ADR-004 append-only SALE)
    await client.query(`
      INSERT INTO inventory_ledger (company_id, store_id, product_id, change_type, quantity, reference_id, notes)
      VALUES 
        ($1, $2, $3, 'SALE', -2, $4, 'Penjualan kasir #INV/20261108/0001'),
        ($1, $2, $5, 'SALE', -1, $4, 'Penjualan kasir #INV/20261108/0001')
    `, [comp1.id, storeSenopati.id, pKopi.id, o1Id, pCroissant.id]);

    // Order 2 (1x Caramel Macchiato + 1x Matcha Latte)
    const pCaramel = insertedProds1['Caramel Macchiato'];
    const pMatcha = insertedProds1['Matcha Latte Ice'];
    const order2Res = await client.query(`
      INSERT INTO orders (company_id, store_id, cashier_id, shift_id, invoice_number, total_amount, total_cogs, payment_method, payment_amount, change_amount, status, created_at)
      VALUES ($1, $2, $3, $4, 'INV/20261108/0002', 54000, 23000, 'QRIS', 54000, 0, 'COMPLETED', NOW() - INTERVAL '45 minutes')
      RETURNING id
    `, [comp1.id, storeSenopati.id, cashier2.rows[0].id, shiftId]);
    const o2Id = order2Res.rows[0].id;

    await client.query(`
      INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal, unit_cost_snapshot)
      VALUES 
        ($1, $2, 1, $3, 28000, $4),
        ($1, $5, 1, $6, 26000, $7)
    `, [o2Id, pCaramel.id, pCaramel.selling_price, pCaramel.cost, pMatcha.id, pMatcha.selling_price, pMatcha.cost]);

    await client.query(`
      INSERT INTO inventory_ledger (company_id, store_id, product_id, change_type, quantity, reference_id, notes)
      VALUES 
        ($1, $2, $3, 'SALE', -1, $4, 'Penjualan kasir #INV/20261108/0002'),
        ($1, $2, $5, 'SALE', -1, $4, 'Penjualan kasir #INV/20261108/0002')
    `, [comp1.id, storeSenopati.id, pCaramel.id, o2Id, pMatcha.id]);

    // Order 3 (3x Americano Robusta)
    const pAmericano = insertedProds1['Americano Robusta'];
    const order3Res = await client.query(`
      INSERT INTO orders (company_id, store_id, cashier_id, shift_id, invoice_number, total_amount, total_cogs, payment_method, payment_amount, change_amount, status, created_at)
      VALUES ($1, $2, $3, $4, 'INV/20261108/0003', 54000, 18000, 'CASH', 60000, 6000, 'COMPLETED', NOW() - INTERVAL '10 minutes')
      RETURNING id
    `, [comp1.id, storeSenopati.id, cashier1.rows[0].id, shiftId]);
    const o3Id = order3Res.rows[0].id;

    await client.query(`
      INSERT INTO order_items (order_id, product_id, quantity, unit_price, subtotal, unit_cost_snapshot)
      VALUES ($1, $2, 3, $3, 54000, $4)
    `, [o3Id, pAmericano.id, pAmericano.selling_price, pAmericano.cost]);

    await client.query(`
      INSERT INTO inventory_ledger (company_id, store_id, product_id, change_type, quantity, reference_id, notes)
      VALUES ($1, $2, $3, 'SALE', -3, $4, 'Penjualan kasir #INV/20261108/0003')
    `, [comp1.id, storeSenopati.id, pAmericano.id, o3Id]);


    // =========================================================================
    // TENANT 2: MINIMARKET BERKAH JAYA (Grocery / Retail)
    // =========================================================================
    console.log('[Seed] Seeding Company 2: Minimarket Berkah Jaya...');
    const comp2Res = await client.query(`
      INSERT INTO companies (name)
      VALUES ('Minimarket Berkah Jaya')
      RETURNING id, name
    `);
    const comp2 = comp2Res.rows[0];

    const store2Res = await client.query(`
      INSERT INTO stores (company_id, name, address, phone, is_default)
      VALUES ($1, 'Toko Utama Pasar Minggu', 'Jl. Raya Pasar Minggu No. 12, Jakarta Selatan', '085566778899', true)
      RETURNING id, name
    `, [comp2.id]);
    const storeBerkah = store2Res.rows[0];

    const userOwner2 = await client.query(`
      INSERT INTO users (company_id, store_id, firebase_uid, name, email, password_hash, auth_provider, role, mfa_enabled, is_active)
      VALUES ($1, $2, 'seed-firebase-owner-berkahjaya', 'Haji Mahmud (Owner Berkah)', 'owner@berkahjaya.com', $3, 'FIREBASE', 'OWNER', true, true)
      RETURNING id
    `, [comp2.id, storeBerkah.id, standardPasswordHash]);

    await client.query(`
      INSERT INTO users (company_id, store_id, name, pin_hash, pin_updated_at, auth_provider, role, is_active)
      VALUES ($1, $2, 'Riko Kasir Toko', $3, NOW(), 'LOCAL_PIN', 'CASHIER', true)
    `, [comp2.id, storeBerkah.id, pin999000Hash]);

    await client.query(`
      INSERT INTO devices (company_id, store_id, device_fingerprint, device_name, registered_by, is_active, last_sync_at)
      VALUES ($1, $2, 'berkahjaya-pos-01', 'Kasir Utama Pasar Minggu', $3, true, NOW())
    `, [comp2.id, storeBerkah.id, userOwner2.rows[0].id]);

    const cat2Res = await client.query(`
      INSERT INTO categories (company_id, name)
      VALUES 
        ($1, 'Sembako & Kebutuhan Pokok'),
        ($1, 'Minuman Kemasan'),
        ($1, 'Snack & Makanan Ringan')
      RETURNING id, name
    `, [comp2.id]);
    const catSembako = cat2Res.rows.find((c: any) => c.name.startsWith('Sembako')).id;
    const catMinuman = cat2Res.rows.find((c: any) => c.name.startsWith('Minuman')).id;
    const catSnack = cat2Res.rows.find((c: any) => c.name.startsWith('Snack')).id;

    const productsData2 = [
      { name: 'Beras Pandan Wangi 5kg', barcode: '899200200001', cat: catSembako, price: 78000, minStock: 10, stock: 35, cost: 65000 },
      { name: 'Minyak Goreng Sania 2L', barcode: '899200200002', cat: catSembako, price: 34000, minStock: 15, stock: 50, cost: 29500 },
      { name: 'Gula Pasir Gulaku 1kg', barcode: '899200200003', cat: catSembako, price: 17500, minStock: 20, stock: 12, cost: 14500 }, // LOW STOCK!
      { name: 'Air Mineral Le Minerale 600ml', barcode: '899200200004', cat: catMinuman, price: 3500, minStock: 24, stock: 120, cost: 2300 },
      { name: 'Teh Botol Sosro Kotak 250ml', barcode: '899200200005', cat: catMinuman, price: 4000, minStock: 20, stock: 75, cost: 2800 },
      { name: 'Chitato Sapi Panggang 68g', barcode: '899200200006', cat: catSnack, price: 11500, minStock: 15, stock: 40, cost: 8900 },
    ];

    for (const p of productsData2) {
      const pRes = await client.query(`
        INSERT INTO products (company_id, category_id, barcode, name, selling_price, min_stock, is_active)
        VALUES ($1, $2, $3, $4, $5, $6, true)
        RETURNING id, name
      `, [comp2.id, p.cat, p.barcode, p.name, p.price, p.minStock]);
      const prod = pRes.rows[0];

      await client.query(`
        INSERT INTO product_store_costs (company_id, store_id, product_id, average_cost, last_restock_at)
        VALUES ($1, $2, $3, $4, NOW())
      `, [comp2.id, storeBerkah.id, prod.id, p.cost]);

      await client.query(`
        INSERT INTO inventory_ledger (company_id, store_id, product_id, change_type, quantity, unit_cost, notes)
        VALUES ($1, $2, $3, 'RESTOCK', $4, $5, 'Saldo awal retail demo')
      `, [comp2.id, storeBerkah.id, prod.id, p.stock, p.cost]);
    }

    await client.query('COMMIT');
    console.log('[Seed] Seeding completed successfully!');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('[Seed] Seeding failed:', error);
    throw error;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  seedDemoData()
    .then(() => {
      console.log('[Seed] Demo data ready.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed] Exiting with error:', err);
      process.exit(1);
    });
}
