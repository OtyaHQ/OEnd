import 'dart:convert';
import 'dart:io';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'client_auth.dart';

class ReceiptSummary {
  const ReceiptSummary(this.number, this.kind, this.amount, this.date, this.status, this.agencyStatus);
  final String number, kind, date, status;
  final String? agencyStatus;
  final int amount;

  factory ReceiptSummary.fromJson(dynamic value) {
    if (value is! Map<String, dynamic> ||
        value['receiptNumber'] is! String ||
        !['RETAIL_SALE', 'AGENCY_SERVICE'].contains(value['kind']) ||
        value['amountUGX'] is! int || (value['amountUGX'] as int) < 0 ||
        value['currency'] != 'UGX' || value['issuedAt'] is! String ||
        !['ISSUED', 'VOIDED'].contains(value['receiptStatus']) ||
        ![null, 'NOT_CHECKED', 'PENDING', 'SUCCEEDED', 'FAILED', 'UNKNOWN', 'REVERSED'].contains(value['agencyStatus'])) {
      throw const FormatException('Invalid receipt');
    }
    return ReceiptSummary(value['receiptNumber'] as String, value['kind'] as String,
        value['amountUGX'] as int, value['issuedAt'] as String,
        value['receiptStatus'] as String, value['agencyStatus'] as String?);
  }
}

class ReceiptPage {
  const ReceiptPage(this.receipts, this.hasMore);
  final List<ReceiptSummary> receipts;
  final bool hasMore;
  factory ReceiptPage.fromJson(dynamic value) {
    if (value is! Map<String, dynamic> || value['data'] is! List ||
        (value['data'] as List).length > 100 || value['hasMore'] is! bool) {
      throw const FormatException('Invalid receipt page');
    }
    return ReceiptPage((value['data'] as List).map(ReceiptSummary.fromJson).toList(growable: false),
        value['hasMore'] as bool);
  }
}

Future<ReceiptPage> fetchReceipts(ClientSession session) async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  try {
    final request = await client.getUrl(Uri.parse('https://api.otya.site/v1/client/receipts')).timeout(const Duration(seconds: 10));
    request.followRedirects = false;
    request.headers.set(HttpHeaders.authorizationHeader, 'Bearer ${session.accessToken}');
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    final response = await request.close().timeout(const Duration(seconds: 15));
    if (response.statusCode != 200) throw AuthFailure('receipt_${response.statusCode}');
    final bytes = <int>[];
    await for (final chunk in response.timeout(const Duration(seconds: 15))) {
      bytes.addAll(chunk);
      if (bytes.length > 262144) throw const FormatException('Response too large');
    }
    return ReceiptPage.fromJson(jsonDecode(utf8.decode(bytes)));
  } finally {
    client.close(force: true);
  }
}

Future<String> createReceiptPairing(ClientSession session) async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  try {
    final request = await client.postUrl(Uri.parse('https://api.otya.site/v1/client/receipt-pairing')).timeout(const Duration(seconds: 10));
    request.followRedirects = false;
    request.headers.set(HttpHeaders.authorizationHeader, 'Bearer ${session.accessToken}');
    request.headers.contentType = ContentType.json;
    request.write('{}');
    final response = await request.close().timeout(const Duration(seconds: 15));
    if (response.statusCode != 201) throw AuthFailure('receipt_${response.statusCode}');
    final bytes = <int>[];
    await for (final chunk in response.timeout(const Duration(seconds: 15))) {
      bytes.addAll(chunk);
      if (bytes.length > 2048) throw const FormatException('Response too large');
    }
    final data = jsonDecode(utf8.decode(bytes));
    if (data is! Map<String, dynamic> || data['code'] is! String ||
        !RegExp(r'^[0-9a-f]{32}$').hasMatch(data['code'] as String) ||
        data['expiresInSeconds'] != 300) throw const FormatException('Invalid code');
    return data['code'] as String;
  } finally {
    client.close(force: true);
  }
}

class CustomerReceipts extends StatefulWidget {
  const CustomerReceipts({super.key, required this.session});
  final ClientSession session;
  @override
  State<CustomerReceipts> createState() => _CustomerReceiptsState();
}

class _CustomerReceiptsState extends State<CustomerReceipts> {
  late Future<ReceiptPage> page = fetchReceipts(widget.session);
  bool creatingCode = false;
  Future<void> showPairingCode() async {
    if (creatingCode) return;
    setState(() => creatingCode = true);
    try {
      final code = await createReceiptPairing(widget.session);
      if (!mounted) return;
      await showDialog<void>(context: context, builder: (context) => AlertDialog(
        title: const Text('Link an Otya receipt'),
        content: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Show this one-time code only to the Otya staff member handling your purchase. It expires in five minutes.'),
          const SizedBox(height: 12),
          SelectableText(code, style: const TextStyle(fontFamily: 'monospace', fontSize: 18)),
          const SizedBox(height: 12),
          const Text('Never share your mobile money PIN or verification OTP.'),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('Done'))],
      ));
      if (mounted) setState(() => page = fetchReceipts(widget.session));
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not create a receipt code. Verify your account and try again.')));
    } finally {
      if (mounted) setState(() => creatingCode = false);
    }
  }
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('My Otya receipts')),
    body: FutureBuilder<ReceiptPage>(
      future: page,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) {
          return const Center(child: CircularProgressIndicator());
        }
        final data = snapshot.data;
        if (data == null) {
          final error = snapshot.error;
          final message = error is AuthFailure && error.code == 'receipt_403'
              ? 'Verify your account and phone number to see your Otya receipts.'
              : error is AuthFailure && error.code == 'receipt_401'
                  ? 'Sign in again to see your Otya receipts.'
                  : 'Otya receipts are temporarily unavailable.';
          return Center(child: Padding(padding: const EdgeInsets.all(20), child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [Text(message), TextButton(onPressed: () => setState(() => page = fetchReceipts(widget.session)), child: const Text('Try again'))],
          )));
        }
        return ListView(padding: const EdgeInsets.all(16), children: [
          FilledButton(onPressed: creatingCode ? null : showPairingCode, child: Text(creatingCode ? 'Creating code…' : 'Link an Otya receipt')),
          OutlinedButton(onPressed: () => setState(() => page = fetchReceipts(widget.session)), child: const Text('Refresh receipts')),
          const Text('Only receipts linked to your Otya account appear here. This is not your mobile money wallet history.'),
          if (data.receipts.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 20), child: Text('No linked Otya receipts yet.')),
          for (final r in data.receipts) Card(child: ListTile(
            title: Text('UGX ${r.amount}'),
            subtitle: Text('${r.kind == 'RETAIL_SALE' ? 'Shop purchase' : 'Agency service'} · ${r.number}\n${r.date}\n${r.status == 'VOIDED' ? 'Receipt voided' : 'Receipt issued'}${r.agencyStatus == null ? '' : '\nOtya record: ${r.agencyStatus!.toLowerCase()}'}'),
            isThreeLine: true,
          )),
          if (data.hasMore) const Text('Showing the latest 100 receipts. Contact Otya for older receipts.'),
        ]);
      },
    ),
  );
}
