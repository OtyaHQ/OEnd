// Keep the pinned Flutter SDK Material widgets until the replacement is qualified.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'customer_overview.dart';

void main() => runApp(const OtyaApp());

class OtyaApp extends StatelessWidget {
  const OtyaApp({super.key, this.loadOverview = fetchCustomerOverview});
  final Future<CustomerOverview> Function() loadOverview;

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Otya',
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xFF1677FF)),
        useMaterial3: true,
      ),
      home: CustomerHome(loadOverview: loadOverview),
    );
  }
}

class CustomerHome extends StatefulWidget {
  const CustomerHome({super.key, required this.loadOverview});
  final Future<CustomerOverview> Function() loadOverview;

  @override
  State<CustomerHome> createState() => _CustomerHomeState();
}

class _CustomerHomeState extends State<CustomerHome> {
  late Future<CustomerOverview> overview = widget.loadOverview();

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
            FilledButton(
              onPressed: () => openWebsite('https://space.otya.site/sign-in'),
              child: const Text('Open your Otya Account'),
            ),
            OutlinedButton(
              onPressed: () => openWebsite('https://otya.site/help'),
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
