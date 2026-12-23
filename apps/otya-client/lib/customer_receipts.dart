import 'dart:async';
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

class ReceiptPreference {
  const ReceiptPreference(this.enabled, this.eligible, this.available);
  final bool enabled, eligible, available;
  factory ReceiptPreference.fromJson(dynamic data) {
    if (data is! Map<String, dynamic> || data['ok'] != true ||
        data['enabled'] is! bool || data['eligible'] is! bool || data['available'] is! bool) {
      throw const FormatException('Invalid receipt preference');
    }
    return ReceiptPreference(data['enabled'] as bool, data['eligible'] as bool, data['available'] as bool);
  }
}

Future<ReceiptPreference> receiptPreference(ClientSession session, {bool? enabled}) async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  try {
    final request = await client.openUrl(enabled == null ? 'GET' : 'PATCH',
      Uri.parse('https://api.otya.site/v1/auth/client/receipts/preference')).timeout(const Duration(seconds: 10));
    request.followRedirects = false;
    request.headers.set(HttpHeaders.authorizationHeader, 'Bearer ${session.accessToken}');
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    if (enabled != null) {
      request.headers.contentType = ContentType.json;
      request.write(jsonEncode({'enabled': enabled}));
    }
    final response = await request.close().timeout(const Duration(seconds: 15));
    if (response.statusCode != 200) throw AuthFailure('receipt_${response.statusCode}');
    final bytes = <int>[];
    await for (final chunk in response.timeout(const Duration(seconds: 15))) {
      bytes.addAll(chunk);
      if (bytes.length > 2048) throw const FormatException('Response too large');
    }
    return ReceiptPreference.fromJson(jsonDecode(utf8.decode(bytes)));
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
  ReceiptPreference? preference;
  ReceiptPage? page;
  bool loading = false, saving = false, loadFailed = false, preferenceFailed = false;
  Timer? refreshTimer;

  @override
  void initState() {
    super.initState();
    unawaited(refreshPreference());
    unawaited(refreshReceipts());
    refreshTimer = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted && (ModalRoute.of(context)?.isCurrent ?? false) &&
          WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed) {
        unawaited(refreshReceipts());
      }
    });
  }

  @override
  void dispose() {
    refreshTimer?.cancel();
    super.dispose();
  }

  Future<void> refreshPreference({bool? enabled}) async {
    if (saving) return;
    setState(() => saving = true);
    try {
      final result = await receiptPreference(widget.session, enabled: enabled);
      if (mounted) setState(() { preference = result; preferenceFailed = false; });
    } catch (_) {
      if (mounted) setState(() => preferenceFailed = true);
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> refreshReceipts() async {
    if (loading) return;
    setState(() => loading = true);
    try {
      final result = await fetchReceipts(widget.session);
      if (mounted) setState(() { page = result; loadFailed = false; });
    } catch (e) {
      if (mounted) setState(() {
        loadFailed = true;
        // Never retain account data on expired/revoked access.
        if (e is AuthFailure && ['receipt_401','receipt_403'].contains(e.code)) page = null;
      });
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final pref = preference;
    final data = page;
    return Scaffold(
      appBar: AppBar(title: const Text('My Otya receipts')),
      body: RefreshIndicator(
        onRefresh: () async { await Future.wait([refreshReceipts(), refreshPreference()]); },
        child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), children: [
          Card(child: Column(children: [
            SwitchListTile(
              title: const Text('Automatic digital receipts'),
              subtitle: Text(pref == null || preferenceFailed ? 'Check your receipt settings.'
                : !pref.available ? 'Automatic delivery is not yet available.'
                : !pref.eligible ? 'Verify your email and phone to enable delivery.'
                : pref.enabled ? 'Tell the cashier your verified phone number when requesting a digital receipt.'
                : 'Enable to receive future receipts when you provide your verified phone number.'),
              value: pref?.enabled ?? false,
              onChanged: saving || preferenceFailed || pref == null || (!pref.enabled && (!pref.available || !pref.eligible)) ? null
                : (value) => unawaited(refreshPreference(enabled: value)),
            ),
            if (preferenceFailed) TextButton(onPressed: saving ? null : () => unawaited(refreshPreference()), child: const Text('Retry settings')),
          ])),
          const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('Only receipts issued to your Otya account appear here. This is not your mobile money wallet history.')),
          if (loading) const LinearProgressIndicator(),
          if (loadFailed) const Text('Could not refresh receipts. Check your connection or sign in again.'),
          if (data != null && data.receipts.isEmpty) const Text('No digital receipts yet.'),
          if (data != null)
            for (final r in data.receipts) Card(child: ListTile(
              title: Text('UGX ${r.amount}'),
              subtitle: Text('${r.kind == 'RETAIL_SALE' ? 'Shop purchase' : 'Agency service'} · ${r.number}\n${r.date}\n${r.status == 'VOIDED' ? 'Receipt voided' : 'Receipt issued'}${r.agencyStatus == null ? '' : '\nOtya record: ${r.agencyStatus!.toLowerCase()}'}'),
              isThreeLine: true,
            )),
          if (data?.hasMore == true) const Text('Showing the latest 100 receipts. Contact Otya for older receipts.'),
          OutlinedButton(onPressed: loading ? null : () => unawaited(refreshReceipts()), child: const Text('Refresh receipts')),
        ]),
      ),
    );
  }
}
