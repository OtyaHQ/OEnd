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
        case CustomerOperation.receipts:
          return {'receipts': []};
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
    await tester.tap(find.text('Check messages'));
    await tester.pumpAndSettle();
    expect(find.text('Your customer notice'), findsOneWidget);
    expect(find.text('Atlas'), findsNothing);
    await tester.scrollUntilVisible(find.text('Sign out'), 150);
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    expect(account.signedIn, isFalse);
    expect(find.text('Your customer notice'), findsNothing);
  });
}
