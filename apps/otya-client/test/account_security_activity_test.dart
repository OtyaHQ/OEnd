import 'package:flutter_test/flutter_test.dart';
import '../lib/account_security_activity.dart';
void main() {
  test('activity only accepts recognized display events and valid dates', () {
    final parsed = SecurityActivity.fromJson({'event':'google_login','occurredAt':'2026-12-23T05:00:00Z'});
    expect(parsed.label, 'Google sign-in');
    expect(() => SecurityActivity.fromJson({'event':'unknown_provider_value','occurredAt':'2026-12-23T05:00:00Z'}), throwsFormatException);
    expect(() => SecurityActivity.fromJson({'event':'google_login','occurredAt':'bad'}), throwsFormatException);
  });
}
