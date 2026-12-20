import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test(
    'O owner trusted-device enrollment uses email plus authenticator security',
    () {
      final auth = File('lib/core/auth/owner_auth_service.dart')
          .readAsStringSync();
      final gate = File('lib/features/auth/owner_gate.dart').readAsStringSync();

      expect(auth, contains("'/auth/admin/start'"));
      expect(auth, contains("'/auth/admin/verify-otp'"));
      expect(auth, contains("final next = data?['next']"));
      expect(auth, contains("if (next != 'totp')"));
      expect(auth, contains("'/auth/admin/verify-totp'"));
      expect(auth, contains("'recovery_code': suppliedRecovery"));
      expect(auth, contains("'/auth/admin/mobile-grant'"));
      expect(auth, isNot(contains('telegram_challenge')));
      expect(auth, isNot(contains('startTelegramOwnerVerification')));
      expect(auth, isNot(contains("scheme: 'tg'")));
      expect(auth, isNot(contains('OtyaPlayerBot')));

      expect(gate, contains('_verifyOtpAndTrustDevice'));
      expect(gate, contains('_verifyTotpAndTrustDevice'));
      expect(gate, contains('_OwnerStage.ownerTotp'));
      expect(gate, contains('Authenticator code'));
      expect(gate, contains('Recovery code'));
      expect(gate, isNot(contains('_OwnerStage.ownerTelegram')));
      expect(gate, isNot(contains('OtyaPlayerBot')));
      expect(gate, isNot(contains('Open Telegram')));
    },
  );
}
