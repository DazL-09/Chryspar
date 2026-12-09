import { runE2ECmsTests } from './e2e_cms.test';
import { runBatchSyncTests } from './batch_sync.test';
import { runBlindShiftTests } from './blind_shift.test';
import { runNegativeStockTests } from './negative_stock.test';
import { runInventoryLedgerTests } from './inventory_ledger.test';
import { runVoidAndAuditTests } from './void_order.test';
import { runReportsAndAuditTests } from './reports_audit.test';
import { runSchemaRlsTests } from './schema_rls.test';
import { runAuthFirebaseMfaTests } from './auth_firebase_mfa.test';
import { runCatalogSyncTests } from './catalog_sync.test';
import { runDevicePinLockoutTests } from './device_pin_lockout.test';
import { runDeviceAutoRegisterTests } from './device_autoregister.test';
import { runMediaUploadTests } from './media_upload.test';
import { runMediaServiceUnitTests } from './media_service_unit.test';
import { request } from './test_helper';

async function main() {
  console.log('======================================================================');
  console.log('  CHRYSPAR AUTOMATED VERIFICATION SUITE (ADR-001 s.d. ADR-013)');
  console.log('======================================================================');
  const startTime = Date.now();

  try {
    // Media uploader service-level regression test (no DB/server required)
    await runMediaServiceUnitTests();

    // 0. Schema, Constraints & Supabase RLS Foundation (T-DB-01, T-DB-02, T-DB-03)
    await runSchemaRlsTests();

    // 0b. Verify backend health
    const health = await request('/health');
    if (health.status !== 200) {
      throw new Error(`Server at ${health.status} is not healthy: ${JSON.stringify(health.data)}`);
    }
    console.log('[Setup] Server health check OK (200 OK)');

    // 0c. Firebase Auth, Atomic Onboard & TOTP MFA Gate (T-AUTH-01..T-AUTH-05)
    await runAuthFirebaseMfaTests();

    // 1. E2E Setup & Tenant Isolation
    const { tokenA, storeAId, catAId, prodAId, tokenB, storeBId } = await runE2ECmsTests();

    // 1b. Device Binding, Store Staff Sync, Argon2id PIN & 5-Attempt Lockout
    const deviceFingerprint = await runDevicePinLockoutTests(tokenA, storeAId, tokenB, storeBId);

    // 1b2. Device auto-registration from verified claims (ADR-0003 / issue #12)
    await runDeviceAutoRegisterTests(tokenA, storeAId, storeBId);

    // 1c. Catalog, Barcode & Delta Sync Tests
    await runCatalogSyncTests(tokenA, storeAId, catAId);

    // Create a 2nd product for batch tests
    const prodA2Res = await request('/api/v1/products', {
      method: 'POST',
      token: tokenA,
      body: {
        name: 'Produk Alpha Kedua',
        barcode: `899${Date.now().toString().slice(-6)}`,
        category_id: catAId,
        selling_price: 25000,
        min_stock: 5,
        initial_stock: 30,
        initial_cost: 12000,
        store_id: storeAId,
      },
    });
    const prodA2Id = prodA2Res.data.data.id;

    // 2. Pilar 1: Batch Sync Tests (T-SYNC-01, T-SYNC-02, T-SYNC-03)
    await runBatchSyncTests(tokenA, storeAId, [prodAId, prodA2Id], deviceFingerprint);

    // 3. Pilar 2: Blind Shift Reconciliation Tests (T-SHFT-01, T-SHFT-02)
    await runBlindShiftTests(tokenA, storeAId, prodAId, deviceFingerprint);

    // 4. Pilar 3: Inventory Ledger & Negative Stock (T-INVN-01, T-INVN-02)
    await runNegativeStockTests(tokenA, storeAId, catAId, deviceFingerprint);

    // 4b. Issue #6: Inventory Ledger, Moving Avg HPP & Anomaly Review
    await runInventoryLedgerTests(tokenA, storeAId, catAId, tokenB, storeBId, deviceFingerprint);

    // 5. Void Order & Audit Log (T-VOID-01, T-AUDT-01)
    await runVoidAndAuditTests(tokenA, storeAId, catAId, deviceFingerprint);

    // 6. Navigation, Financial Reports & Audit Log System (T-NAV-01, T-REP-01, T-REP-02, T-AUD-01)
    await runReportsAndAuditTests(tokenA, storeAId, tokenB, storeBId);

    // 7. Unified Media Upload & QRIS Proof Tests
    await runMediaUploadTests(tokenA, storeAId, prodAId, storeBId);

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log('\n======================================================================');
    console.log(`  ALL 14 CORE VERIFICATION GATES PASSED SUCCESSFULLY in ${duration}s!`);
    console.log('======================================================================');
    console.log('| Test ID   | Skenario Uji                         | Hasil   |');
    console.log('|-----------|--------------------------------------|---------|');
    console.log('| T-SYNC-01 | Batch Sync Normal (Shift + Orders)   | PASSED  |');
    console.log('| T-SYNC-02 | UUID Idempotency (Deduplication)     | PASSED  |');
    console.log('| T-SYNC-03 | Poison Pill Isolation (Savepoint)    | PASSED  |');
    console.log('| T-SHFT-01 | Blind Shift Balanced (Variance = 0)  | PASSED  |');
    console.log('| T-SHFT-02 | Blind Shift Shortage (Kas Minus)     | PASSED  |');
    console.log('| T-INVN-01 | Moving Avg HPP Snapshot Lock         | PASSED  |');
    console.log('| T-INVN-02 | Negative Stock Aggregation Flag      | PASSED  |');
    console.log('| T-VOID-01 | Void Order & Reversal Ledger         | PASSED  |');
    console.log('| T-AUDT-01 | Master Price Change Audit Trail      | PASSED  |');
    console.log('| T-AUDT-02 | Manual Stock Adjustment Audit Trail  | PASSED  |');
    console.log('| T-NAV-01  | Categorized Modular Sidebar Nav      | PASSED  |');
    console.log('| T-REP-01  | Financial Summary Aggregation        | PASSED  |');
    console.log('| T-REP-02  | Multi-Tenant Report Isolation        | PASSED  |');
    console.log('| T-AUD-01  | Audit Logs Endpoint & Actor Provenance| PASSED  |');
    console.log('| T-DB-01   | Users Identity Binding Constraint    | PASSED  |');
    console.log('| T-DB-02   | Device Uniqueness & Canonical VOIDED | PASSED  |');
    console.log('| T-DB-03   | Cross-Tenant RLS Isolation (13 tbls) | PASSED  |');
    console.log('======================================================================\n');
    process.exit(0);
  } catch (err: any) {
    console.error('\n[FATAL] Verification Suite Failed:', err);
    process.exit(1);
  }
}

main();
