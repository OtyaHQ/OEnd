// Keep the pinned Flutter SDK Material widgets until the replacement is qualified.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'customer_overview.dart';
import 'client_auth.dart';
import 'native_sign_in.dart';
import 'native_registration.dart';
import 'o_support.dart';
import 'customer_receipts.dart';
import 'account_security_activity.dart';

void main() => runApp(const OtyaApp());

class OtyaApp extends StatelessWidget {
  const OtyaApp({super.key, this.loadOverview = fetchCustomerOverview, this.auth = const OtyaAuth()});
  final Future<CustomerOverview> Function() loadOverview;
  final ClientAuth auth;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Otya',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF1677FF)),
        useMaterial3: true,
      ),
      home: CustomerHome(loadOverview: loadOverview, auth: auth),
    );
  }
}

class CustomerHome extends StatefulWidget {
  const CustomerHome({super.key, required this.loadOverview, required this.auth});
  final Future<CustomerOverview> Function() loadOverview;
  final ClientAuth auth;

  @override
  State<CustomerHome> createState() => _CustomerHomeState();
}

class _CustomerHomeState extends State<CustomerHome> {
  late Future<CustomerOverview> overview = widget.loadOverview();

  ClientSession? session;
  bool signingOut = false;

  Future<void> signIn() async {
    final result = await Navigator.of(context).push<ClientSession>(
      MaterialPageRoute(builder: (_) => NativeSignIn(auth: widget.auth)),
    );
    if (mounted && result != null) setState(() => session = result);
  }

  Future<void> register() async {
    final result = await Navigator.of(context).push<ClientSession>(
      MaterialPageRoute(builder: (_) => const NativeRegistration()),
    );
    if (mounted && result != null) setState(() => session = result);
  }

  Future<void> completeVerification() async {
    final current = session;
    if (current == null) return;
    final result = await Navigator.of(context).push<ClientSession>(
      MaterialPageRoute(builder: (_) => NativeRegistration(existingSession: current)),
    );
    if (mounted && result != null) setState(() => session = result);
  }

  Future<void> signOut() async {
    final current = session;
    if (current == null || signingOut) return;
    setState(() { session = null; signingOut = true; });
    try {
      await widget.auth.logout(current);
    } catch (_) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Signed out on this device. Remote session revocation could not be confirmed.')),
      );
    } finally {
      if (mounted) setState(() => signingOut = false);
    }
  }

  Future<void> openWebsite(String url) async {
    try {
      if (await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication)) {
        return;
      }
    } catch (_) {
      // Show a safe fallback, never a platform or provider error.
    }
    if (mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Could not open the website. Try again.')),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Otya')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            Text('Your Otya', style: Theme.of(context).textTheme.headlineMedium),
            const SizedBox(height: 8),
            const Text('Discover shop services, manage your account and get help.'),
            const SizedBox(height: 20),
            if (session == null) ...[
              FilledButton(onPressed: signingOut ? null : signIn, child: const Text('Sign in to Otya')),
              TextButton(onPressed: signingOut ? null : register, child: const Text('Create an optional account')),
            ] else ...[
              Text('Signed in as ${session!.email}'),
              TextButton(onPressed: completeVerification, child: const Text('Complete phone verification')),
              OutlinedButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => CustomerReceipts(session: session!))), child: const Text('My Otya receipts')),
              OutlinedButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => AccountSecurityActivityPage(session: session!))), child: const Text('Account security activity')),
              OutlinedButton(onPressed: signOut, child: const Text('Sign out')),
            ],
            OutlinedButton(
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const OSupport())),
              child: const Text('Get help'),
            ),
            OutlinedButton(
              onPressed: () => openWebsite('https://otya.site/shop'),
              child: const Text('Visit the shop website'),
            ),
            const SizedBox(height: 20),
            FutureBuilder<CustomerOverview>(
              future: overview,
              builder: (context, snapshot) {
                if (snapshot.connectionState != ConnectionState.done) {
                  return const Center(child: CircularProgressIndicator());
                }
                if (snapshot.hasError || !snapshot.hasData) {
                  return Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Service information is temporarily unavailable.'),
                      TextButton(
                        onPressed: () => setState(() {
                          overview = widget.loadOverview();
                        }),
                        child: const Text('Try again'),
                      ),
                    ],
                  );
                }
                final data = snapshot.data!;
                return Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(data.location, style: Theme.of(context).textTheme.titleLarge),
                    const Text('Services are provided in person.'),
                    const SizedBox(height: 12),
                    for (final service in data.services)
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(service.title, style: Theme.of(context).textTheme.titleMedium),
                              const SizedBox(height: 6),
                              Text(service.description),
                              const SizedBox(height: 8),
                              Text(service.detail),
                            ],
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
