import 'package:material_ui/material_ui.dart';
import 'customer_api.dart';
import 'session_store.dart';

void main() {
  const origin = String.fromEnvironment('OTYA_API_ORIGIN', defaultValue: 'https://api.otya.site');
  runApp(OtyaClient(account: CustomerAccount(CustomerHttp(origin).call, store: const AndroidCustomerSessionStore())));
}

class OtyaClient extends StatelessWidget {
  const OtyaClient({required this.account, super.key});
  final CustomerAccount account;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Otya Client',
    theme: ThemeData(colorSchemeSeed: const Color(0xff083b68), useMaterial3: true),
    home: CustomerHome(account: account),
  );
}

class CustomerHome extends StatefulWidget {
  const CustomerHome({required this.account, super.key});
  final CustomerAccount account;

  @override
  State<CustomerHome> createState() => _CustomerHomeState();
}

class _CustomerHomeState extends State<CustomerHome> {
  final email = TextEditingController();
  final code = TextEditingController();
  final factor = TextEditingController();
  bool sent = false;
  bool mfa = false;
  bool recovery = false;
  bool busy = false;
  String message = '';
  Map<String, dynamic>? profile;
  List<String>? notices;
  List<Map<String,dynamic>>? receipts;
  List<Map<String,dynamic>>? storage;
  bool moreReceipts=false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) perform(() async {
        if (await widget.account.restoreSession()) await loadProfile();
      });
    });
  }

  @override
  void dispose() {
    email.dispose();
    code.dispose();
    factor.dispose();
    super.dispose();
  }

  Future<void> perform(Future<void> Function() action) async {
    if (busy) return;
    setState(() { busy = true; message = ''; });
    try {
      await action();
    } on CustomerFailure catch (failure) {
      if (!mounted) return;
      if (failure.code == 'TWO_FACTOR_REQUIRED' || failure.code == 'TWO_FACTOR_INVALID') {
        mfa = true;
        message = 'Enter your authenticator or recovery code.';
      } else if (failure.status == 429) {
        message = 'Too many attempts. Please wait before trying again.';
      } else if (failure.status == 401) {
        message = 'Sign-in or session verification failed. Please try again.';
      } else {
        message = 'This service is currently unavailable. Please try again later.';
      }
    } finally {
      if (mounted) setState(() { busy = false; });
    }
  }

  Future<void> loadProfile() async {
    final data = await widget.account.profile();
    if (!mounted) return;
    final user = data['user'];
    profile = user is Map<String, dynamic> ? user : null;
  }

  Future<void> loadNotices() async {
    final data = await widget.account.notices();
    if (!mounted) return;
    final items = data['notices'];
    if (items is! List) throw const CustomerFailure(503);
    notices = items.whereType<Map<String, dynamic>>()
        .map((item) => item['text']).whereType<String>().toList();
  }

  Future<void> loadReceipts() async {
    final data = await widget.account.receipts();
    if (!mounted) return;
    final items = data['receipts'];
    if (items is! List || !items.every((item)=>item is Map<String,dynamic>)) throw const CustomerFailure(503);
    receipts = items.cast<Map<String,dynamic>>();
    moreReceipts = data['nextCursor'] is String;
  }

  Future<void> loadStorage() async {
    final data = await widget.account.storage();
    if (!mounted) return;
    final items = data['objects'];
    if (items is! List || !items.every((item)=>item is Map<String,dynamic>)) throw const CustomerFailure(503);
    storage=items.cast<Map<String,dynamic>>();
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = widget.account.signedIn;
    return Scaffold(
      appBar: AppBar(title: const Text('Otya')),
      body: SafeArea(child: Center(child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520),
        child: ListView(padding: const EdgeInsets.all(24), children: [
          Text(signedIn ? 'Your account' : 'Welcome to Otya', style: Theme.of(context).textTheme.headlineMedium),
          const SizedBox(height: 16),
          if (!signedIn) ...[
            const Text('Sign in to your customer account with an email code.'),
            TextButton(onPressed: busy ? null : () => perform(() async { if (await widget.account.restoreSession()) await loadProfile(); }), child: const Text('Restore saved session')),
            TextField(controller: email, enabled: !busy && !sent, keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email')),
            if (!sent) FilledButton(
              onPressed: busy ? null : () => perform(() async {
                final address = email.text.trim();
                if (!address.contains('@') || address.length > 254) { message = 'Enter a valid email address.'; return; }
                await widget.account.requestCode(address);
                if (!mounted) return;
                sent = true;
                message = 'If your account is eligible, a code will arrive by email.';
              }),
              child: const Text('Request sign-in code'),
            ),
            if (sent) ...[
              TextField(controller: code, enabled: !busy, obscureText: true, decoration: const InputDecoration(labelText: 'Email code')),
              if (mfa) ...[
                TextField(controller: factor, enabled: !busy, obscureText: true,
                  decoration: InputDecoration(labelText: recovery ? 'Recovery code' : 'Authenticator code')),
                TextButton(onPressed: busy ? null : () => setState(() { recovery = !recovery; factor.clear(); }),
                  child: Text(recovery ? 'Use authenticator instead' : 'Use recovery code instead')),
              ],
              FilledButton(onPressed: busy ? null : () => perform(() async {
                if (code.text.trim().isEmpty) { message = 'Enter your email code.'; return; }
                await widget.account.signIn(email.text.trim(), code.text.trim(),
                  totp: mfa && !recovery ? factor.text.trim() : null,
                  recovery: mfa && recovery ? factor.text.trim() : null);
                if (!mounted) return;
                code.clear(); factor.clear(); email.clear();
                sent = mfa = recovery = false;
                profile = null; notices = null; receipts = null; storage = null;
                await loadProfile();
              }), child: const Text('Sign in')),
              TextButton(onPressed: busy ? null : () => setState(() { sent = mfa = recovery = false; code.clear(); factor.clear(); message = ''; }),
                child: const Text('Use a different email or request another code')),
            ],
          ] else ...[
            if (profile != null) Text((profile!['email'] ?? '').toString()),
            OutlinedButton(onPressed: busy ? null : () => perform(loadProfile), child: const Text('Refresh account')),
            const SizedBox(height: 20),
            Text('Messages', style: Theme.of(context).textTheme.titleLarge),
            OutlinedButton(onPressed: busy ? null : () => perform(loadNotices), child: const Text('Check messages')),
            if (notices != null) ...[
              if (notices!.isEmpty) const Text('No messages found.'),
              for (final notice in notices!) ListTile(title: Text(notice)),
            ],
            const SizedBox(height: 20),
            Text('Purchase receipts', style: Theme.of(context).textTheme.titleLarge),
            OutlinedButton(onPressed: busy ? null : () => perform(loadReceipts), child: const Text('View receipts')),
            if (receipts != null) ...[
              if (receipts!.isEmpty) const Text('No shared receipts found.'),
              for (final receipt in receipts!) ListTile(
                title: Text((receipt['receiptNumber'] ?? '').toString()),
                subtitle: Text('UGX ${receipt['totalAmount']} · Recorded ${receipt['completedAt']}\nStatus at capture: ${receipt['statusAtCapture']}'),
              ),
              if (moreReceipts) const Text('First page of shared receipts. Contact support for additional records.'),
              const Text('Receipt copies reflect the sale at capture, not current refund or settlement status.'),
            ],
            const SizedBox(height: 20),
            Text('Private storage', style: Theme.of(context).textTheme.titleLarge),
            OutlinedButton(onPressed: busy ? null : () => perform(loadStorage), child: const Text('View stored records')),
            if (storage != null) ...[
              if(storage!.isEmpty) const Text('No stored records found.'),
              for(final item in storage!) ListTile(title:Text((item['id']??'').toString()),subtitle:Text('${item['bytes']} bytes')),
            ],
            FilledButton(onPressed: busy ? null : () => perform(() async {
              profile = null; notices = null; receipts = null; storage = null;
              try { await widget.account.signOut(); }
              on CustomerFailure catch (error) { message = error.code == 'LOGOUT_NOT_CONFIRMED' || error.code == 'SECURE_STORAGE_UNAVAILABLE' ? 'Sign-out storage cleanup could not be confirmed. Contact support if the saved session returns.' : 'Signed out on this device. Server revocation could not be confirmed.'; }
            }), child: const Text('Sign out')),
          ],
          if (busy) const LinearProgressIndicator(),
          if (message.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 16), child: Text(message, semanticsLabel: message)),
        ]),
      ))),
    );
  }
}
