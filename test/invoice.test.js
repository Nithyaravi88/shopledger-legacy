var assert = require('node:assert/strict');
var test = require('node:test');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');
var reports = require('../lib/reports');

function billedOrder(items, coupon) {
  var totals = pricing.computeTotals(items, coupon);
  // Keep the stored shape used by POST /api/orders.
  return {
    id: 1001,
    date: '15/01/2025',
    customer: 'Walk-in',
    status: 'completed',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

function discountedOrder() {
  return billedOrder([
    { id: 1, name: 'Rice', hsn: '1006', qty: 2, price: 600 },
    { id: 2, name: 'Ghee', hsn: '0405', qty: 1, price: 800 }
  ], 'SAVE10');
}

test('invoice matches billed totals and GST breakdown for a capped coupon and mixed HSN slabs', function () {
  var order = discountedOrder();
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(figures.total, order.total);
  assert.equal(figures.subtotal, order.subtotal);
  assert.equal(figures.discount, order.discount);
  assert.equal(figures.tax, order.tax);
  assert.deepEqual([figures.cgst, figures.sgst], [72.15, 72.15]);
  assert.deepEqual(figures.rows.map(function (row) {
    return [row.hsn, row.line, row.gstPercent, row.lineTax];
  }), [['1006', 1200, 5, 55.50], ['0405', 800, 12, 88.80]]);
});

test('checkout allocates the capped coupon before applying each HSN GST rate', function () {
  var order = discountedOrder();
  var totals = pricing.computeTotals(order.items, order.coupon);

  assert.equal(totals.subtotal, 2000);
  assert.equal(totals.discount, 150);
  assert.equal(totals.taxable, 1850);
  assert.deepEqual(totals.lines.map(function (line) {
    return [line.discount, line.taxable, line.gstPercent, line.tax];
  }), [[90, 1110, 5, 55.50], [60, 740, 12, 88.80]]);
  assert.deepEqual([totals.tax, totals.cgst, totals.sgst, totals.total],
    [144.30, 72.15, 72.15, 1994.30]);
});

test('printable invoice shows billed GST and total without a mismatch notice', function () {
  var html = invoice.render(discountedOrder());

  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹144\.30/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹1994\.30/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('invoice rounds GST per line like checkout', function () {
  var order = billedOrder([
    { id: 1, name: 'Small item A', qty: 1, price: 0.03 },
    { id: 2, name: 'Small item B', qty: 1, price: 0.03 }
  ]);
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.tax, 0.02);
  assert.equal(order.total, 0.08);
  assert.deepEqual(figures.rows.map(function (row) { return row.lineTax; }), [0.01, 0.01]);
  assert.deepEqual([figures.tax, figures.cgst, figures.sgst, figures.total],
    [0.02, 0.01, 0.01, 0.08]);
});

test('invoice matches checkout when both use default GST and there is no coupon', function () {
  var order = billedOrder([{ id: 1, name: 'Tea', hsn: '0902', qty: 2, price: 50 }]);
  var figures = invoice.computeInvoiceFigures(order);

  assert.equal(order.total, 118);
  assert.deepEqual([figures.tax, figures.cgst, figures.sgst, figures.total], [18, 9, 9, 118]);
  assert.doesNotMatch(invoice.render(order), /Accountant Reconciliation Notice/);
});

test('CURRENT BEHAVIOUR: a GST-only mismatch appears in reconciliation but triggers no invoice notice', function () {
  var order = {
    id: 1003,
    date: '15/01/2025',
    status: 'completed',
    items: [{ id: 1, name: 'Tea', hsn: '0902', qty: 1, price: 100 }],
    subtotal: 100,
    discount: 0,
    tax: 17.99,
    total: 118
  };
  var result = reports.getGstReconciliation({ orders: [order] });
  var row = result.rows[0];

  assert.equal(result.mismatchCount, 1);
  assert.equal(result.totalDelta, 0);
  assert.equal(row.matched, false);
  assert.equal(row.ledgerTax, 17.99);
  assert.equal(row.invoiceTax, 18);
  assert.equal(row.ledgerTotal, row.invoiceTotal);
  assert.doesNotMatch(invoice.render(order), /Accountant Reconciliation Notice/);
});

test('reconciliation matches billed and invoice figures and skips cancelled orders', function () {
  var order = discountedOrder();
  var cancelled = Object.assign({}, order, { id: 1002, status: 'cancelled' });

  assert.deepEqual(reports.getGstReconciliation({ orders: [order, cancelled] }), {
    totalChecked: 1,
    mismatchCount: 0,
    totalDelta: 0,
    rows: [{
      orderId: 1001,
      date: '15/01/2025',
      customer: 'Walk-in',
      coupon: 'SAVE10',
      ledgerSubtotal: 2000,
      ledgerDiscount: 150,
      ledgerTax: 144.30,
      ledgerTotal: 1994.30,
      invoiceDiscount: 150,
      invoiceTax: 144.30,
      invoiceTotal: 1994.30,
      delta: 0,
      matched: true
    }]
  });
});
