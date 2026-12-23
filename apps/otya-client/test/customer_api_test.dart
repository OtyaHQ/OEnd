import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:otya_client/customer_api.dart';

void main() {
  test('customer operations never include business or owner routes', () {
    expect(CustomerOperation.values.every((o) =>
        o.path.startsWith('/v1/auth/') || o.path.startsWith('/v1/customer/')), isTrue);
    expect(() => CustomerHttp('http://api.otya.site'), throwsArgumentError);
    expect(() => CustomerHttp('https://api.otya.site@other.example'), throwsArgumentError);
    expect(() => CustomerHttp('https://api.otya.site/v1'), throwsArgumentError);
    expect(CustomerHttp('https://gateway.example'), isNotNull);
  });

  test('email MFA, profile and logout use scoped operations with memory only', () async {
    final calls = <CustomerOperation>[];
    final account = CustomerAccount((operation, {body, token}) async {
      calls.add(operation);
      switch (operation) {
        case CustomerOperation.requestCode:
          expect(body, {'email': 'customer@example.test'});
          return {'ok': true};
        case CustomerOperation.verifyCode:
          if (body?['totp_code'] == null) {
            throw const CustomerFailure(401, 'TWO_FACTOR_REQUIRED');
          }
          expect(body?['totp_code'], '123456');
          return {'ok': true, 'access_token': 'access', 'refresh_token': 'refresh'};
        case CustomerOperation.refresh:
          return {'ok': true, 'access_token': 'renewed'};
        case CustomerOperation.profile:
          expect(token, 'access');
          return {'ok': true, 'user': {'email': 'customer@example.test'}};
        case CustomerOperation.notices:
          expect(token, 'access');
          return {'notices': []};
        case CustomerOperation.logout:
          expect(body, {'refresh_token': 'refresh'});
          throw const CustomerFailure(503);
      }
    });
    await account.requestCode('customer@example.test');
    await expectLater(account.signIn('customer@example.test', 'A1234'), throwsA(isA<CustomerFailure>()));
    expect(account.signedIn, isFalse);
    await account.signIn('customer@example.test', 'A1234', totp: '123456');
    expect(account.signedIn, isTrue);
    expect((await account.profile())['ok'], isTrue);
    expect((await account.notices())['notices'], isEmpty);
    await expectLater(account.signOut(), throwsA(isA<CustomerFailure>()));
    expect(account.signedIn, isFalse);
    await expectLater(account.profile(), throwsA(isA<CustomerFailure>()));
    expect(calls.last, CustomerOperation.logout);
  });

  test('expired access renews once for concurrent safe reads', () async {
    var refreshCalls = 0;
    final pending = Completer<Map<String, dynamic>>();
    final account = CustomerAccount((operation, {body, token}) async {
      if (operation == CustomerOperation.verifyCode) {
        return {'ok': true, 'access_token': 'old', 'refresh_token': 'refresh'};
      }
      if (operation == CustomerOperation.refresh) {
        refreshCalls++;
        expect(body, {'refresh_token': 'refresh'});
        return pending.future;
      }
      if (token == 'old') throw const CustomerFailure(401);
      expect(token, 'new');
      return {'ok': true};
    });
    await account.signIn('customer@example.test', 'A1234');
    final a = account.profile();
    final b = account.notices();
    await Future<void>.delayed(Duration.zero);
    expect(refreshCalls, 1);
    pending.complete({'ok': true, 'access_token': 'new'});
    expect((await a)['ok'], true);
    expect((await b)['ok'], true);
    expect(refreshCalls, 1);
  });

  test('sign out while refresh is outstanding cannot restore a session', () async {
    final pending = Completer<Map<String, dynamic>>();
    final account = CustomerAccount((operation, {body, token}) async {
      if (operation == CustomerOperation.verifyCode) {
        return {'ok': true, 'access_token': 'old', 'refresh_token': 'refresh'};
      }
      if (operation == CustomerOperation.refresh) return pending.future;
      if (operation == CustomerOperation.logout) return {'ok': true};
      throw const CustomerFailure(401);
    });
    await account.signIn('customer@example.test', 'A1234');
    final profile = account.profile();
    final failure = expectLater(profile, throwsA(isA<CustomerFailure>()));
    await Future<void>.delayed(Duration.zero);
    await account.signOut();
    pending.complete({'ok': true, 'access_token': 'new'});
    await failure;
    expect(account.signedIn, false);
  });
}
