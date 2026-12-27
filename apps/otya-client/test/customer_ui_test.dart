import 'package:material_ui/material_ui.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:otya_client/customer_api.dart';
import 'package:otya_client/main.dart';

void main() {
  testWidgets('local-only device builds explain the test server boundary', (tester) async {
    var requests = 0;
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
      requests++;
      return {'ok': false};
    });
    await tester.pumpWidget(OtyaClient(account: account, localTest: true, testEnvironment: true));
    await tester.pumpAndSettle();
    expect(find.text('Test environment'), findsOneWidget);
    expect(find.textContaining('local-only build'), findsOneWidget);
    expect(find.text('Copy account website'), findsNothing);
    expect(requests, 0);
  });

  testWidgets('customer sign-in, own profile and messages; no staff workspace', (tester) async {
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
      switch (operation) {
        case CustomerOperation.requestCode:
          return {'ok': true};
        case CustomerOperation.verifyCode:
          return {'ok': true, 'access_token': 'fixture', 'refresh_token': 'fixture-refresh'};
        case CustomerOperation.refresh:
          return {'ok': true, 'access_token': 'renewed'};
        case CustomerOperation.profile:
          return {'ok': true, 'user': {'email': 'customer@example.test'}};
        case CustomerOperation.onboardingStatus:
          return {'ok': true, 'ready': true, 'email_verified': true, 'phone_verified': true};
        case CustomerOperation.requestPhoneCode:
        case CustomerOperation.verifyPhoneCode:
          throw StateError('Unexpected phone verification for verified fixture');
        case CustomerOperation.receipts:
          return {'receipts': [{'receiptNumber':'TEST-001','totalAmount':150000,'completedAt':'2026-12-24','statusAtCapture':'COMPLETED'}]};
        case CustomerOperation.readObject:
        case CustomerOperation.createObject:
        case CustomerOperation.deleteObject:
        case CustomerOperation.markNotice:
          return {'ok': true};
        case CustomerOperation.storage:
          return {'objects': []};
        case CustomerOperation.notices:
          return {'notices': [{'text': 'Your customer notice'}]};
        case CustomerOperation.logout:
          return {'ok': true};
      }
    });
    await tester.pumpWidget(OtyaClient(account: account));
    await tester.pumpAndSettle();
    expect(find.text('Welcome to Otya'), findsOneWidget);
    expect(find.bySemanticsLabel('Otya logo'), findsOneWidget);
    await tester.enterText(find.byType(TextField).first, 'customer@example.test');
    await tester.ensureVisible(find.text('Request sign-in code'));
    await tester.tap(find.text('Request sign-in code'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextField).last, 'A1234');
    await tester.ensureVisible(find.text('Sign in'));
    await tester.tap(find.text('Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('customer@example.test'), findsOneWidget);
    expect(find.text('Your Otya'), findsOneWidget);
    expect(find.text('Your services'), findsOneWidget);
    expect(find.text('View receipts'), findsOneWidget);
    expect(find.text('Check messages'), findsOneWidget);
    expect(find.text('Manage account'), findsOneWidget);
    await tester.tap(find.text('Purchases'));
    await tester.pumpAndSettle();
    expect(find.text('TEST-001'), findsOneWidget);
    expect(find.textContaining('UGX 150,000'), findsOneWidget);
    expect(find.textContaining('Completed when recorded'), findsOneWidget);
    await tester.tap(find.text('TEST-001'));
    await tester.pumpAndSettle();
    expect(find.text('Purchase receipt'), findsOneWidget);
    expect(find.text('Otya Core Limited'), findsNothing);
    expect(find.text('Receipt reference'), findsOneWidget);
    expect(find.text('Recorded total'), findsOneWidget);
    expect(find.textContaining('Historical receipt only.'), findsOneWidget);
    expect(find.text('Payment confirmed'), findsNothing);
    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();

    await tester.enterText(find.widgetWithText(TextField, 'Search receipts on this page'), 'not-present');
    await tester.pumpAndSettle();
    expect(find.text('TEST-001'), findsNothing);
    expect(find.text('No matching receipt on this page.'), findsOneWidget);
    await tester.enterText(find.widgetWithText(TextField, 'Search receipts on this page'), 'test-001');
    await tester.pumpAndSettle();
    expect(find.text('TEST-001'), findsOneWidget);
    expect(find.textContaining('recorded shop purchases'), findsOneWidget);
    tester.testTextInput.hide();
    await tester.pumpAndSettle();
    await tester.tap(find.text('Messages'));
    await tester.pumpAndSettle();
    expect(find.text('Your customer notice'), findsOneWidget);
    expect(find.text('Atlas'), findsNothing);
    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Sign out'));
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    expect(account.signedIn, isFalse);
    expect(find.text('Your customer notice'), findsNothing);
    expect(find.text('TEST-001'), findsNothing);
    expect(find.text('Purchases'), findsNothing);
  });
}
