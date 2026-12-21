import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/auth/owner_auth_service.dart';
import '../../core/network/o_owner_api.dart';
import '../home/home_screen.dart';

enum _OwnerStage { loading, signIn, ownerStart, ownerOtp, ownerTotp, ready }

class OwnerGate extends StatefulWidget {
  const OwnerGate({super.key});

  @override
  State<OwnerGate> createState() => _OwnerGateState();
}

class _OwnerGateState extends State<OwnerGate> {
  final _auth = OwnerAuthService.instance;
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _secondFactor = TextEditingController();
  final _otp = TextEditingController();

  _OwnerStage _stage = _OwnerStage.loading;
  bool _busy = false;
  bool _needsSecondFactor = false;
  bool _ownerAuthenticatorSetup = false;
  bool _useRecoveryCode = false;
  String _error = '';
  String _notice = '';

  @override
  void initState() {
    super.initState();
    _bootstrap();
  }

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _secondFactor.dispose();
    _otp.dispose();
    super.dispose();
  }

  Future<void> _bootstrap() async {
    try {
      await _auth.initialize();
      if (!await _auth.hasSignedInSession()) {
        _setStage(_OwnerStage.signIn);
        return;
      }
      final ownerReady = await _auth.hasValidOwnerGrant();
      _setStage(
        ownerReady ? _OwnerStage.ready : _OwnerStage.ownerStart,
        notice: ownerReady ? '' : 'Your OTYA account is signed in. Trust this phone once to enable private owner controls.',
      );
    } catch (_) {
      _setStage(_OwnerStage.signIn);
    }
  }

  void _setStage(_OwnerStage stage, {String notice = ''}) {
    if (!mounted) return;
    setState(() {
      _stage = stage;
      _busy = false;
      _error = '';
      _notice = notice;
    });
  }

  Future<void> _signIn() async {
    if (_email.text.trim().isEmpty || _password.text.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _error = '';
      _notice = '';
    });
    final result = await _auth.login(
      _email.text,
      _password.text,
      totpCode: _needsSecondFactor && !_useRecoveryCode
          ? _secondFactor.text
          : null,
      recoveryCode: _needsSecondFactor && _useRecoveryCode
          ? _secondFactor.text
          : null,
    );
    if (!mounted) return;
    if (result.ok) {
      _password.clear();
      _secondFactor.clear();
      _setStage(
        _OwnerStage.ownerStart,
        notice: 'Signed in. This is the last setup step for this phone.',
      );
      return;
    }
    setState(() {
      _busy = false;
      _error = result.error ?? 'Sign-in failed.';
      if (result.twoFactorRequired || result.twoFactorInvalid) {
        _needsSecondFactor = true;
      }
    });
  }

  Future<void> _startOwnerUnlock() async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = '';
      _notice = '';
    });
    try {
      await _auth.startOwnerVerification();
      _ownerAuthenticatorSetup = false;
      _setStage(
        _OwnerStage.ownerOtp,
        notice: 'A one-time device enrollment code was sent to your verified OTYA email.',
      );
    } on OwnerAuthException catch (e) {
      if (e.code == 'ADMIN_TOTP_SETUP_REQUIRED') {
        _ownerAuthenticatorSetup = true;
        _otp.clear();
        _setStage(_OwnerStage.ownerStart);
      }
      _showError(e.message);
    } catch (_) {
      _showError('Trusted-phone enrollment could not start. Try again.');
    }
  }

  Future<void> _verifyOtpAndTrustDevice() async {
    final code = _otp.text.trim().toUpperCase();
    if (code.length != 5 || _busy) return;
    setState(() {
      _busy = true;
      _error = '';
      _notice = '';
    });
    try {
      final next = await _auth.verifyOwnerOtp(code);
      if (next != 'totp') {
        throw const OwnerAuthException(
          'OTYA did not request the expected authenticator step.',
        );
      }
      _otp.clear();
      _secondFactor.clear();
      _useRecoveryCode = false;
      _setStage(
        _OwnerStage.ownerTotp,
        notice: 'Email confirmed. Now verify with your authenticator app or a recovery code.',
      );
    } on OwnerAuthException catch (e) {
      if (e.code == 'ADMIN_TOTP_SETUP_REQUIRED') {
        _ownerAuthenticatorSetup = true;
        _otp.clear();
        _setStage(_OwnerStage.ownerStart);
      }
      _showError(e.message);
    } catch (_) {
      _showError(
        'Email verification could not be completed. Check your connection and try again.',
      );
    }
  }

  Future<void> _verifyTotpAndTrustDevice() async {
    final value = _secondFactor.text.trim();
    if (value.isEmpty || _busy) return;
    setState(() {
      _busy = true;
      _error = '';
      _notice = '';
    });
    try {
      await _auth.verifyOwnerTotp(
        code: _useRecoveryCode ? null : value,
        recoveryCode: _useRecoveryCode ? value : null,
      );
      _secondFactor.clear();
      await _auth.completeOwnerVerification();
      _setStage(
        _OwnerStage.ready,
        notice:
            'This phone is now trusted. Normal O launches will open directly.',
      );
    } on OwnerAuthException catch (e) {
      if (e.code == 'ADMIN_TOTP_SETUP_REQUIRED') {
        _ownerAuthenticatorSetup = true;
        _otp.clear();
        _setStage(_OwnerStage.ownerStart);
      }
      _showError(e.message);
    } catch (_) {
      _showError(
        'Authenticator verification could not be completed. Check your connection and try again.',
      );
    }
  }

  void _showError(String message) {
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = message;
    });
  }

  Future<void> _signOut() async {
    _setStage(_OwnerStage.loading);
    await _auth.logout();
    _email.clear();
    _password.clear();
    _secondFactor.clear();
    _otp.clear();
    _needsSecondFactor = false;
    _ownerAuthenticatorSetup = false;
    _useRecoveryCode = false;
    _setStage(_OwnerStage.signIn);
  }

  Future<void> _ownerExpired() async {
    final signedIn = await _auth.hasSignedInSession();
    if (!mounted) return;
    if (!signedIn) {
      _setStage(
        _OwnerStage.signIn,
        notice: 'Your OTYA account session was revoked or expired. Sign in again to restore O.',
      );
      return;
    }
    await _auth.clearOwnerGrant();
    _setStage(
      _OwnerStage.ownerStart,
      notice: 'This phone is no longer trusted for owner controls. Re-verify it to continue.',
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_stage == _OwnerStage.ready) {
      return HomeScreen(
        api: OOwnerApi(_auth),
        onSignOut: _signOut,
        onOwnerExpired: _ownerExpired,
      );
    }
    if (_stage == _OwnerStage.loading) return const _LoadingOwner();

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(22),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  const _OIdentity(),
                  const SizedBox(height: 28),
                  if (_notice.isNotEmpty) ...[
                    _Notice(text: _notice),
                    const SizedBox(height: 12),
                  ],
                  if (_error.isNotEmpty) ...[
                    _Notice(text: _error, error: true),
                    const SizedBox(height: 12),
                  ],
                  switch (_stage) {
                    _OwnerStage.signIn => _buildSignIn(),
                    _OwnerStage.ownerStart => _buildOwnerStart(),
                    _OwnerStage.ownerOtp => _buildOtp(),
                    _OwnerStage.ownerTotp => _buildOwnerTotp(),
                    _ => const SizedBox.shrink(),
                  },
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildSignIn() {
    return _Panel(
      title: 'Sign in once',
      subtitle: 'Use your existing OTYA account on this phone. Email verification and your authenticator or a recovery code are required before this phone is trusted.',
      children: [
        TextField(
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          autofillHints: const [AutofillHints.username, AutofillHints.email],
          decoration: const InputDecoration(labelText: 'OTYA email'),
          textInputAction: TextInputAction.next,
        ),
        const SizedBox(height: 12),
        TextField(
          controller: _password,
          obscureText: true,
          autofillHints: const [AutofillHints.password],
          decoration: const InputDecoration(labelText: 'Password'),
          onSubmitted: (_) => _signIn(),
        ),
        if (_needsSecondFactor) ...[
          const SizedBox(height: 12),
          TextField(
            controller: _secondFactor,
            keyboardType: _useRecoveryCode
                ? TextInputType.text
                : TextInputType.number,
            decoration: InputDecoration(
              labelText: _useRecoveryCode
                  ? 'Recovery code'
                  : 'Authenticator code',
            ),
            onSubmitted: (_) => _signIn(),
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              onPressed: _busy
                  ? null
                  : () => setState(() {
                      _useRecoveryCode = !_useRecoveryCode;
                      _secondFactor.clear();
                    }),
              child: Text(
                _useRecoveryCode
                    ? 'Use authenticator code'
                    : 'Use a recovery code',
              ),
            ),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy ? null : _signIn,
          child: Text(_busy ? 'Signing in…' : 'Continue'),
        ),
      ],
    );
  }

  Widget _buildOwnerStart() {
    return _Panel(
      title: 'Trust this phone',
      subtitle: 'This is a one-time security step for a new owner phone. Verify the code sent to your verified Otya email, then confirm with your authenticator or a recovery code.',
      children: [
        const _EnrollmentStep(number: '1', text: 'OTYA account signed in'),
        const _EnrollmentStep(number: '2', text: 'Confirm email code'),
        const _EnrollmentStep(
          number: '3',
          text: 'Confirm authenticator or recovery code',
        ),
        if (_ownerAuthenticatorSetup) ...[
          const SizedBox(height: 12),
          const Text(
            'Finish authenticator setup on your same Otya account in Account Security. Save your recovery codes and sign in again if prompted.',
          ),
          const SelectableText('https://space.otya.site/account/security/'),
          TextButton.icon(
            onPressed: () async {
              await Clipboard.setData(
                const ClipboardData(
                  text: 'https://space.otya.site/account/security/',
                ),
              );
              if (mounted) {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Security page link copied')),
                );
              }
            },
            icon: const Icon(Icons.copy),
            label: const Text('Copy security page link'),
          ),
        ],
        const SizedBox(height: 16),
        FilledButton.icon(
          onPressed: _busy ? null : _startOwnerUnlock,
          icon: const Icon(Icons.phonelink_lock_rounded),
          label: Text(
            _busy
                ? 'Checking…'
                : _ownerAuthenticatorSetup
                ? 'I finished setup — trust this phone'
                : 'Trust this phone',
          ),
        ),
        const SizedBox(height: 8),
        TextButton(
          onPressed: _busy ? null : _signOut,
          child: const Text('Sign out'),
        ),
      ],
    );
  }

  Widget _buildOwnerTotp() {
    return _Panel(
      title: 'Confirm it is you',
      subtitle: _useRecoveryCode
          ? 'Enter one unused recovery code from OTYA Account Security. It can only be used once.'
          : 'Enter the current six-digit code from your OTYA authenticator app.',
      children: [
        TextField(
          controller: _secondFactor,
          autofocus: true,
          keyboardType: _useRecoveryCode
              ? TextInputType.text
              : TextInputType.number,
          textCapitalization: TextCapitalization.characters,
          maxLength: _useRecoveryCode ? 32 : 6,
          autofillHints: const [AutofillHints.oneTimeCode],
          decoration: InputDecoration(
            labelText: _useRecoveryCode
                ? 'Recovery code'
                : 'Authenticator code',
            counterText: '',
          ),
          onSubmitted: (_) => _verifyTotpAndTrustDevice(),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton(
            onPressed: _busy
                ? null
                : () => setState(() {
                    _useRecoveryCode = !_useRecoveryCode;
                    _secondFactor.clear();
                  }),
            child: Text(
              _useRecoveryCode
                  ? 'Use authenticator code'
                  : 'Use a recovery code',
            ),
          ),
        ),
        const SizedBox(height: 12),
        FilledButton(
          onPressed: _busy ? null : _verifyTotpAndTrustDevice,
          child: Text(_busy ? 'Verifying…' : 'Verify and trust this phone'),
        ),
      ],
    );
  }

  Widget _buildOtp() {
    return _Panel(
      title: 'Check your email',
      subtitle: 'Enter the five-character code sent to your verified Otya email. You will then confirm with your authenticator or a recovery code. The code expires quickly and is never stored by O.',
      children: [
        TextField(
          controller: _otp,
          autofocus: true,
          textCapitalization: TextCapitalization.characters,
          maxLength: 5,
          decoration: const InputDecoration(
            labelText: 'Device enrollment code',
            counterText: '',
          ),
          onSubmitted: (_) => _verifyOtpAndTrustDevice(),
        ),
        const SizedBox(height: 16),
        FilledButton(
          onPressed: _busy ? null : _verifyOtpAndTrustDevice,
          child: Text(_busy ? 'Checking…' : 'Verify and trust this phone'),
        ),
        TextButton(
          onPressed: _busy ? null : _startOwnerUnlock,
          child: const Text('Send a new code'),
        ),
      ],
    );
  }
}

