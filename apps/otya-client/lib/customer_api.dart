import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';
import 'session_store.dart';

enum CustomerOperation {
  requestCode('POST', '/v1/auth/login/otp/request'),
  verifyCode('POST', '/v1/auth/login/otp/verify'),
  profile('GET', '/v1/auth/me'),
  requestPhone('POST', '/v1/auth/account/phone/request'),
  verifyPhone('POST', '/v1/auth/account/phone/verify'),
  refresh('POST', '/v1/auth/refresh'),
  logout('POST', '/v1/auth/logout'),
  notices('GET', '/v1/customer/notices'),
  receipts('GET', '/v1/customer/receipts'),
  receiptPreference('GET', '/v1/auth/client/receipts/preference'),
  setReceiptPreference('PATCH', '/v1/auth/client/receipts/preference'),
  atlasReceipts('GET', '/v1/atlas/client/receipts'),
  storage('GET', '/v1/customer/objects'),
  readObject('GET', '/v1/customer/objects'),
  createObject('POST', '/v1/customer/objects'),
  deleteObject('DELETE', '/v1/customer/objects'),
  markNotice('POST', '/v1/customer/notices');

  const CustomerOperation(this.method, this.path);
  final String method;
  final String path;

  Uri target(Uri origin, {String? after, String? recordId}) {
    final item = [readObject, createObject, deleteObject, markNotice].contains(this);
    final list = [notices, receipts, atlasReceipts, storage].contains(this);
    final valid = RegExp(r'^[a-zA-Z0-9_-]{1,96}$');
    if (item != (recordId != null) ||
        (recordId != null && !valid.hasMatch(recordId)) ||
        (after != null && (!list || !valid.hasMatch(after)))) {
      throw const CustomerFailure(400, 'INVALID_RECORD_SELECTOR');
    }
    return origin.replace(path: item ? '$path/$recordId' : path,
        queryParameters: after == null ? null : {'after': after});
  }
}

class CustomerFailure implements Exception {
  const CustomerFailure(this.status, [this.code]);
  final int status;
  final String? code;
}

typedef CustomerTransport = Future<Map<String, dynamic>> Function(
  CustomerOperation operation, {
  Map<String, dynamic>? body,
  String? token,
  String? after,
  String? recordId,
});

class CustomerHttp {
  CustomerHttp(String origin) : _origin = Uri.parse(origin) {
    if (_origin.scheme != 'https' ||
        _origin.host.isEmpty ||
        _origin.userInfo.isNotEmpty ||
        _origin.hasQuery ||
        _origin.hasFragment ||
        !['', '/'].contains(_origin.path)) {
      throw ArgumentError('An HTTPS gateway origin is required');
    }
  }

  final Uri _origin;

  Future<Map<String, dynamic>> call(
    CustomerOperation operation, {
    Map<String, dynamic>? body,
    String? token,
    String? after,
    String? recordId,
  }) async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 6);
    try {
      return await _perform(client, operation, body, token, after, recordId)
          .timeout(const Duration(seconds: 12));
    } on CustomerFailure {
      rethrow;
    } on TimeoutException {
      throw const CustomerFailure(503, 'REQUEST_TIMEOUT');
    } on HandshakeException {
      throw const CustomerFailure(503, 'SECURE_CONNECTION_FAILED');
    } on SocketException {
      throw const CustomerFailure(503, 'NETWORK_UNAVAILABLE');
    } catch (_) {
      throw const CustomerFailure(503);
    } finally {
      client.close(force: true);
    }
  }

  Future<Map<String, dynamic>> _perform(
    HttpClient client,
    CustomerOperation operation,
    Map<String, dynamic>? body,
    String? token,
    String? after,
    String? recordId,
  ) async {
    final request = await client.openUrl(
      operation.method,
      operation.target(_origin, after: after, recordId: recordId),
    );
    request.followRedirects = false;
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    if (token != null) {
      request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
    }
    if (body != null) {
      final bytes = utf8.encode(jsonEncode(body));
      request.headers.set(HttpHeaders.contentTypeHeader, 'application/json');
      request.contentLength = bytes.length;
      request.add(bytes);
    } else {
      request.contentLength = 0;
    }
    final response = await request.close();
    if (response.isRedirect) throw const CustomerFailure(503);
    final bytes = <int>[];
    await for (final chunk in response) {
      if (bytes.length + chunk.length > 1024 * 1024) {
        throw const CustomerFailure(503);
      }
      bytes.addAll(chunk);
    }
    final decoded = jsonDecode(utf8.decode(bytes));
    if (decoded is! Map<String, dynamic>) throw const CustomerFailure(503);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      final code = decoded['code'];
      throw CustomerFailure(response.statusCode, code is String ? code : null);
    }
    return decoded;
  }
}

