import { pool } from '../src/config/db';

async function expectConstraintError(fn: () => Promise<any>, expectedConstraint: string, label: string) {
  let threw = false;
  try {
    await fn();
  } catch (err: any) {
    threw = true;
    const msg = `${err.message || ''} ${err.constraint || ''}`;
    if (!msg.includes(expectedConstraint)) {
      throw new Error(`${label}: expected constraint "${expectedConstraint}", got: ${msg}`);
    }
  }
  if (!threw) {
    throw new Error(`${label}: expected query to fail with "${expectedConstraint}", but it succeeded`);
  }
}

export async function testUsersIdentityBinding() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const compRes = await client.query(`INSERT INTO companies (name) VALUES ('Schema Test Co') RETURNING id`);
    const companyId = compRes.rows[0].id;
    const storeRes = await client.query(
      `INSERT INTO stores (company_id, name, is_default) VALUES ($1, 'Main Store', true) RETURNING id`,
      [companyId]
    );
    const storeId = storeRes.rows[0].id;

    // 1. Valid OWNER with firebase_uid + FIREBASE
    await client.query(
      `INSERT INTO users (company_id, store_id, firebase_uid, name, email, auth_provider, role, mfa_enabled)
       VALUES ($1, $2, 'fb-owner-1', 'Owner One', 'owner1@test.local', 'FIREBASE', 'OWNER', true)`,
      [companyId, storeId]
    );

    // 2. Valid MANAGER with firebase_uid + FIREBASE
    await client.query(
      `INSERT INTO users (company_id, store_id, firebase_uid, name, email, auth_provider, role, mfa_enabled)
       VALUES ($1, $2, 'fb-mgr-1', 'Manager One', 'mgr1@test.local', 'FIREBASE', 'MANAGER', true)`,
      [companyId, storeId]
    );

    // 3. Valid CASHIER with LOCAL_PIN + pin_hash + pin_updated_at
    await client.query(
      `INSERT INTO users (company_id, store_id, name, pin_hash, pin_updated_at, auth_provider, role)
       VALUES ($1, $2, 'Cashier Pin', 'argon2id-hash', NOW(), 'LOCAL_PIN', 'CASHIER')`,
      [companyId, storeId]
    );

    // 4. Invalid: OWNER without firebase_uid must fail chk_users_identity_binding
    await expectConstraintError(
      async () => {
        await client.query('SAVEPOINT sp1');
        try {
          await client.query(
            `INSERT INTO users (company_id, store_id, name, email, password_hash, auth_provider, role)
             VALUES ($1, $2, 'Bad Owner', 'badowner@test.local', 'hash', 'FIREBASE', 'OWNER')`,
            [companyId, storeId]
          );
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT sp1');
          throw e;
        }
      },
      'chk_users_identity_binding',
      'OWNER without firebase_uid'
    );

    // 5. Invalid: MANAGER with LOCAL_PIN and no firebase_uid must fail chk_users_identity_binding
    await expectConstraintError(
      async () => {
        await client.query('SAVEPOINT sp2');
        try {
          await client.query(
            `INSERT INTO users (company_id, store_id, name, pin_hash, auth_provider, role)
             VALUES ($1, $2, 'Bad Manager', 'pinhash', 'LOCAL_PIN', 'MANAGER')`,
            [companyId, storeId]
          );
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT sp2');
          throw e;
        }
      },
      'chk_users_identity_binding',
      'MANAGER with LOCAL_PIN'
    );

    // 6. Invalid: CASHIER without firebase_uid or pin_hash must fail chk_users_identity_binding
    await expectConstraintError(
      async () => {
        await client.query('SAVEPOINT sp3');
        try {
          await client.query(
            `INSERT INTO users (company_id, store_id, name, auth_provider, role)
             VALUES ($1, $2, 'Bad Cashier', 'LOCAL_PIN', 'CASHIER')`,
            [companyId, storeId]
          );
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT sp3');
          throw e;
        }
      },
      'chk_users_identity_binding',
      'CASHIER without pin_hash or firebase_uid'
    );

    await client.query('ROLLBACK');
    console.log('[T-DB-01] chk_users_identity_binding & users columns: PASSED');
  } finally {
    client.release();
  }
}

