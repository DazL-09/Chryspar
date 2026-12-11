import 'dart:io';
import 'dart:typed_data';
import 'package:intl/intl.dart';
import 'package:path_provider/path_provider.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:printing/printing.dart';
import 'package:share_plus/share_plus.dart';
import '../core/utils/currency_formatter.dart';

class ReceiptLineItem {
  final String name;
  final int quantity;
  final int unitPrice;
  final int subtotal;

  const ReceiptLineItem({
    required this.name,
    required this.quantity,
    required this.unitPrice,
    required this.subtotal,
  });
}

class ReceiptTaxItem {
  final String name;
  final int rateBps;
  final String taxMode;
  final int amount;

  const ReceiptTaxItem({
    required this.name,
    required this.rateBps,
    required this.taxMode,
    required this.amount,
  });
}

class ReceiptData {
  final String storeName;
  final String cashierName;
  final String? customerName;
  final String invoiceNumber;
  final DateTime createdAt;
  final String paymentMethod;
  final int? subtotal;
  final int taxAmount;
  final List<ReceiptTaxItem> taxLines;
  final int totalAmount;
  final int paymentAmount;
  final int changeAmount;
  final List<ReceiptLineItem> items;

  const ReceiptData({
    required this.storeName,
    required this.cashierName,
    this.customerName,
    required this.invoiceNumber,
    required this.createdAt,
    required this.paymentMethod,
    this.subtotal,
    this.taxAmount = 0,
    this.taxLines = const [],
    required this.totalAmount,
    required this.paymentAmount,
    required this.changeAmount,
    required this.items,
  });
}

class ReceiptService {
  Future<Uint8List> generateReceiptPdf(ReceiptData receipt) async {
    final doc = pw.Document();
    final dateStr = DateFormat('dd/MM/yyyy HH:mm').format(receipt.createdAt);

    doc.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.roll80,
        margin: const pw.EdgeInsets.all(12),
        build: (context) {
          return pw.Column(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Center(
                child: pw.Text(
                  receipt.storeName,
                  style: pw.TextStyle(fontSize: 13, fontWeight: pw.FontWeight.bold),
                ),
              ),
              pw.SizedBox(height: 4),
              pw.Center(
                child: pw.Text(
                  'Struk Pembayaran',
                  style: const pw.TextStyle(fontSize: 9),
                ),
              ),
              pw.Divider(thickness: 0.5),
              pw.Text('No: ${receipt.invoiceNumber}', style: const pw.TextStyle(fontSize: 8)),
              pw.Text('Tgl: $dateStr', style: const pw.TextStyle(fontSize: 8)),
              pw.Text('Kasir: ${receipt.cashierName}', style: const pw.TextStyle(fontSize: 8)),
              if ((receipt.customerName ?? '').isNotEmpty)
                pw.Text('Pelanggan: ${receipt.customerName}', style: const pw.TextStyle(fontSize: 8)),
              pw.Divider(thickness: 0.5),
              ...receipt.items.map(
                (item) => pw.Padding(
                  padding: const pw.EdgeInsets.symmetric(vertical: 2),
                  child: pw.Column(
                    crossAxisAlignment: pw.CrossAxisAlignment.start,
                    children: [
                      pw.Text(item.name, style: pw.TextStyle(fontSize: 9, fontWeight: pw.FontWeight.bold)),
                      pw.Row(
                        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
                        children: [
                          pw.Text(
                            '${item.quantity} x ${CurrencyFormatter.format(item.unitPrice)}',
                            style: const pw.TextStyle(fontSize: 8),
                          ),
                          pw.Text(
                            CurrencyFormatter.format(item.subtotal),
                            style: const pw.TextStyle(fontSize: 8),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              pw.Divider(thickness: 0.5),
              if (receipt.taxAmount > 0) ...[
                _pdfRow('Subtotal (DPP)', CurrencyFormatter.format(receipt.subtotal ?? receipt.totalAmount)),
                for (final t in receipt.taxLines)
                  _pdfRow(
                    '${t.name} (${(t.rateBps / 100).toStringAsFixed(2).replaceAll(RegExp(r'\.?0+$'), '')}%)',
                    CurrencyFormatter.format(t.amount),
                  ),
              ],
              _pdfRow('Total', CurrencyFormatter.format(receipt.totalAmount), bold: true),
              _pdfRow('Metode', receipt.paymentMethod),
              if (receipt.paymentMethod == 'CASH') ...[
                _pdfRow('Tunai', CurrencyFormatter.format(receipt.paymentAmount)),
                _pdfRow('Kembali', CurrencyFormatter.format(receipt.changeAmount)),
              ],
              pw.SizedBox(height: 8),
              pw.Center(
                child: pw.Text(
                  'Terima kasih atas kunjungan Anda!',
                  style: const pw.TextStyle(fontSize: 8),
                ),
              ),
            ],
          );
        },
      ),
    );

    return doc.save();
  }

  pw.Widget _pdfRow(String label, String value, {bool bold = false}) {
    final style = pw.TextStyle(
      fontSize: bold ? 10 : 8,
      fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal,
    );
    return pw.Padding(
      padding: const pw.EdgeInsets.symmetric(vertical: 1),
      child: pw.Row(
        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
        children: [
          pw.Text(label, style: style),
          pw.Text(value, style: style),
        ],
      ),
    );
  }

  Future<void> printReceipt(ReceiptData receipt) async {
    final pdfBytes = await generateReceiptPdf(receipt);
    await Printing.layoutPdf(
      name: 'Struk_${receipt.invoiceNumber.replaceAll('/', '_')}.pdf',
      onLayout: (_) async => pdfBytes,
    );
  }

  Future<void> shareReceiptPdf(ReceiptData receipt) async {
    final pdfBytes = await generateReceiptPdf(receipt);
    final tempDir = await getTemporaryDirectory();
    final safeInvoice = receipt.invoiceNumber.replaceAll('/', '_');
    final file = File('${tempDir.path}/Struk_$safeInvoice.pdf');
    await file.writeAsBytes(pdfBytes, flush: true);

    await Share.shareXFiles(
      [XFile(file.path, mimeType: 'application/pdf')],
      subject: 'Struk ${receipt.invoiceNumber}',
      text: 'Struk pembayaran ${receipt.storeName} (${receipt.invoiceNumber}) - Total ${CurrencyFormatter.format(receipt.totalAmount)}',
    );
  }
}
