import 'dart:async';
import 'dart:convert';
import 'dart:io';

enum CustomerOperation {
  requestCode('POST', '/v1/auth/login/otp/request'),
  verifyCode('POST', '/v1/auth/login/otp/verify'),
  profile('GET', '/v1/auth/me'),
  refresh('POST', '/v1/auth/refresh'),
  logout('POST', '/v1/auth/logout'),
  notices('GET', '/v1/customer/notices');

  const CustomerOperation(this.method, this.path);
  final String method;
  final String path;
}

class CustomerFailure implements Exception {
  const CustomerFailure(this.status, [this.code]);
  final int status;
  final String? code;
}

typedef CustomerTransport = Future<Map<String, dynamic>> Function(
  CustomerOperation operation, {
  Map<String, String>? body,
  String? token,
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
    Map<String, String>? body,
    String? token,
  }) async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
    try {
      return await _perform(client, operation, body, token)
          .timeout(const Duration(seconds: 20));
    } on CustomerFailure {
      rethrow;
    } catch (_) {
      throw const CustomerFailure(503);
    } finally {
      client.close(force: true);
    }
  }

  Future<Map<String, dynamic>> _perform(
    HttpClient client,
    CustomerOperation operation,
    Map<String, String>? body,
    String? token,
  ) async {
    final request = await client.openUrl(
      operation.method,
      _origin.replace(path: operation.path),
    );
    request.followRedirects = false;
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    if (token != null) {
      request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
    }
    if (body != null) {
      request.headers.contentType = ContentType.json;
      request.write(jsonEncode(body));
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
  CustomerAccount(this._transport);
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
    _access = access;
    _refresh = refresh;
  }

  Future<Map<String, dynamic>> profile() => _authorized(CustomerOperation.profile);
  Future<Map<String, dynamic>> notices() => _authorized(CustomerOperation.notices);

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

  Future<Map<String, dynamic>> _authorized(CustomerOperation operation) async {
    final access = _access;
    final refresh = _refresh;
    final generation = _generation;
    if (access == null || refresh == null) throw const CustomerFailure(401);
    try {
      final result = await _transport(operation, token: access);
      if (_generation != generation) throw const CustomerFailure(401);
      return result;
    } on CustomerFailure catch (error) {
      if (error.status != 401 || _generation != generation) rethrow;
      // Only safe GETs can reach here. Never replay OTP or writes.
      final renewed = _access != access ? _access! : await _renewOnce(generation, refresh);
      if (_generation != generation) throw const CustomerFailure(401);
      try {
        final result = await _transport(operation, token: renewed);
        if (_generation != generation) throw const CustomerFailure(401);
        return result;
      } on CustomerFailure catch (retryError) {
        if (retryError.status == 401 && _generation == generation) {
          _access = null;
          _refresh = null;
          _generation++;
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
    if (refresh != null) {
      await _transport(CustomerOperation.logout, body: {'refresh_token': refresh});
    }
  }
}
