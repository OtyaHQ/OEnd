import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:otya_client/customer_api.dart';
import 'package:otya_client/session_store.dart';

class MemorySessionStore implements CustomerSessionStore {
  String? saved;
  @override
  Future<String?> read() async => saved;
  @override
  Future<void> write(String refreshToken) async { saved = refreshToken; }
  @override
  Future<void> clear() async { saved = null; }
}

void main() {
  test('linked receipt records and explicit consent use only client scope', () async {
    var writes = 0;
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
      if (operation == CustomerOperation.verifyCode) {
        return {'ok': true, 'access_token': 'access', 'refresh_token': 'refresh'};
      }
      expect(token, 'access');
      expect(recordId, isNull);
      if (operation == CustomerOperation.receiptPreference) {
        expect(body, isNull);
        return {'ok': true, 'enabled': false, 'eligible': true, 'available': true};
      }
      if (operation == CustomerOperation.setReceiptPreference) {
        writes++;
        expect(body, {'enabled': true});
        return {'ok': true, 'enabled': true, 'eligible': true, 'available': true};
      }
      expect(operation, CustomerOperation.atlasReceipts);
      expect(after, 'receipt-001');
      return {'receipts': [{
        'receiptNumber': 'R-001', 'kind': 'RETAIL_SALE', 'currency': 'UGX',
        'totalAmount': 2500, 'issuedAt': '2026-12-31T08:00:00Z',
        'receiptStatus': 'VOIDED', 'customerPhone': 'private'
      }], 'nextCursor': null};
    });
    await account.signIn('customer@example.test', 'A1234');
    expect((await account.receiptPreference())['enabled'], false);
    expect(writes, 0);
    expect((await account.setReceiptPreference(true))['enabled'], true);
    expect(writes, 1);
    final result = await account.atlasReceipts(after: 'receipt-001');
    final record = (result['receipts'] as List).single as Map;
    expect(record['receiptStatus'], 'VOIDED');
    expect(record.containsKey('customerPhone'), false);
    expect(() => CustomerOperation.receiptPreference.target(
        Uri.parse('https://gateway.example'), after: 'receipt-001'),
        throwsA(isA<CustomerFailure>()));
  });

  test('record selectors cannot escape the allowlist and writes are never replayed', () async {
    final origin = Uri.parse('https://gateway.example');
    expect(CustomerOperation.receipts.target(origin, after: 'next-1').toString(), 'https://gateway.example/v1/customer/receipts?after=next-1');
    expect(CustomerOperation.readObject.target(origin, recordId: 'note-1').path, '/v1/customer/objects/note-1');
    expect(() => CustomerOperation.readObject.target(origin, recordId: '../staff'), throwsA(isA<CustomerFailure>()));
    expect(() => CustomerOperation.profile.target(origin, after: 'next'), throwsA(isA<CustomerFailure>()));
    var writes = 0;
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
      if (operation == CustomerOperation.verifyCode) return {'ok': true, 'access_token': 'old', 'refresh_token': 'refresh'};
      if (operation == CustomerOperation.refresh) return {'ok': true, 'access_token': 'new'};
      if (operation == CustomerOperation.createObject) {
        writes++;
        expect(recordId, 'note-1');
        expect(body, {'data': 'aGk='});
        if (token == 'old') throw const CustomerFailure(401);
        return {'id': recordId};
      }
      expect(after, 'next-1');
      return {'receipts': []};
    });
    await account.signIn('customer@example.test', 'A1234');
    await expectLater(account.createObject('note-1', 'hi'), throwsA(isA<CustomerFailure>()));
    expect(writes, 1);
    expect((await account.createObject('note-1', 'hi'))['id'], 'note-1');
    expect(writes, 2);
    await account.receipts(after: 'next-1');
  });


  test('persist only refresh, restore through OID and clear on logout or invalid token', () async {
    final store = MemorySessionStore();
    Future<Map<String, dynamic>> transport(CustomerOperation operation, {Map<String, dynamic>? body, String? token, String? after, String? recordId}) async {
      if (operation == CustomerOperation.verifyCode) {
        return {'ok': true, 'access_token': 'access', 'refresh_token': 'refresh'};
      }
      if (operation == CustomerOperation.refresh) {
        if (body?['refresh_token'] != 'refresh') throw const CustomerFailure(401);
        return {'ok': true, 'access_token': 'renewed'};
      }
      if (operation == CustomerOperation.logout) return {'ok': true};
      expect(token, 'renewed');
      return {'ok': true};
    }
    final first = CustomerAccount(transport, store: store);
    await first.signIn('customer@example.test', 'A1234');
    expect(store.saved, 'refresh');
    final reopened = CustomerAccount(transport, store: store);
    expect(await reopened.restoreSession(), true);
    expect((await reopened.receipts())['ok'], true);
    await reopened.signOut();
    expect(store.saved, isNull);
    expect(reopened.signedIn, false);
    store.saved = 'revoked';
    expect(await CustomerAccount(transport, store: store).restoreSession(), false);
    expect(store.saved, isNull);
  });

  test('customer operations never include business or owner routes', () {
    expect(CustomerOperation.values.every((o) =>
        o.path.startsWith('/v1/auth/') || o.path.startsWith('/v1/customer/') || o.path == '/v1/atlas/client/receipts'), isTrue);
    expect(() => CustomerHttp('http://api.otya.site'), throwsArgumentError);
    expect(() => CustomerHttp('https://api.otya.site@other.example'), throwsArgumentError);
    expect(() => CustomerHttp('https://api.otya.site/v1'), throwsArgumentError);
    expect(CustomerHttp('https://gateway.example'), isNotNull);
  });

  test('email MFA, profile and logout use scoped operations with memory only', () async {
    final calls = <CustomerOperation>[];
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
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
        case CustomerOperation.receipts:
          return {'receipts': []};
        case CustomerOperation.receiptPreference:
        case CustomerOperation.setReceiptPreference:
        case CustomerOperation.atlasReceipts:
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
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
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
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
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

  test('phone ownership uses only authenticated OID, no duplicate send or refresh on bad OTP', () async {
    var sends = 0, checks = 0, refreshes = 0;
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
      if (operation == CustomerOperation.verifyCode) {
        return {'ok': true, 'access_token': 'access', 'refresh_token': 'refresh'};
      }
      if (operation == CustomerOperation.refresh) {
        refreshes++;
        return {'ok': true, 'access_token': 'renewed'};
      }
      expect(token, 'access');
      if (operation == CustomerOperation.requestPhone) {
        sends++;
        expect(body, {'phone_number': '+256700000001'});
        return {'ok': true, 'status': 'unknown'};
      }
      if (operation == CustomerOperation.verifyPhone) {
        checks++;
        if (checks == 1) throw const CustomerFailure(401, 'PHONE_CODE_INVALID');
        expect(body, {'otp': 'A1234'});
        return {'ok': true, 'status': 'verified'};
      }
      throw StateError('Unexpected request');
    });
    await expectLater(account.requestPhoneVerification('0700000001'), throwsA(isA<CustomerFailure>()));
    expect(sends, 0);
    await account.signIn('customer@example.test', 'A1234');
    await expectLater(account.requestPhoneVerification('invalid'), throwsA(isA<CustomerFailure>()));
    expect(sends, 0);
    expect(await account.requestPhoneVerification('0700 000 001'), 'unknown');
    expect(sends, 1);
    await expectLater(account.verifyPhoneCode('bad'), throwsA(isA<CustomerFailure>()));
    expect(checks, 0);
    await expectLater(account.verifyPhoneCode('B1234'),
      throwsA(isA<CustomerFailure>().having((e) => e.code, 'code', 'PHONE_CODE_INVALID')));
    expect(refreshes, 0);
    expect(checks, 1);
    await account.verifyPhoneCode('a1234');
    expect(checks, 2);
    expect(sends, 1);
    expect(account.signedIn, true);
  });
}