class CustomerAccount {
  CustomerAccount(this._transport, {CustomerSessionStore? store}) : _store = store;
  final CustomerSessionStore? _store;
  final CustomerTransport _transport;
  String? _access;
  String? _refresh;
  Future<String>? _refreshing;
  int _generation = 0;

  bool get signedIn => _access != null;

  Future<void> requestCode(String email) async {
    final result = await _transport(CustomerOperation.requestCode, body: {'email': email});
    if (result['ok'] != true) throw const CustomerFailure(503);
  }

  Future<void> signIn(String email, String code, {String? totp, String? recovery}) async {
    if (signedIn) throw StateError('Already signed in');
    final generation = ++_generation;
    final result = await _transport(CustomerOperation.verifyCode, body: {
      'email': email,
      'code': code,
      if (totp != null && totp.isNotEmpty) 'totp_code': totp,
      if (recovery != null && recovery.isNotEmpty) 'recovery_code': recovery,
    });
    final access = result['access_token'];
    final refresh = result['refresh_token'];
    if (result['ok'] != true || access is! String || access.isEmpty ||
        refresh is! String || refresh.isEmpty ||
        access.length > 8192 || refresh.length > 8192 ||
        access.contains(RegExp(r'[\s]')) || refresh.contains(RegExp(r'[\s]'))) {
      throw const CustomerFailure(503);
    }
    if (_generation != generation) throw const CustomerFailure(401);
    try { await _store?.write(refresh); }
    catch (_) {
      try { await _transport(CustomerOperation.logout, body: {'refresh_token': refresh}); } catch (_) {}
      throw const CustomerFailure(503, 'SECURE_STORAGE_UNAVAILABLE');
    }
    if (_generation != generation) {
      await _store?.clear();
      throw const CustomerFailure(401);
    }
    _access = access;
    _refresh = refresh;
  }

  Future<bool> restoreSession() async {
    if (signedIn || _store == null) return signedIn;
    final generation = ++_generation;
    String? saved;
    try { saved = await _store.read().timeout(const Duration(seconds: 3)); }
    catch (_) { throw const CustomerFailure(503, 'SECURE_STORAGE_UNAVAILABLE'); }
    if (saved == null || saved.isEmpty) return false;
    if (saved.length > 8192 || saved.contains(RegExp(r'[\s]'))) {
      try { await _store.clear(); }
      catch (_) { throw const CustomerFailure(503, 'SECURE_STORAGE_UNAVAILABLE'); }
      return false;
    }
    if (_generation != generation) return false;
    _refresh = saved;
    try {
      await _renewOnce(generation, saved);
      return signedIn;
    } on CustomerFailure catch (error) {
      if ([401, 403].contains(error.status)) return false;
      rethrow;
    }
  }

  Future<Map<String, dynamic>> profile() => _authorized(CustomerOperation.profile);

  // Phone ownership is separate from sign-in and never sends automatically.
  Future<String> requestPhoneVerification(String value) async {
    var phone = value.trim().replaceAll(RegExp(r'[ ()-]'), '');
    if (RegExp(r'^0[0-9]{9}$').hasMatch(phone)) {
      phone = '+256${phone.substring(1)}';
    } else if (RegExp(r'^256[0-9]{9}$').hasMatch(phone)) {
      phone = '+$phone';
    }
    if (!RegExp(r'^\+256[0-9]{9}$').hasMatch(phone)) {
      throw const CustomerFailure(400, 'PHONE_NUMBER_INVALID');
    }
    final result = await _authorized(CustomerOperation.requestPhone,
        body: {'phone_number': phone});
    final state = result['status'];
    if (result['ok'] != true || state is! String ||
        !['accepted', 'unknown', 'already_verified'].contains(state)) {
      throw const CustomerFailure(503, 'PHONE_VERIFICATION_UNAVAILABLE');
    }
    return state;
  }

