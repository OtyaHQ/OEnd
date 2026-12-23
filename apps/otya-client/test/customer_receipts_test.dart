import 'package:flutter_test/flutter_test.dart';
import '../lib/customer_receipts.dart';

void main() {
  final receipt = <String, dynamic>{
    'receiptNumber': 'R3', 'kind': 'AGENCY_SERVICE', 'amountUGX': 1000,
    'currency': 'UGX', 'issuedAt': '2026-12-22 09:00:00',
    'receiptStatus': 'ISSUED', 'agencyStatus': 'REVERSED',
  };
  test('Otya receipt preserves reversed local record status', () {
    final page = ReceiptPage.fromJson({'data': [receipt], 'hasMore': false});
    expect(page.receipts.single.agencyStatus, 'REVERSED');
    expect(page.receipts.single.amount, 1000);
  });
  test('automatic receipt consent is strictly parsed', () {
    final p = ReceiptPreference.fromJson({'ok': true, 'enabled': true, 'eligible': true, 'available': true});
    expect(p.enabled, isTrue);
    expect(() => ReceiptPreference.fromJson({'ok': true, 'enabled': 'true'}), throwsFormatException);
  });
  test('reject unrelated wallet records and invalid money formats', () {
    expect(() => ReceiptPage.fromJson({'data': [{'phone': 'example', 'balance': 99}], 'hasMore': false}), throwsFormatException);
    expect(() => ReceiptSummary.fromJson({...receipt, 'amountUGX': '1000'}), throwsFormatException);
    expect(() => ReceiptSummary.fromJson({...receipt, 'kind': 'PERSONAL_WALLET'}), throwsFormatException);
  });
}
