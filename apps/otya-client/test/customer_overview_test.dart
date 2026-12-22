import 'package:flutter_test/flutter_test.dart';
import 'package:otya_client/customer_overview.dart';
import 'package:otya_client/main.dart';

void main() {
  final valid = {
    'schemaVersion': 1,
    'onlineTransactions': false,
    'shop': {'location': 'Mbirizi', 'mode': 'in_person'},
    'services': [
      {'title': 'Phones', 'description': 'Visit the shop', 'detail': 'Ask first'},
    ],
  };

  test('strict public schema rejects online payments and invalid data', () {
    expect(CustomerOverview.fromJson(valid).services.single.title, 'Phones');
    for (final data in [
      {...valid, 'onlineTransactions': true},
      {...valid, 'schemaVersion': 2},
      {...valid, 'services': []},
    ]) {
      expect(() => CustomerOverview.fromJson(data), throwsFormatException);
    }
  });

  testWidgets('customer home renders server catalogue', (tester) async {
    await tester.pumpWidget(OtyaApp(loadOverview: () async => CustomerOverview.fromJson(valid)));
    await tester.pumpAndSettle();
    expect(find.text('Open your Otya Account'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('Phones'), 100);
    expect(find.text('Phones'), findsOneWidget);
    expect(find.text('Services are provided in person.'), findsOneWidget);
  });

  testWidgets('outage preserves web help and offers retry', (tester) async {
    await tester.pumpWidget(OtyaApp(loadOverview: () async => throw const FormatException()));
    await tester.pumpAndSettle();
    expect(find.text('Service information is temporarily unavailable.'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
    expect(find.text('Get help'), findsOneWidget);
  });
}