export async function testDevicesAndOrderConstraints() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const comp1Res = await client.query(`INSERT INTO companies (name) VALUES ('Device Co A') RETURNING id`);
    const comp1Id = comp1Res.rows[0].id;
    const store1Res = await client.query(
      `INSERT INTO stores (company_id, name, is_default) VALUES ($1, 'Store A', true) RETURNING id`,
      [comp1Id]
    );
    const store1Id = store1Res.rows[0].id;
    const owner1Res = await client.query(
      `INSERT INTO users (company_id, store_id, firebase_uid, name, email, auth_provider, role)
       VALUES ($1, $2, 'fb-dev-owner-a', 'Owner A', 'devownera@test.local', 'FIREBASE', 'OWNER') RETURNING id`,
      [comp1Id, store1Id]
    );
    const owner1Id = owner1Res.rows[0].id;

    const comp2Res = await client.query(`INSERT INTO companies (name) VALUES ('Device Co B') RETURNING id`);
    const comp2Id = comp2Res.rows[0].id;
    const store2Res = await client.query(
      `INSERT INTO stores (company_id, name, is_default) VALUES ($1, 'Store B', true) RETURNING id`,
      [comp2Id]
    );
    const store2Id = store2Res.rows[0].id;

    // 1. Register device in Company A
    const dev1Res = await client.query(
      `INSERT INTO devices (company_id, store_id, device_fingerprint, device_name, registered_by)
       VALUES ($1, $2, 'fp-android-001', 'Kasir Tablet 1', $3) RETURNING id`,
      [comp1Id, store1Id, owner1Id]
    );
    const device1Id = dev1Res.rows[0].id;

    // 2. Same fingerprint in Company B is allowed (tenant-scoped uniqueness)
    await client.query(
      `INSERT INTO devices (company_id, store_id, device_fingerprint, device_name)
       VALUES ($1, $2, 'fp-android-001', 'Kasir Tablet B')`,
      [comp2Id, store2Id]
    );

    // 3. Duplicate (company_id, device_fingerprint) in Company A must fail uq_company_device_fingerprint
    await expectConstraintError(
      async () => {
        await client.query('SAVEPOINT sp_dev');
        try {
          await client.query(
            `INSERT INTO devices (company_id, store_id, device_fingerprint, device_name)
             VALUES ($1, $2, 'fp-android-001', 'Duplicate Tablet')`,
            [comp1Id, store1Id]
          );
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT sp_dev');
          throw e;
        }
      },
      'uq_company_device_fingerprint',
      'Duplicate device_fingerprint within same company'
    );

    // 4. Orders.device_id FK + canonical status COMPLETED / VOIDED
    await client.query(
      `INSERT INTO orders (company_id, store_id, cashier_id, device_id, invoice_number, total_amount, payment_amount, status)
       VALUES ($1, $2, $3, $4, 'INV/TEST/001', 10000, 10000, 'COMPLETED')`,
      [comp1Id, store1Id, owner1Id, device1Id]
    );
    await client.query(
      `INSERT INTO orders (company_id, store_id, cashier_id, device_id, invoice_number, total_amount, payment_amount, status)
       VALUES ($1, $2, $3, $4, 'INV/TEST/002', 10000, 10000, 'VOIDED')`,
      [comp1Id, store1Id, owner1Id, device1Id]
    );

    // 5. Legacy 'VOID' status must be rejected by canonical orders_status_check
    await expectConstraintError(
      async () => {
        await client.query('SAVEPOINT sp_ord');
        try {
          await client.query(
            `INSERT INTO orders (company_id, store_id, cashier_id, device_id, invoice_number, total_amount, payment_amount, status)
             VALUES ($1, $2, $3, $4, 'INV/TEST/003', 10000, 10000, 'VOID')`,
            [comp1Id, store1Id, owner1Id, device1Id]
          );
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT sp_ord');
          throw e;
        }
      },
      'orders_status_check',
      'Legacy VOID status rejected'
    );

    await client.query('ROLLBACK');
    console.log('[T-DB-02] uq_company_device_fingerprint, orders.device_id & canonical VOIDED: PASSED');
  } finally {
    client.release();
  }
}

const ALL_13_TABLES = [
  'companies',
  'stores',
  'users',
  'refresh_tokens',
  'devices',
  'categories',
  'products',
  'cash_shifts',
  'orders',
  'order_items',
  'inventory_ledger',
  'product_store_costs',
  'audit_logs',
];

