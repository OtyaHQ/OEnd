// Keep the pinned Flutter SDK Material widgets until the replacement is qualified.
// ignore: deprecated_member_use
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'client_auth.dart';

class NativeRegistration extends StatefulWidget {
  const NativeRegistration({super.key, this.auth = const OtyaAuth(), this.existingSession});
  final OtyaAuth auth;
  final ClientSession? existingSession;

  @override
  State<NativeRegistration> createState() => _NativeRegistrationState();
}

class _NativeRegistrationState extends State<NativeRegistration> {
  final name = TextEditingController();
  final email = TextEditingController();
  final phone = TextEditingController();
  final password = TextEditingController();
  final code = TextEditingController();
  late Future<Map<String, dynamic>> config = widget.auth.registrationConfig();
  late int step = widget.existingSession == null ? 0 : 2;
  bool consent = false;
  bool busy = false;
  String? message;
  late ClientSession? session = widget.existingSession;

  @override
  void dispose() {
    for (final field in [name, email, phone, password, code]) { field.dispose(); }
    final current = session;
    if (current != null && widget.existingSession == null) widget.auth.logout(current).catchError((Object _) {});
    super.dispose();
  }

  Future<void> legal(String document) async {
    try {
      if (await launchUrl(Uri.parse('https://otya.site/$document'), mode: LaunchMode.externalApplication)) return;
    } catch (_) {}
    if (mounted) setState(() => message = 'Could not open the $document page.');
  }

  Future<void> resendEmail() async {
    if (busy || session == null) return;
    setState(() { busy = true; message = null; });
    try {
      await widget.auth.resendVerification(session!);
      if (mounted) setState(() => message = 'Check your inbox for the latest verification code.');
    } catch (_) {
      if (mounted) setState(() => message = 'Could not confirm delivery. Wait before trying again.');
    } finally { if (mounted) setState(() => busy = false); }
  }

