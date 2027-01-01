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
    var receiptReads = 0, sharedReads = 0;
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
        case CustomerOperation.receipts:
          sharedReads++;
          return {'receipts': []};
        case CustomerOperation.atlasReceipts:
          receiptReads++;
          return after == 'page-two'
              ? {'receipts': [{'receiptNumber':'TEST-002','totalAmount':160000,'kind':'RETAIL_SALE','currency':'UGX','issuedAt':'2026-12-23T08:00:00Z','receiptStatus':'ISSUED'}]}
              : {'receipts': [{'receiptNumber':'TEST-001','totalAmount':150000,'kind':'RETAIL_SALE','currency':'UGX','issuedAt':'2026-12-24T08:00:00Z','receiptStatus':'ISSUED'}], 'nextCursor': 'page-two'};
        case CustomerOperation.receiptPreference:
        case CustomerOperation.setReceiptPreference:
        case CustomerOperation.requestPhone:
        case CustomerOperation.verifyPhone:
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
    expect(find.text('Welcome to Otya Client'), findsOneWidget);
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
    expect(find.text('Your activity'), findsOneWidget);
    expect(find.text('View purchase history'), findsOneWidget);
    expect(find.text('View receipts'), findsNothing);
    expect(find.text('Purchase receipt'), findsNothing);
    expect(find.text('TEST-001'), findsNothing);
    expect(find.text('Mobile Money'), findsNothing);
    expect(find.text('Wallet'), findsNothing);
    expect(receiptReads, 0);
    await tester.tap(find.text('Purchases'));
    await tester.pumpAndSettle();
    expect(receiptReads, 1);
    expect(sharedReads, 0);
    expect(find.text('TEST-001'), findsOneWidget);
    expect(find.text('Purchase receipt'), findsNothing);
    expect(find.textContaining('UGX 150,000'), findsOneWidget);
    expect(find.textContaining('Issued receipt'), findsOneWidget);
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
    await tester.ensureVisible(find.text('Next page'));
    await tester.tap(find.text('Next page'));
    await tester.pumpAndSettle();
    expect(find.text('TEST-002'), findsOneWidget);
    expect(find.text('TEST-001'), findsNothing);
    await tester.ensureVisible(find.text('Previous page'));
    await tester.tap(find.text('Previous page'));
    await tester.pumpAndSettle();
    expect(find.text('TEST-001'), findsOneWidget);
    expect(find.text('TEST-002'), findsNothing);
    await tester.ensureVisible(find.text('Shared copies'));
    await tester.tap(find.text('Shared copies'));
    await tester.pumpAndSettle();
    expect(sharedReads, 1);
    expect(find.text('TEST-001'), findsNothing);
    await tester.ensureVisible(find.text('My purchases'));
    await tester.tap(find.text('My purchases'));
    await tester.pumpAndSettle();
    expect(find.text('TEST-001'), findsOneWidget);
    await tester.tap(find.text('Messages'));
    await tester.pumpAndSettle();
    expect(find.text('Your customer notice'), findsOneWidget);
    expect(find.text('Atlas'), findsNothing);
    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();
    expect(find.text('Purchase receipt preferences'), findsOneWidget);
    expect(find.text('Check receipt preference'), findsNothing);
    expect(find.text('View stored records'), findsNothing);
    await tester.scrollUntilVisible(find.text('Sign out'), 200);
    await tester.ensureVisible(find.text('Sign out'));
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    expect(account.signedIn, isFalse);
    expect(find.text('Your customer notice'), findsNothing);
    expect(find.text('TEST-001'), findsNothing);
    expect(find.text('Purchases'), findsNothing);
  });

  testWidgets('phone verification is explicit and uses shared OID, with no automatic SMS', (tester) async {
    var sent = 0, verified = false;
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
      if (operation == CustomerOperation.verifyCode) return {'ok': true, 'access_token': 'fixture', 'refresh_token': 'fixture-refresh'};
      expect(token, 'fixture');
      if (operation == CustomerOperation.profile) return {'ok': true, 'user': {
        'email': 'customer@example.test', 'phone_verified': verified, 'phone_verification_available': true}};
      if (operation == CustomerOperation.requestPhone) {
        sent++;
        expect(body, {'phone_number': '+256700000001'});
        return {'ok': true, 'status': 'accepted'};
      }
      if (operation == CustomerOperation.verifyPhone) {
        expect(body, {'otp': 'A1234'});
        verified = true;
        return {'ok': true, 'status': 'verified'};
      }
      throw StateError('Unexpected operation');
    });
    await account.signIn('customer@example.test', 'A1234');
    await tester.pumpWidget(OtyaClient(account: account));
    await tester.pumpAndSettle();
    expect(sent, 0);
    await tester.tap(find.text('Account'));
    await tester.pumpAndSettle();
    expect(sent, 0);
    expect(find.widgetWithText(TextField, 'Ugandan mobile number'), findsNothing);
    await tester.tap(find.text('Phone verification'));
    await tester.pumpAndSettle();
    final number = find.widgetWithText(TextField, 'Ugandan mobile number');
    await tester.ensureVisible(number);
    await tester.enterText(number, '0700000001');
    await tester.ensureVisible(find.text('Request phone code'));
    await tester.tap(find.text('Request phone code'));
    await tester.pumpAndSettle();
    expect(sent, 1);
    final code = find.widgetWithText(TextField, 'Phone verification code');
    await tester.ensureVisible(code);
    await tester.enterText(code, 'A1234');
    await tester.ensureVisible(find.text('Verify phone number'));
    await tester.tap(find.text('Verify phone number'));
    await tester.pumpAndSettle();
    expect(verified, true);
    expect(sent, 1);
    expect(find.text('Request another phone code'), findsNothing);
    expect(find.text('Your phone number is verified.'), findsWidgets);
  });
}


