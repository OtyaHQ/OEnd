// Keep the pinned Flutter SDK Material widgets until the replacement is qualified.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:otya_client/client_auth.dart';
import 'package:otya_client/customer_overview.dart';
import 'package:otya_client/main.dart';

class FakeAuth implements ClientAuth {
  int requests = 0;
  int verifications = 0;
  bool revoked = false;

  @override
  Future<void> requestCode(String email) async {
    expect(email, 'customer@example.com');
    requests++;
  }

  @override
  Future<ClientSession> verify(String email, String code,
      {String? authenticator, String? recovery}) async {
    verifications++;
    expect(code, 'A1234');
    if (authenticator == null) throw const AuthFailure('TWO_FACTOR_REQUIRED');
    expect(authenticator, '123456');
    return ClientSession(email, 'refresh-test', 'access-test');
  }

  @override
  Future<void> logout(ClientSession session) async {
    revoked = true;
  }
}

void main() {
  testWidgets('native email and MFA sign-in followed by logout', (tester) async {
    final auth = FakeAuth();
    await tester.pumpWidget(OtyaApp(
      auth: auth,
      loadOverview: () async => const CustomerOverview('Mbirizi', []),
    ));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign in to Otya'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField), 'Customer@example.com');
    await tester.tap(find.text('Send code'));
    await tester.pumpAndSettle();
    expect(auth.requests, 1);
    await tester.enterText(find.byType(TextField), 'A1234');
    await tester.tap(find.text('Verify and sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Authenticator code'), findsOneWidget);
    await tester.enterText(find.byType(TextField).last, '123456');
    await tester.ensureVisible(find.text('Verify and sign in'));
    await tester.tap(find.text('Verify and sign in'));
    await tester.pumpAndSettle();
    expect(auth.verifications, 2);
    expect(find.text('Signed in as customer@example.com'), findsOneWidget);
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    expect(auth.revoked, isTrue);
    expect(find.text('Sign in to Otya'), findsOneWidget);
  });
}
