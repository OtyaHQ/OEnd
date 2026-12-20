import 'package:flutter_test/flutter_test.dart';
import 'package:o_app/core/config/otya_endpoints.dart';

void main() {
  test('O defaults to the canonical API and public origins', () {
    expect(OtyaEndpoints.apiBaseUrl, 'https://api.otya.site');
    expect(OtyaEndpoints.publicSiteUrl, 'https://otya.site');
    expect(OtyaEndpoints.spaceUrl, 'https://space.otya.site');
    expect(OtyaEndpoints.docsUrl, 'https://otya.site/docs');
    expect(OtyaEndpoints.assetsUrl, 'https://otya.site');
  });

  test('trusted origins are exact HTTPS origins only', () {
    final origins = OtyaEndpoints.allowedOrigins.toSet();

    expect(
      origins,
      containsAll([
        'https://api.otya.site',
        'https://otya.site',
        'https://space.otya.site',
      ]),
    );

    for (final origin in origins) {
      final uri = Uri.parse(origin);
      expect(uri.scheme, 'https');
      expect(uri.userInfo, isEmpty);
      expect(uri.path, isEmpty);
      expect(uri.query, isEmpty);
      expect(uri.fragment, isEmpty);
    }

    expect(origins, isNot(contains('https://docs.otya.site')));
    expect(origins, isNot(contains('https://assets.otya.site')));
    expect(origins, isNot(contains('https://petersmartlink.com')));
    expect(origins, isNot(contains('https://otya.site.attacker.example')));
    expect(origins, isNot(contains('http://api.otya.site')));
  });
}
