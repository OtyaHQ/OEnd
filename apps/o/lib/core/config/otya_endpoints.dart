/// Canonical Otya service origins used by the O Android application.
/// Product identity and service identity must not depend on a hostname.
abstract final class OtyaEndpoints {
  static const String apiBaseUrl = String.fromEnvironment(
    'OTYA_BASE_URL',
    defaultValue: 'https://api.otya.site',
  );

  static const String publicSiteUrl = String.fromEnvironment(
    'OTYA_PUBLIC_URL',
    defaultValue: 'https://otya.site',
  );

  static const String spaceUrl = String.fromEnvironment(
    'OTYA_SPACE_URL',
    defaultValue: 'https://space.otya.site',
  );

  static const String docsUrl = String.fromEnvironment(
    'OTYA_DOCS_URL',
    defaultValue: 'https://otya.site/docs',
  );

  static const String assetsUrl = String.fromEnvironment(
    'OTYA_ASSETS_URL',
    defaultValue: 'https://otya.site',
  );

  static const String additionalTrustedOrigins = String.fromEnvironment(
    'OTYA_TRUSTED_ORIGINS',
    defaultValue: '',
  );

  /// Return exact HTTPS origins only. Never trust arbitrary runtime URLs.
  static List<String> get allowedOrigins {
    final values = <String>[
      publicSiteUrl,
      apiBaseUrl,
      spaceUrl,
      ...additionalTrustedOrigins.split(',').map((value) => value.trim()),
    ];
    final origins = <String>{};
    for (final value in values) {
      final uri = Uri.tryParse(value);
      if (uri != null &&
          uri.scheme == 'https' &&
          uri.userInfo.isEmpty &&
          uri.host.isNotEmpty &&
          uri.path.isEmpty &&
          uri.query.isEmpty &&
          uri.fragment.isEmpty) {
        origins.add(uri.origin);
      }
    }
    return origins.toList(growable: false);
  }
}
