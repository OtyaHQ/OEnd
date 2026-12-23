// Keep the pinned Flutter SDK Material widgets until the replacement is qualified.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';

import 'client_auth.dart';

class NativeSignIn extends StatefulWidget {
  const NativeSignIn({super.key, required this.auth});
  final ClientAuth auth;

  @override
  State<NativeSignIn> createState() => _NativeSignInState();
}

class _NativeSignInState extends State<NativeSignIn> {
  final email = TextEditingController();
  final code = TextEditingController();
  final factor = TextEditingController();
  String? target;
  String? message;
  bool busy = false;
  bool requireFactor = false;
  bool recovery = false;

  @override
  void dispose() {
    email.dispose();
    code.dispose();
    factor.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (busy) return;
    final address = email.text.trim().toLowerCase();
    final otp = code.text.trim().toUpperCase();
    if (target == null &&
        (address.length > 254 ||
            !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(address))) {
      setState(() => message = 'Enter a valid email address.');
      return;
    }
    if (target != null &&
        (!RegExp(r'^[A-Z][0-9]{4}$').hasMatch(otp) ||
            (requireFactor && factor.text.trim().isEmpty))) {
      setState(() => message = 'Enter the requested code.');
      return;
    }
    setState(() {
      busy = true;
      message = null;
    });
    try {
      if (target == null) {
        await widget.auth.requestCode(address);
        if (mounted) setState(() => target = address);
      } else {
        final session = await widget.auth.verify(target!, otp,
            authenticator: requireFactor && !recovery ? factor.text.trim() : null,
            recovery: requireFactor && recovery ? factor.text.trim() : null);
        if (mounted) {
          Navigator.of(context).pop(session);
        } else {
          // A cancelled route must not leave an unused refresh session.
          try { await widget.auth.logout(session); } catch (_) {}
        }
      }
    } on AuthFailure catch (error) {
      if (mounted) {
        setState(() {
          if (error.code == 'TWO_FACTOR_REQUIRED' ||
              error.code == 'TWO_FACTOR_INVALID') {
            requireFactor = true;
          }
          message = switch (error.code) {
            'TWO_FACTOR_REQUIRED' => 'Enter your authenticator or recovery code.',
            'TWO_FACTOR_INVALID' => 'Check your authenticator or recovery code.',
            'INVALID_CODE' => 'Invalid or expired sign-in code.',
            'RATE_LIMITED' => 'Too many attempts. Try again later.',
            _ => 'Sign-in is temporarily unavailable. Try again.',
          };
        });
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Sign in to Otya')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(24),
          children: [
            if (target == null)
              TextField(controller: email, enabled: !busy,
                  keyboardType: TextInputType.emailAddress,
                  autofillHints: const [AutofillHints.email],
                  decoration: const InputDecoration(labelText: 'Email address'))
            else ...[
              Text('If an account matches $target, a code will arrive. Check spam or junk. Wait at least one minute before requesting another.'),
              TextField(controller: code, enabled: !busy,
                  textCapitalization: TextCapitalization.characters,
                  autocorrect: false, maxLength: 5,
                  autofillHints: const [AutofillHints.oneTimeCode],
                  decoration: const InputDecoration(labelText: 'Email code')),
              if (requireFactor) ...[
                TextField(controller: factor, enabled: !busy, obscureText: true,
                    decoration: InputDecoration(labelText: recovery ? 'Recovery code' : 'Authenticator code')),
                TextButton(onPressed: busy ? null : () => setState(() {
                  recovery = !recovery;
                  factor.clear();
                }), child: Text(recovery ? 'Use authenticator' : 'Use recovery code')),
              ],
            ],
            if (message != null) Text(message!, semanticsLabel: message),
            const SizedBox(height: 20),
            FilledButton(onPressed: busy ? null : submit,
                child: Text(busy ? 'Please wait…' : target == null ? 'Send code' : 'Verify and sign in')),
            if (target != null)
              TextButton(onPressed: busy ? null : () => setState(() {
                target = null;
                requireFactor = false;
                recovery = false;
                code.clear();
                factor.clear();
                message = null;
              }), child: const Text('Change email or start again')),
          ],
        ),
      ),
    );
  }
}
