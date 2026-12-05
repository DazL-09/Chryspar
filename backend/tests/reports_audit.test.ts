import { request, generateUUID } from './test_helper';
import assert from 'assert';
import fs from 'fs';
import path from 'path';

export async function runReportsAndAuditTests(
  tokenA: string,
  storeAId: string,
  tokenB: string,
  storeBId: string
) {
  console.log('\n--- Running Reports & Audit Log Verification Gates (T-NAV-01, T-REP-01, T-REP-02, T-AUD-01) ---');

  // =========================================================================
  // Gate 1: T-NAV-01 - Categorized Sidebar Rendering & Navigation Integrity
  // =========================================================================
  console.log('\n[T-NAV-01] Validating Modular Navigation Configuration...');
  const navConfigFile = path.resolve(__dirname, '../../frontend/src/config/navigation.ts');
  assert(fs.existsSync(navConfigFile), 'Navigation config file must exist at frontend/src/config/navigation.ts');
  const navContent = fs.readFileSync(navConfigFile, 'utf-8');

  // Verify 5 distinct groups are defined
  const expectedGroups = [
    'IKHTISAR',
    'TRANSAKSI & OPERASIONAL',
    'KATALOG & PERSEDIAAN',
    'LAPORAN & AUDIT',
    'PENGATURAN',
  ];
  for (const group of expectedGroups) {
    assert(navContent.includes(group), `Sidebar navigation must include group '${group}'`);
  }

  // Verify all 10 core routes are defined
  const expectedHrefs = [
    '/',
    '/orders',
    '/shifts',
    '/needs-review',
    '/products',
    '/categories',
    '/reports',
    '/audit-logs',
    '/staff',
    '/stores',
  ];
  for (const href of expectedHrefs) {
    assert(navContent.includes(`'${href}'`), `Sidebar navigation must include route '${href}'`);
  }
  console.log('  -> PASS: T-NAV-01 verified. 5 functional groups and 10 active routes present in config.');

  // =========================================================================
  // Gate 2: T-REP-01 - Financial Summary Report Calculation Integrity
  // =========================================================================
  console.log('\n[T-REP-01] Validating Financial Summary Report Calculation...');
  const reportRes = await request(`/api/v1/reports/summary?store_id=${storeAId}`, {
    method: 'GET',
    token: tokenA,
  });

  assert.strictEqual(reportRes.status, 200, `Expected 200 OK from /reports/summary, got ${reportRes.status}`);
  const reportData = reportRes.data.data;
  assert(typeof reportData.gross_sales === 'number', 'gross_sales must be a number');
  assert(typeof reportData.total_cogs === 'number', 'total_cogs must be a number');
  assert(typeof reportData.gross_profit === 'number', 'gross_profit must be a number');
  assert(typeof reportData.profit_margin_pct === 'number', 'profit_margin_pct must be a number');

  // Validate math integrity: gross_profit = gross_sales - total_cogs
  const calculatedProfit = reportData.gross_sales - reportData.total_cogs;
  assert.strictEqual(
    reportData.gross_profit,
    calculatedProfit,
    `Gross profit (${reportData.gross_profit}) must equal gross_sales (${reportData.gross_sales}) - total_cogs (${reportData.total_cogs})`
  );

  if (reportData.gross_sales > 0) {
    const expectedMargin = Number(((reportData.gross_profit / reportData.gross_sales) * 100).toFixed(1));
    assert.strictEqual(
      reportData.profit_margin_pct,
      expectedMargin,
      `Profit margin pct (${reportData.profit_margin_pct}) must match calculated margin (${expectedMargin})`
    );
  }

  // Validate payment methods array & top selling products structure
  assert(Array.isArray(reportData.paymentMethods), 'paymentMethods must be an array');
  assert(Array.isArray(reportData.topSellingProducts), 'topSellingProducts must be an array');

  console.log(`  -> Summary metrics: Gross Sales: Rp ${reportData.gross_sales.toLocaleString()}, COGS: Rp ${reportData.total_cogs.toLocaleString()}, Gross Profit: Rp ${reportData.gross_profit.toLocaleString()}, Margin: ${reportData.profit_margin_pct}%`);
  console.log('  -> PASS: T-REP-01 verified. Financial report aggregates accurately per spec formula.');

  // =========================================================================
  // Gate 3: T-REP-02 - Multi-Tenant Isolation for Financial Reports (ADR-003)
  // =========================================================================
  console.log('\n[T-REP-02] Validating Multi-Tenant Isolation on /api/v1/reports/summary...');
  // Company A token accessing Company B store ID
  const crossTenantReportRes = await request(`/api/v1/reports/summary?store_id=${storeBId}`, {
    method: 'GET',
    token: tokenA,
  });

  assert(
    crossTenantReportRes.status === 404 || crossTenantReportRes.status === 403,
    `Cross-tenant access must return 404 or 403, got ${crossTenantReportRes.status}`
  );
  console.log(`  -> Cross-tenant query rejected with status: ${crossTenantReportRes.status} (${crossTenantReportRes.data?.message || 'Access Denied'})`);
  console.log('  -> PASS: T-REP-02 verified. Multi-tenant store ownership strictly enforced.');

  // =========================================================================
  // Gate 4: T-AUD-01 - Audit Log Retrieval & Content Verification
  // =========================================================================
  console.log('\n[T-AUD-01] Validating Audit Logs Endpoint & Retrieval (/api/v1/audit-logs)...');
  const auditRes = await request('/api/v1/audit-logs?limit=50', {
    method: 'GET',
    token: tokenA,
  });

  assert.strictEqual(auditRes.status, 200, `Expected 200 OK from /audit-logs, got ${auditRes.status}`);
  assert(Array.isArray(auditRes.data.data), 'Audit logs response data must be an array');
  assert(auditRes.data.data.length > 0, 'Audit logs must contain recorded audit events');

  // Verify structure of the latest audit record
  const latestLog = auditRes.data.data[0];
  assert(latestLog.id, 'Audit log must have an id');
  assert(latestLog.action, 'Audit log must have an action');
  assert(latestLog.entity, 'Audit log must have an entity');
  assert(latestLog.created_at, 'Audit log must have created_at timestamp');
  assert(latestLog.actor_email, 'Audit log must have actor_email');

  console.log(`  -> Latest Audit Record: Action=${latestLog.action}, Entity=${latestLog.entity}, Actor=${latestLog.actor_email} (${latestLog.actor_role}), Timestamp=${latestLog.created_at}`);
  console.log('  -> PASS: T-AUD-01 verified. Audit logs recorded and surfaced with full actor provenance.');
}
