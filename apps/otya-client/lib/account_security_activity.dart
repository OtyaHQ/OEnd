import 'dart:convert';
import 'dart:io';
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'client_auth.dart';

const securityLabels = <String, String>{
  'registration': 'Account registered',
  'password_login': 'Password sign-in',
  'email_otp_login_verified': 'Email code sign-in',
  'google_login': 'Google sign-in',
  'email_verification': 'Email verified',
  'password_reset': 'Password changed',
  'google_link': 'Google account linked',
  'logout': 'Sign-out',
  'phone_verified': 'Phone verified',
  'client_phone_verified': 'Phone verified',
};

class SecurityActivity {
  const SecurityActivity(this.label, this.occurredAt);
  final String label;
  final DateTime occurredAt;
  factory SecurityActivity.fromJson(dynamic value) {
    if (value is! Map<String, dynamic> ||
        value['event'] is! String ||
        !securityLabels.containsKey(value['event']) ||
        value['occurredAt'] is! String) {
      throw const FormatException('Invalid account activity');
    }
    final time = DateTime.tryParse(value['occurredAt'] as String);
    if (time == null) throw const FormatException('Invalid activity time');
    return SecurityActivity(securityLabels[value['event']]!, time.toLocal());
  }
}

Future<List<SecurityActivity>> fetchSecurityActivity(ClientSession session) async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  try {
    final request = await client.getUrl(Uri.parse('https://api.otya.site/v1/auth/account/security/activity')).timeout(const Duration(seconds: 10));
    request.followRedirects = false;
    request.headers.set(HttpHeaders.authorizationHeader, 'Bearer ${session.accessToken}');
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    final response = await request.close().timeout(const Duration(seconds: 15));
    if (response.statusCode != 200) throw AuthFailure('activity_${response.statusCode}');
    final bytes = <int>[];
    await for (final chunk in response.timeout(const Duration(seconds: 15))) {
      bytes.addAll(chunk);
      if (bytes.length > 32768) throw const FormatException('Response too large');
    }
    final data = jsonDecode(utf8.decode(bytes));
    if (data is! Map<String, dynamic> || data['ok'] != true ||
        data['coverage'] != 'account_linked_success_events_only' ||
        data['events'] is! List || (data['events'] as List).length > 50 ||
        data['hasMore'] is! bool) throw const FormatException('Invalid activity response');
    return (data['events'] as List).map(SecurityActivity.fromJson).toList(growable: false);
  } finally {
    client.close(force: true);
  }
}

class AccountSecurityActivityPage extends StatefulWidget {
  const AccountSecurityActivityPage({super.key, required this.session});
  final ClientSession session;
  @override
  State<AccountSecurityActivityPage> createState() => _AccountSecurityActivityPageState();
}
class _AccountSecurityActivityPageState extends State<AccountSecurityActivityPage> {
  late Future<List<SecurityActivity>> activity = fetchSecurityActivity(widget.session);
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Account security activity')),
    body: FutureBuilder<List<SecurityActivity>>(
      future: activity,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        final events = snapshot.data;
        if (events == null) return Center(child: Padding(padding: const EdgeInsets.all(20), child: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('Activity is unavailable. Verify your account or sign in again.'),
          TextButton(onPressed: () => setState(() => activity = fetchSecurityActivity(widget.session)), child: const Text('Try again')),
        ])));
        return RefreshIndicator(onRefresh: () async {setState(() => activity = fetchSecurityActivity(widget.session)); try {await activity;} catch (_) {}}, child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.all(16), children: [
          const Text('Recent successful security events associated with your account. This is not a complete record of access attempts.'),
          const SizedBox(height: 12),
          if(events.isEmpty) const Text('No linked security events available.'),
          for(final event in events) Card(child: ListTile(leading: const Icon(Icons.shield_outlined),title: Text(event.label),subtitle: Text(event.occurredAt.toString().split('.').first))),
          const Padding(padding: EdgeInsets.symmetric(vertical: 12),child: Text('If you do not recognize activity, review your password and authenticator using Otya account security.')),
          OutlinedButton(onPressed: () => setState(() => activity = fetchSecurityActivity(widget.session)), child: const Text('Refresh activity')),
        ]));
      },
    ),
  );
}