class _EnrollmentStep extends StatelessWidget {
  const _EnrollmentStep({required this.number, required this.text});
  final String number;
  final String text;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        children: [
          Container(
            width: 25,
            height: 25,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              color: scheme.primaryContainer,
            ),
            child: Text(
              number,
              style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w800),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(child: Text(text, style: const TextStyle(fontSize: 13))),
        ],
      ),
    );
  }
}

class _LoadingOwner extends StatelessWidget {
  const _LoadingOwner();

  @override
  Widget build(BuildContext context) {
    return const Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [_Orb(size: 66), SizedBox(height: 16), Text('Opening O…')],
        ),
      ),
    );
  }
}

class _OIdentity extends StatelessWidget {
  const _OIdentity();

  @override
  Widget build(BuildContext context) {
    return const Column(
      children: [
        Text(
          'O',
          style: TextStyle(
            fontSize: 72,
            fontWeight: FontWeight.w900,
            letterSpacing: -3,
            color: Color(0xFF1677FF),
          ),
        ),
        SizedBox(height: 4),
        Text(
          'O',
          style: TextStyle(
            fontSize: 30,
            fontWeight: FontWeight.w800,
            letterSpacing: -0.8,
          ),
        ),
        SizedBox(height: 5),
        Text('Your private Otya intelligence'),
      ],
    );
  }
}

class _Orb extends StatelessWidget {
  const _Orb({required this.size});
  final double size;

  @override
  Widget build(BuildContext context) {
    return SizedBox.square(
      dimension: size,
      child: const CircularProgressIndicator(strokeWidth: 2.4),
    );
  }
}

class _Panel extends StatelessWidget {
  const _Panel({
    required this.title,
    required this.subtitle,
    required this.children,
  });
  final String title;
  final String subtitle;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(22),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              title,
              style: const TextStyle(
                fontSize: 23,
                fontWeight: FontWeight.w800,
                letterSpacing: -.6,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              subtitle,
              style: TextStyle(color: scheme.onSurfaceVariant, height: 1.45),
            ),
            const SizedBox(height: 22),
            ...children,
          ],
        ),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice({required this.text, this.error = false});
  final String text;
  final bool error;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: error ? scheme.errorContainer : scheme.secondaryContainer,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Text(
        text,
        style: TextStyle(
          color: error ? scheme.onErrorContainer : scheme.onSecondaryContainer,
          height: 1.4,
        ),
      ),
    );
  }
}