export async function testCrossTenantRlsIsolation() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Verify RLS is enabled on all 13 tables
    const rlsRes = await client.query(
      `SELECT relname, relrowsecurity
       FROM pg_class
       WHERE relnamespace = 'public'::regnamespace
         AND relkind = 'r'
         AND relname = ANY($1::text[])`,
      [ALL_13_TABLES]
    );
    const rlsMap = new Map<string, boolean>(rlsRes.rows.map((r: any) => [r.relname, r.relrowsecurity]));
    for (const tbl of ALL_13_TABLES) {
      if (rlsMap.get(tbl) !== true) {
        throw new Error(`RLS is not enabled on table "${tbl}"`);
      }
    }

    // 2. Seed Company A & Company B fixtures as superuser
    const compARes = await client.query(`INSERT INTO companies (name) VALUES ('RLS Tenant A') RETURNING id`);
    const compAId = compARes.rows[0].id;
    const storeARes = await client.query(
      `INSERT INTO stores (company_id, name, is_default) VALUES ($1, 'Store A', true) RETURNING id`,
      [compAId]
    );
    const storeAId = storeARes.rows[0].id;
    const userARes = await client.query(
      `INSERT INTO users (company_id, store_id, firebase_uid, name, email, auth_provider, role)
       VALUES ($1, $2, 'fb-rls-a', 'Owner A', 'rls-a@test.local', 'FIREBASE', 'OWNER') RETURNING id`,
      [compAId, storeAId]
    );
    const userAId = userARes.rows[0].id;
    await client.query(
      `INSERT INTO devices (company_id, store_id, device_fingerprint, device_name)
       VALUES ($1, $2, 'rls-fp-a', 'Device A')`,
      [compAId, storeAId]
    );

    const compBRes = await client.query(`INSERT INTO companies (name) VALUES ('RLS Tenant B') RETURNING id`);
    const compBId = compBRes.rows[0].id;
    const storeBRes = await client.query(
      `INSERT INTO stores (company_id, name, is_default) VALUES ($1, 'Store B', true) RETURNING id`,
      [compBId]
    );
    const storeBId = storeBRes.rows[0].id;
    const userBRes = await client.query(
      `INSERT INTO users (company_id, store_id, firebase_uid, name, email, auth_provider, role)
       VALUES ($1, $2, 'fb-rls-b', 'Owner B', 'rls-b@test.local', 'FIREBASE', 'OWNER') RETURNING id`,
      [compBId, storeBId]
    );
    const userBId = userBRes.rows[0].id;
    await client.query(
      `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
       VALUES ($1, 'hash-b', NOW() + INTERVAL '1 day')`,
      [userBId]
    );
    const ordBRes = await client.query(
      `INSERT INTO orders (company_id, store_id, cashier_id, invoice_number, total_amount, payment_amount, status)
       VALUES ($1, $2, $3, 'INV/RLS/B1', 15000, 15000, 'COMPLETED') RETURNING id`,
      [compBId, storeBId, userBId]
    );
    const ordBId = ordBRes.rows[0].id;

    // 3. Switch to non-superuser role inside transaction to enforce RLS
    await client.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'chryspar_rls_tester') THEN
          CREATE ROLE chryspar_rls_tester NOLOGIN NOBYPASSRLS;
        END IF;
      END $$;
      GRANT USAGE ON SCHEMA public TO chryspar_rls_tester;
      GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO chryspar_rls_tester;
    `);
    await client.query(`SET LOCAL ROLE chryspar_rls_tester`);

    // 4. Unset claims -> 0 rows visible
    await client.query(`SELECT set_config('request.jwt.claims', '', true)`);
    const noClaimCompanies = await client.query(`SELECT id FROM companies WHERE id IN ($1, $2)`, [compAId, compBId]);
    if (noClaimCompanies.rows.length !== 0) {
      throw new Error(`Expected 0 companies without JWT claim, got ${noClaimCompanies.rows.length}`);
    }

    // 5. Set Company A claim -> sees Company A only, zero Company B rows
    await client.query(
      `SELECT set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify({ companyId: compAId })]
    );

    const visibleCompanies = await client.query(`SELECT id FROM companies WHERE id IN ($1, $2)`, [compAId, compBId]);
    if (visibleCompanies.rows.length !== 1 || visibleCompanies.rows[0].id !== compAId) {
      throw new Error(`Expected only Company A visible, got ${JSON.stringify(visibleCompanies.rows)}`);
    }

    const visibleDevices = await client.query(`SELECT company_id FROM devices WHERE company_id IN ($1, $2)`, [compAId, compBId]);
    if (visibleDevices.rows.length !== 1 || visibleDevices.rows[0].company_id !== compAId) {
      throw new Error(`Expected only Company A device visible, got ${JSON.stringify(visibleDevices.rows)}`);
    }

    const leakedOrders = await client.query(`SELECT id FROM orders WHERE id = $1`, [ordBId]);
    if (leakedOrders.rows.length !== 0) {
      throw new Error(`Cross-tenant RLS leak: Company A saw Company B order ${ordBId}`);
    }

    const leakedTokens = await client.query(`SELECT id FROM refresh_tokens WHERE user_id = $1`, [userBId]);
    if (leakedTokens.rows.length !== 0) {
      throw new Error(`Cross-tenant RLS leak: Company A saw Company B refresh_token`);
    }

    // 6. Cross-tenant INSERT as Company A into Company B must be blocked by RLS WITH CHECK
    let insertBlocked = false;
    try {
      await client.query('SAVEPOINT sp_rls_insert');
      await client.query(
        `INSERT INTO stores (company_id, name, is_default) VALUES ($1, 'Hijacked Store', false)`,
        [compBId]
      );
    } catch (err: any) {
      await client.query('ROLLBACK TO SAVEPOINT sp_rls_insert');
      if (err.code === '42501') {
        insertBlocked = true;
      } else {
        throw err;
      }
    }
    if (!insertBlocked) {
      throw new Error('Cross-tenant INSERT into stores was NOT blocked by RLS');
    }

    await client.query('ROLLBACK');
    console.log('[T-DB-03] Cross-tenant RLS isolation on all 13 tables: PASSED');
  } finally {
    client.release();
  }
}

export async function runSchemaRlsTests() {
  console.log('\n========================================');
  console.log('--- EXECUTING SCHEMA, CONSTRAINTS & RLS TESTS ---');
  console.log('========================================');
  await testUsersIdentityBinding();
  await testDevicesAndOrderConstraints();
  await testCrossTenantRlsIsolation();
}

if (require.main === module) {
  runSchemaRlsTests()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[FATAL] Schema/RLS test failed:', err);
      process.exit(1);
    });
}