  Future<void> next(Map<String, dynamic> settings) async {
    if (busy) return;
    final address = email.text.trim().toLowerCase();
    final number = phone.text.trim();
    final otp = code.text.trim().toUpperCase();
    if (step == 0 && (!consent || name.text.trim().isEmpty ||
        !RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(address) ||
        !RegExp(r'^\+256[0-9]{9}$').hasMatch(number) ||
        password.text.length < 8 || password.text.length > 1024)) {
      setState(() => message = 'Enter your name, email, valid +256 phone number, password of at least 8 characters, and accept the terms and privacy notice.');
      return;
    }
    if (step == 2 && !RegExp(r'^\+256[0-9]{9} && !RegExp(r'^[A-Z][0-9]{4}$').hasMatch(otp)) {
      setState(() => message = 'Enter the code exactly as received.');
      return;
    }
    setState(() { busy = true; message = null; });
    try {
      if (step == 0) {
        final created = await widget.auth.register(name.text.trim(), address, password.text,
            settings['terms_version'] as String, settings['privacy_version'] as String);
        if (!mounted) { try { await widget.auth.logout(created); } catch (_) {} return; }
        session = created;
        password.clear();
        setState(() => step = 1);
      } else if (step == 1) {
        await widget.auth.verifyEmail(session!, otp);
        if (mounted) { code.clear(); setState(() => step = 2); }
      } else if (step == 2) {
        if (await widget.auth.ready(session!)) {
          if (mounted) {
            final complete = session;
            session = null;
            Navigator.of(context).pop(complete);
          }
          return;
        }
        if (!RegExp(r'^\+256[0-9]{9}
        if (mounted) setState(() => step = 3);
      } else {
        await widget.auth.verifyPhone(session!, otp);
        if (!await widget.auth.ready(session!)) throw const AuthFailure('UNAVAILABLE');
        if (mounted) {
          final complete = session;
          session = null;
          Navigator.of(context).pop(complete);
        }
      }
    } catch (_) {
      if (mounted) setState(() => message = 'Could not complete this step. Check your details or code and try again. If an account was already created, use sign-in or contact Otya support.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget field(TextEditingController controller, String label, {bool secret = false, TextInputType? keyboard}) =>
      TextField(controller: controller, enabled: !busy, obscureText: secret,
          keyboardType: keyboard, decoration: InputDecoration(labelText: label));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.existingSession == null ? 'Create Otya account' : 'Complete phone verification')),
    body: SafeArea(child: FutureBuilder<Map<String, dynamic>>(
      future: config,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        final settings = snapshot.data;
        if (settings == null || settings['registration_enabled'] != true ||
            settings['terms_version'] is! String || settings['privacy_version'] is! String) {
          return ListView(padding: const EdgeInsets.all(24), children: [
            const Text('Customer registration is not available yet. You can continue browsing or visit the shop without an account.'),
            TextButton(onPressed: () => setState(() => config = widget.auth.registrationConfig()), child: const Text('Try again')),
          ]);
        }
        return ListView(padding: const EdgeInsets.all(24), children: [
          if (step == 0) ...[
            const Text('An account is optional. A verified phone number is required if you choose to register.'),
            field(name, 'Name'),
            field(phone, 'Phone number (+256)', keyboard: TextInputType.phone),
            field(email, 'Email address', keyboard: TextInputType.emailAddress),
            field(password, 'Password', secret: true),
            Wrap(children: [
              TextButton(onPressed: () => legal('terms'), child: const Text('Terms')),
              TextButton(onPressed: () => legal('privacy'), child: const Text('Privacy notice')),
            ]),
            CheckboxListTile(value: consent, onChanged: busy ? null : (value) => setState(() => consent = value ?? false),
                title: const Text('I accept the terms and privacy notice')),
          ] else if (step == 1) ...[
            const Text('Check your email for the verification code sent when you registered.'),
            field(code, 'Email code'),
            TextButton(onPressed: busy ? null : resendEmail, child: const Text('Request another email code if needed')),
          ] else if (step == 2) ...[
            const Text('Verify your phone number to complete your customer account.'),
            field(phone, 'Phone number (+256)', keyboard: TextInputType.phone),
          ] else ...[
            const Text('Enter the code sent to your phone.'),
            field(code, 'Phone code'),
            TextButton(onPressed: busy ? null : () => setState(() { step = 2; code.clear(); message = null; }),
                child: const Text('Change number or request another code after one minute')),
          ],
          if (message != null) Text(message!),
          const SizedBox(height: 16),
          FilledButton(onPressed: busy ? null : () => next(settings),
              child: Text(busy ? 'Please wait…' : ['Create account', 'Verify email', 'Send SMS code', 'Verify phone'][step])),
        ]);
      },
    )),
  );
}
).hasMatch(number)) {
      setState(() => message = 'Enter your Uganda phone number in +256 format.');
      return;
    }
    if ((step == 1 || step == 3) && !RegExp(r'^[A-Z][0-9]{4}$').hasMatch(otp)) {
      setState(() => message = 'Enter the code exactly as received.');
      return;
    }
    setState(() { busy = true; message = null; });
    try {
      if (step == 0) {
        final created = await widget.auth.register(name.text.trim(), address, password.text,
            settings['terms_version'] as String, settings['privacy_version'] as String);
        if (!mounted) { try { await widget.auth.logout(created); } catch (_) {} return; }
        session = created;
        password.clear();
        setState(() => step = 1);
      } else if (step == 1) {
        await widget.auth.verifyEmail(session!, otp);
        if (mounted) { code.clear(); setState(() => step = 2); }
      } else if (step == 2) {
        await widget.auth.requestPhone(session!, number);
        if (mounted) setState(() => step = 3);
      } else {
        await widget.auth.verifyPhone(session!, otp);
        if (!await widget.auth.ready(session!)) throw const AuthFailure('UNAVAILABLE');
        if (mounted) {
          final complete = session;
          session = null;
          Navigator.of(context).pop(complete);
        }
      }
    } catch (_) {
      if (mounted) setState(() => message = 'Could not complete this step. Check your details or code and try again. If an account was already created, use sign-in or contact Otya support.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget field(TextEditingController controller, String label, {bool secret = false, TextInputType? keyboard}) =>
      TextField(controller: controller, enabled: !busy, obscureText: secret,
          keyboardType: keyboard, decoration: InputDecoration(labelText: label));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Create Otya account')),
    body: SafeArea(child: FutureBuilder<Map<String, dynamic>>(
      future: config,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        final settings = snapshot.data;
        if (settings == null || settings['registration_enabled'] != true ||
            settings['terms_version'] is! String || settings['privacy_version'] is! String) {
          return ListView(padding: const EdgeInsets.all(24), children: [
            const Text('Customer registration is not available yet. You can continue browsing or visit the shop without an account.'),
            TextButton(onPressed: () => setState(() => config = widget.auth.registrationConfig()), child: const Text('Try again')),
          ]);
        }
        return ListView(padding: const EdgeInsets.all(24), children: [
          if (step == 0) ...[
            const Text('An account is optional. A verified phone number is required if you choose to register.'),
            field(name, 'Name'),
            field(phone, 'Phone number (+256)', keyboard: TextInputType.phone),
            field(email, 'Email address', keyboard: TextInputType.emailAddress),
            field(password, 'Password', secret: true),
            Wrap(children: [
              TextButton(onPressed: () => legal('terms'), child: const Text('Terms')),
              TextButton(onPressed: () => legal('privacy'), child: const Text('Privacy notice')),
            ]),
            CheckboxListTile(value: consent, onChanged: busy ? null : (value) => setState(() => consent = value ?? false),
                title: const Text('I accept the terms and privacy notice')),
          ] else if (step == 1) ...[
            const Text('Check your email for the verification code sent when you registered.'),
            field(code, 'Email code'),
          ] else if (step == 2)
            Text('Send a verification code to ${phone.text.trim()}.')
          else ...[
            const Text('Enter the code sent to your phone.'),
            field(code, 'Phone code'),
          ],
          if (message != null) Text(message!),
          const SizedBox(height: 16),
          FilledButton(onPressed: busy ? null : () => next(settings),
              child: Text(busy ? 'Please wait…' : ['Create account', 'Verify email', 'Send SMS code', 'Verify phone'][step])),
        ]);
      },
    )),
  );
}
).hasMatch(number)) {
          if (mounted) setState(() => message = 'Enter your Uganda phone number in +256 format.');
          return;
        }
        await widget.auth.requestPhone(session!, number);
        if (mounted) setState(() => step = 3);
      } else {
        await widget.auth.verifyPhone(session!, otp);
        if (!await widget.auth.ready(session!)) throw const AuthFailure('UNAVAILABLE');
        if (mounted) {
          final complete = session;
          session = null;
          Navigator.of(context).pop(complete);
        }
      }
    } catch (_) {
      if (mounted) setState(() => message = 'Could not complete this step. Check your details or code and try again. If an account was already created, use sign-in or contact Otya support.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget field(TextEditingController controller, String label, {bool secret = false, TextInputType? keyboard}) =>
      TextField(controller: controller, enabled: !busy, obscureText: secret,
          keyboardType: keyboard, decoration: InputDecoration(labelText: label));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.existingSession == null ? 'Create Otya account' : 'Complete phone verification')),
    body: SafeArea(child: FutureBuilder<Map<String, dynamic>>(
      future: config,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        final settings = snapshot.data;
        if (settings == null || settings['registration_enabled'] != true ||
            settings['terms_version'] is! String || settings['privacy_version'] is! String) {
          return ListView(padding: const EdgeInsets.all(24), children: [
            const Text('Customer registration is not available yet. You can continue browsing or visit the shop without an account.'),
            TextButton(onPressed: () => setState(() => config = widget.auth.registrationConfig()), child: const Text('Try again')),
          ]);
        }
        return ListView(padding: const EdgeInsets.all(24), children: [
          if (step == 0) ...[
            const Text('An account is optional. A verified phone number is required if you choose to register.'),
            field(name, 'Name'),
            field(phone, 'Phone number (+256)', keyboard: TextInputType.phone),
            field(email, 'Email address', keyboard: TextInputType.emailAddress),
            field(password, 'Password', secret: true),
            Wrap(children: [
              TextButton(onPressed: () => legal('terms'), child: const Text('Terms')),
              TextButton(onPressed: () => legal('privacy'), child: const Text('Privacy notice')),
            ]),
            CheckboxListTile(value: consent, onChanged: busy ? null : (value) => setState(() => consent = value ?? false),
                title: const Text('I accept the terms and privacy notice')),
          ] else if (step == 1) ...[
            const Text('Check your email for the verification code sent when you registered.'),
            field(code, 'Email code'),
          ] else if (step == 2) ...[
            const Text('Verify your phone number to complete your customer account.'),
            field(phone, 'Phone number (+256)', keyboard: TextInputType.phone),
          ] else ...[
            const Text('Enter the code sent to your phone.'),
            field(code, 'Phone code'),
            TextButton(onPressed: busy ? null : () => setState(() { step = 2; code.clear(); message = null; }),
                child: const Text('Change number or request another code after one minute')),
          ],
          if (message != null) Text(message!),
          const SizedBox(height: 16),
          FilledButton(onPressed: busy ? null : () => next(settings),
              child: Text(busy ? 'Please wait…' : ['Create account', 'Verify email', 'Send SMS code', 'Verify phone'][step])),
        ]);
      },
    )),
  );
}
).hasMatch(number)) {
      setState(() => message = 'Enter your Uganda phone number in +256 format.');
      return;
    }
    if ((step == 1 || step == 3) && !RegExp(r'^[A-Z][0-9]{4}$').hasMatch(otp)) {
      setState(() => message = 'Enter the code exactly as received.');
      return;
    }
    setState(() { busy = true; message = null; });
    try {
      if (step == 0) {
        final created = await widget.auth.register(name.text.trim(), address, password.text,
            settings['terms_version'] as String, settings['privacy_version'] as String);
        if (!mounted) { try { await widget.auth.logout(created); } catch (_) {} return; }
        session = created;
        password.clear();
        setState(() => step = 1);
      } else if (step == 1) {
        await widget.auth.verifyEmail(session!, otp);
        if (mounted) { code.clear(); setState(() => step = 2); }
      } else if (step == 2) {
        await widget.auth.requestPhone(session!, number);
        if (mounted) setState(() => step = 3);
      } else {
        await widget.auth.verifyPhone(session!, otp);
        if (!await widget.auth.ready(session!)) throw const AuthFailure('UNAVAILABLE');
        if (mounted) {
          final complete = session;
          session = null;
          Navigator.of(context).pop(complete);
        }
      }
    } catch (_) {
      if (mounted) setState(() => message = 'Could not complete this step. Check your details or code and try again. If an account was already created, use sign-in or contact Otya support.');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Widget field(TextEditingController controller, String label, {bool secret = false, TextInputType? keyboard}) =>
      TextField(controller: controller, enabled: !busy, obscureText: secret,
          keyboardType: keyboard, decoration: InputDecoration(labelText: label));

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Create Otya account')),
    body: SafeArea(child: FutureBuilder<Map<String, dynamic>>(
      future: config,
      builder: (context, snapshot) {
        if (snapshot.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator());
        final settings = snapshot.data;
        if (settings == null || settings['registration_enabled'] != true ||
            settings['terms_version'] is! String || settings['privacy_version'] is! String) {
          return ListView(padding: const EdgeInsets.all(24), children: [
            const Text('Customer registration is not available yet. You can continue browsing or visit the shop without an account.'),
            TextButton(onPressed: () => setState(() => config = widget.auth.registrationConfig()), child: const Text('Try again')),
          ]);
        }
        return ListView(padding: const EdgeInsets.all(24), children: [
          if (step == 0) ...[
            const Text('An account is optional. A verified phone number is required if you choose to register.'),
            field(name, 'Name'),
            field(phone, 'Phone number (+256)', keyboard: TextInputType.phone),
            field(email, 'Email address', keyboard: TextInputType.emailAddress),
            field(password, 'Password', secret: true),
            Wrap(children: [
              TextButton(onPressed: () => legal('terms'), child: const Text('Terms')),
              TextButton(onPressed: () => legal('privacy'), child: const Text('Privacy notice')),
            ]),
            CheckboxListTile(value: consent, onChanged: busy ? null : (value) => setState(() => consent = value ?? false),
                title: const Text('I accept the terms and privacy notice')),
          ] else if (step == 1) ...[
            const Text('Check your email for the verification code sent when you registered.'),
            field(code, 'Email code'),
          ] else if (step == 2)
            Text('Send a verification code to ${phone.text.trim()}.')
          else ...[
            const Text('Enter the code sent to your phone.'),
            field(code, 'Phone code'),
          ],
          if (message != null) Text(message!),
          const SizedBox(height: 16),
          FilledButton(onPressed: busy ? null : () => next(settings),
              child: Text(busy ? 'Please wait…' : ['Create account', 'Verify email', 'Send SMS code', 'Verify phone'][step])),
        ]);
      },
    )),
  );
}
