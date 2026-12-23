import 'package:flutter_secure_storage/flutter_secure_storage.dart';

abstract interface class CustomerSessionStore {
  Future<String?> read();
  Future<void> write(String refreshToken);
  Future<void> clear();
}

// Android Keystore-backed storage. Access tokens are never persisted.
class AndroidCustomerSessionStore implements CustomerSessionStore {
  const AndroidCustomerSessionStore();
  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );
  static const _key = 'otya.customer.refresh.v1';
  @override
  Future<String?> read() => _storage.read(key: _key);
  @override
  Future<void> write(String refreshToken) =>
      _storage.write(key: _key, value: refreshToken);
  @override
  Future<void> clear() => _storage.delete(key: _key);
}
