import 'dart:typed_data';
import 'package:flutter_test/flutter_test.dart';
import 'package:otya_client/customer_api.dart';
import 'package:otya_client/customer_files.dart';

void main() {
  test('file stream enforces byte ceiling before retaining oversized chunks', () async {
    expect(await readBoundedFile(Stream.value(Uint8List.fromList([0, 255]))), [0, 255]);
    await expectLater(readBoundedFile(Stream.value(Uint8List(16385))), throwsA(isA<CustomerFailure>()));
    await expectLater(readBoundedFile(Stream<Uint8List>.empty()), throwsA(isA<CustomerFailure>()));
  });
  test('binary object round trip uses canonical base64 and exact customer ID', () async {
    final account = CustomerAccount((operation, {body, token, after, recordId}) async {
      if (operation == CustomerOperation.verifyCode) return {'ok': true, 'access_token': 'access', 'refresh_token': 'refresh'};
      if (operation == CustomerOperation.createObject) {
        expect(recordId, 'blob');
        expect(body, {'data': 'AP8='});
        return {'id': recordId};
      }
      return {'id': recordId, 'data': 'AP8='};
    });
    await account.signIn('customer@example.test', 'A1234');
    await account.createBinaryObject('blob', [0, 255]);
    expect(await account.readBinaryObject('blob'), [0, 255]);
  });
}