  Future<void> verifyPhoneCode(String value) async {
    final otp = value.trim().toUpperCase();
    if (!RegExp(r'^[A-Z][0-9]{4}$').hasMatch(otp)) {
      throw const CustomerFailure(400, 'PHONE_CODE_INVALID');
    }
    final result = await _authorized(CustomerOperation.verifyPhone, body: {'otp': otp});
    if (result['ok'] != true || result['status'] != 'verified') {
      throw const CustomerFailure(503, 'PHONE_VERIFICATION_UNAVAILABLE');
    }
  }
  Future<Map<String, dynamic>> notices({String? after}) => _authorized(CustomerOperation.notices, after: after);
  Future<Map<String, dynamic>> receipts({String? after}) => _authorized(CustomerOperation.receipts, after: after);
  Future<Map<String, dynamic>> receiptPreference() async =>
      _preference(await _authorized(CustomerOperation.receiptPreference));

  Future<Map<String, dynamic>> setReceiptPreference(bool enabled) async =>
      _preference(await _authorized(CustomerOperation.setReceiptPreference,
          body: {'enabled': enabled}));

  Map<String, dynamic> _preference(Map<String, dynamic> value) {
    if (value['ok'] != true || value['enabled'] is! bool ||
        value['eligible'] is! bool || value['available'] is! bool) {
      throw const CustomerFailure(503, 'RECEIPT_SERVICE_UNAVAILABLE');
    }
    return {'enabled': value['enabled'], 'eligible': value['eligible'],
      'available': value['available']};
  }

  Future<Map<String, dynamic>> atlasReceipts({String? after}) async {
    final value = await _authorized(CustomerOperation.atlasReceipts, after: after);
    final records = value['receipts'], cursor = value['nextCursor'];
    if (records is! List || records.length > 100 ||
        (cursor != null && (cursor is! String ||
        !RegExp(r'^[a-zA-Z0-9_-]{1,96}$').hasMatch(cursor)))) {
      throw const CustomerFailure(503, 'RECEIPT_SERVICE_UNAVAILABLE');
    }
    final projected = <Map<String, dynamic>>[];
    for (final row in records) {
      if (row is! Map<String, dynamic> ||
          row['receiptNumber'] is! String ||
          (row['receiptNumber'] as String).isEmpty ||
          (row['receiptNumber'] as String).length > 80 ||
          row['kind'] != 'RETAIL_SALE' || row['currency'] != 'UGX' ||
          row['totalAmount'] is! int || (row['totalAmount'] as int) < 0 ||
          row['issuedAt'] is! String ||
          DateTime.tryParse(row['issuedAt'] as String) == null ||
          !['ISSUED', 'VOIDED'].contains(row['receiptStatus'])) {
        throw const CustomerFailure(503, 'RECEIPT_SERVICE_UNAVAILABLE');
      }
      projected.add({for (final key in ['receiptNumber', 'kind', 'currency',
        'totalAmount', 'issuedAt', 'receiptStatus']) key: row[key]});
    }
    return {'receipts': projected, 'nextCursor': cursor};
  }

  Future<Map<String, dynamic>> storage({String? after}) => _authorized(CustomerOperation.storage, after: after);
  Future<Map<String, dynamic>> readObject(String id) => _authorized(CustomerOperation.readObject, recordId: id);
  Future<Map<String, dynamic>> createObject(String id, String text) {
    return createBinaryObject(id, utf8.encode(text));
  }
  Future<Map<String, dynamic>> createBinaryObject(String id, List<int> data) {
    if (data.isEmpty || data.length > 16384) throw const CustomerFailure(400, 'INVALID_OBJECT');
    return _authorized(CustomerOperation.createObject, recordId: id, body: {'data': base64Encode(data)});
  }
  Future<Uint8List> readBinaryObject(String id) async {
    final result = await readObject(id);
    if (result['id'] != id || result['data'] is! String) throw const CustomerFailure(503);
    final encoded = result['data'] as String;
    if (encoded.length > 21848) throw const CustomerFailure(503);
    try {
      final bytes = base64Decode(encoded);
      if (bytes.length > 16384 || base64Encode(bytes) != encoded) throw const FormatException('Invalid record');
      return bytes;
    } on FormatException {
      throw const CustomerFailure(503);
    }
  }
  Future<Map<String, dynamic>> deleteObject(String id) => _authorized(CustomerOperation.deleteObject, recordId: id);
  Future<Map<String, dynamic>> markNotice(String id) => _authorized(CustomerOperation.markNotice, recordId: id);

