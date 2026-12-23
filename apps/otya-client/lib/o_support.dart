// Keep the pinned Flutter SDK Material widgets until the replacement is qualified.
// ignore: deprecated_member_use
import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';

class SupportTopic {
  const SupportTopic(this.title, this.answer);
  final String title;
  final String answer;
}

List<SupportTopic> parseSupportTopics(Object? data) {
  if (data is! Map<String, dynamic> || data['schemaVersion'] != 1 ||
      data['mode'] != 'approved_guidance' || data['topics'] is! List) {
    throw const FormatException('Unsupported support response');
  }
  final topics = data['topics'] as List;
  if (topics.isEmpty || topics.length > 20) throw const FormatException('Invalid support response');
  return List.unmodifiable(topics.map((topic) {
    if (topic is! Map<String, dynamic> || topic['title'] is! String ||
        topic['answer'] is! String || (topic['title'] as String).length > 100 ||
        (topic['answer'] as String).length > 1000) {
      throw const FormatException('Invalid support topic');
    }
    return SupportTopic(topic['title'] as String, topic['answer'] as String);
  }));
}

Future<List<SupportTopic>> fetchSupportTopics() async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  Future<List<SupportTopic>> load() async {
    final request = await client.getUrl(Uri.parse('https://api.otya.site/v1/support/topics'));
    request.followRedirects = false;
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    final response = await request.close();
    if (response.statusCode != 200 || response.headers.contentType?.mimeType != 'application/json') {
      throw const FormatException('Support unavailable');
    }
    final bytes = <int>[];
    await for (final chunk in response) {
      if (bytes.length + chunk.length > 32768) throw const FormatException('Support response too large');
      bytes.addAll(chunk);
    }
    return parseSupportTopics(jsonDecode(utf8.decode(bytes)));
  }
  try { return await load().timeout(const Duration(seconds: 15)); }
  finally { client.close(force: true); }
}

class OSupport extends StatefulWidget {
  const OSupport({super.key, this.load = fetchSupportTopics});
  final Future<List<SupportTopic>> Function() load;
  @override
  State<OSupport> createState() => _OSupportState();
}
class _OSupportState extends State<OSupport> {
  late Future<List<SupportTopic>> topics = widget.load();
  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('O support')),
    body: SafeArea(child: FutureBuilder<List<SupportTopic>>(
      future: topics,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        return ListView(padding: const EdgeInsets.all(20), children: [
          const Text('Get help without signing in.'),
          if (snapshot.hasData)
            for (final topic in snapshot.data!)
              ExpansionTile(title: Text(topic.title), children: [
                Padding(padding: const EdgeInsets.all(16), child: Text(topic.answer)),
              ])
          else ...[
            const Text('Guidance is temporarily unavailable.'),
            TextButton(onPressed: () => setState(() => topics = widget.load()), child: const Text('Try again')),
          ],
          const Text('Contact support@otya.site. Never send a password, PIN or verification code.'),
        ]);
      },
    )),
  );
}
