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
}