  Future<String> _renew(int generation, String refresh) async {
    try {
      final result = await _transport(CustomerOperation.refresh,
          body: {'refresh_token': refresh});
      final access = result['access_token'];
      if (_generation != generation) throw const CustomerFailure(401);
      if (result['ok'] != true || access is! String || access.isEmpty ||
          access.length > 8192 || access.contains(RegExp(r'[\s]'))) {
        throw const CustomerFailure(503);
      }
      _access = access;
      return access;
    } on CustomerFailure catch (error) {
      if (_generation == generation && [401, 403].contains(error.status)) {
        _access = null;
        _refresh = null;
        _generation++;
        try { await _store?.clear(); } catch (_) {}
      }
      rethrow;
    }
  }

  Future<String> _renewOnce(int generation, String refresh) async {
    if (_generation != generation) throw const CustomerFailure(401);
    final pending = _refreshing ??= _renew(generation, refresh);
    try {
      return await pending;
    } finally {
      if (identical(_refreshing, pending)) _refreshing = null;
    }
  }

  Future<Map<String, dynamic>> _authorized(CustomerOperation operation, {String? after, String? recordId, Map<String, dynamic>? body}) async {
    operation.target(Uri.parse("https://placeholder.invalid"), after: after, recordId: recordId);
    final access = _access;
    final refresh = _refresh;
    final generation = _generation;
    if (access == null || refresh == null) throw const CustomerFailure(401);
    try {
      final result = await _transport(operation, token: access, after: after, recordId: recordId, body: body);
      if (_generation != generation) throw const CustomerFailure(401);
      return result;
    } on CustomerFailure catch (error) {
      // A bad phone OTP is not a bearer-token failure. Do not refresh or replay it.
      if (operation == CustomerOperation.verifyPhone && error.code == 'PHONE_CODE_INVALID') rethrow;
      if (error.status != 401 || _generation != generation) rethrow;
      // Renew but never automatically replay a mutation.
      if (operation.method != 'GET') {
        await _renewOnce(generation, refresh);
        if (operation == CustomerOperation.requestPhone || operation == CustomerOperation.verifyPhone) {
          throw const CustomerFailure(409, 'PHONE_RETRY_EXPLICITLY');
        }
        throw const CustomerFailure(409, 'RETRY_EXPLICITLY');
      }
      final renewed = _access != access ? _access! : await _renewOnce(generation, refresh);
      if (_generation != generation) throw const CustomerFailure(401);
      try {
        final result = await _transport(operation, token: renewed, after: after, recordId: recordId, body: body);
        if (_generation != generation) throw const CustomerFailure(401);
        return result;
      } on CustomerFailure catch (retryError) {
        if (retryError.status == 401 && _generation == generation) {
          _access = null;
          _refresh = null;
          _generation++;
          try { await _store?.clear(); } catch (_) {}
        }
        rethrow;
      }
    }
  }

  // Memory is cleared before attempting revocation; an unavailable server must
  // not leave the customer signed in on the device.
  Future<void> signOut() async {
    final refresh = _refresh;
    _generation++;
    _refreshing = null;
    _access = null;
    _refresh = null;
    bool localCleared = true;
    try { await _store?.clear(); } catch (_) { localCleared = false; }
    if (refresh != null) {
      try { await _transport(CustomerOperation.logout, body: {'refresh_token': refresh}); }
      on CustomerFailure {
        if (!localCleared) throw const CustomerFailure(503, 'LOGOUT_NOT_CONFIRMED');
        rethrow;
      }
    }
    if (!localCleared) throw const CustomerFailure(503, 'SECURE_STORAGE_UNAVAILABLE');
  }
}

