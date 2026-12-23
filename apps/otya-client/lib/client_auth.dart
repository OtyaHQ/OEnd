import 'dart:convert';
import 'dart:io';

class ClientSession {
  const ClientSession(this.email, this.refreshToken, this.accessToken);
  final String email;
  final String refreshToken;
  final String accessToken;
}

class AuthFailure implements Exception {
  const AuthFailure(this.code);
  final String code;
}

abstract class ClientAuth {
  Future<void> requestCode(String email);
  Future<ClientSession> verify(String email, String code,
      {String? authenticator, String? recovery});
  Future<void> logout(ClientSession session);
}

class OtyaAuth implements ClientAuth {
  const OtyaAuth();

  Future<Map<String, dynamic>> _post(
      String path, Map<String, dynamic> body, {String method = 'POST', String? token}) async {
    final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
    Future<Map<String, dynamic>> send() async {
      final request = await client.openUrl(method,
          Uri.parse('https://api.otya.site/v1/auth/$path'));
      request.followRedirects = false;
      request.headers.contentType = ContentType.json;
      request.headers.set(HttpHeaders.acceptHeader, 'application/json');
      if (token != null) request.headers.set(HttpHeaders.authorizationHeader, 'Bearer $token');
      if (method != 'GET') request.write(jsonEncode(body));
      final response = await request.close();
      if (response.headers.contentType?.mimeType != 'application/json') {
        throw const AuthFailure('UNAVAILABLE');
      }
      final bytes = <int>[];
      await for (final chunk in response) {
        if (bytes.length + chunk.length > 65536) {
          throw const AuthFailure('UNAVAILABLE');
        }
        bytes.addAll(chunk);
      }
      final data = jsonDecode(utf8.decode(bytes));
      if (data is! Map<String, dynamic>) {
        throw const AuthFailure('UNAVAILABLE');
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        final code = data['code'];
        if (response.statusCode == 401 &&
            (code == 'TWO_FACTOR_REQUIRED' || code == 'TWO_FACTOR_INVALID')) {
          throw AuthFailure(code as String);
        }
        throw AuthFailure(response.statusCode == 429
            ? 'RATE_LIMITED'
            : response.statusCode == 401
                ? 'INVALID_CODE'
                : 'UNAVAILABLE');
      }
      if (data['ok'] != true) throw const AuthFailure('UNAVAILABLE');
      return data;
    }

    try {
      return await send().timeout(const Duration(seconds: 15));
    } on AuthFailure {
      rethrow;
    } catch (_) {
      throw const AuthFailure('UNAVAILABLE');
    } finally {
      client.close(force: true);
    }
  }

  @override
  Future<void> requestCode(String email) async {
    await _post('login/otp/request', {'email': email});
  }

  @override
  Future<ClientSession> verify(String email, String code,
      {String? authenticator, String? recovery}) async {
    final result = await _post('login/otp/verify', {
      'email': email,
      'code': code,
      if (authenticator != null) 'totp_code': authenticator,
      if (recovery != null) 'recovery_code': recovery,
    });
    final user = result['user'];
    final access = result['access_token'];
    final refresh = result['refresh_token'];
    if (user is! Map<String, dynamic> ||
        user['email'] != email ||
        (user['is_verified'] != true && user['is_verified'] != 1) ||
        access is! String || access.isEmpty ||
        refresh is! String || refresh.isEmpty) {
      throw const AuthFailure('UNAVAILABLE');
    }
    return ClientSession(email, refresh, access);
  }

  Future<Map<String, dynamic>> registrationConfig() =>
      _post('client/onboarding/config', {}, method: 'GET');

  Future<ClientSession> register(String name, String email, String password,
      String termsVersion, String privacyVersion) async {
    final result = await _post('register', {
      'name': name, 'email': email, 'password': password,
      'terms_accepted': true, 'privacy_accepted': true,
      'terms_version': termsVersion, 'privacy_version': privacyVersion,
      'marketing_consent': false,
    });
    final user = result['user'];
    final access = result['access_token'];
    final refresh = result['refresh_token'];
    if (user is! Map<String, dynamic> || user['email'] != email ||
        access is! String || access.isEmpty || refresh is! String || refresh.isEmpty) {
      throw const AuthFailure('UNAVAILABLE');
    }
    return ClientSession(email, refresh, access);
  }

  Future<void> resendVerification(ClientSession session) async {
    await _post('send-verification', {}, token: session.accessToken);
  }

  Future<void> verifyEmail(ClientSession session, String code) async {
    await _post('verify-email', {'otp': code}, token: session.accessToken);
  }

  Future<void> requestPhone(ClientSession session, String phone) async {
    await _post('client/phone/request', {'phone_number': phone}, token: session.accessToken);
  }

  Future<void> verifyPhone(ClientSession session, String code) async {
    await _post('client/phone/verify', {'otp': code}, token: session.accessToken);
  }

  Future<bool> ready(ClientSession session) async {
    final status = await _post('client/onboarding/status', {}, method: 'GET', token: session.accessToken);
    return status['ready'] == true;
  }

  @override
  Future<void> logout(ClientSession session) async {
    await _post('logout', {'refresh_token': session.refreshToken});
  }
}
