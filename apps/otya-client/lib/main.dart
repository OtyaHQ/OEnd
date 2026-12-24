import 'dart:convert';
import 'package:flutter/services.dart' show AutofillHints, Clipboard, ClipboardData;
import 'package:material_ui/material_ui.dart';
import 'customer_api.dart';
import 'customer_files.dart';
import 'session_store.dart';

void main() {
  const origin = String.fromEnvironment('OTYA_API_ORIGIN', defaultValue: 'https://api.otya.site');
  final uri = Uri.parse(origin);
  final localTest = ['127.0.0.1', 'localhost', '::1'].contains(uri.host);
  runApp(OtyaClient(
    account: CustomerAccount(CustomerHttp(origin).call, store: const AndroidCustomerSessionStore()),
    localTest: localTest,
    testEnvironment: origin != 'https://api.otya.site',
  ));
}

class OtyaClient extends StatelessWidget {
  const OtyaClient({required this.account, this.localTest = false, this.testEnvironment = false, super.key});
  final CustomerAccount account;
  final bool localTest;
  final bool testEnvironment;

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Otya Client',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff1677ff)).copyWith(
        primary: const Color(0xff0758cf),
        onPrimary: Colors.white,
      ),
      useMaterial3: true,
      scaffoldBackgroundColor: const Color(0xfff6f9fd),
      inputDecorationTheme: InputDecorationTheme(
        filled: true, fillColor: Colors.white,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(16)),
      ),
      filledButtonTheme: FilledButtonThemeData(style: FilledButton.styleFrom(
        minimumSize: const Size(0, 52),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      )),
    ),
    home: CustomerHome(account: account, localTest: localTest, testEnvironment: testEnvironment),
  );
}

class CustomerHome extends StatefulWidget {
  const CustomerHome({required this.account, this.localTest = false, this.testEnvironment = false, super.key});
  final CustomerAccount account;
  final bool localTest;
  final bool testEnvironment;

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
  List<Map<String,dynamic>>? notices;
  List<Map<String,dynamic>>? receipts;
  List<Map<String,dynamic>>? storage;
  String? noticeCursor, receiptCursor, storageCursor;
  String? openedRecord;
  String? openedText;
  final recordId = TextEditingController();
  final recordText = TextEditingController();

  void clearRecords() {
    profile = null; notices = null; receipts = null; storage = null;
    noticeCursor = receiptCursor = storageCursor = null;
    openedRecord = openedText = null;
    recordId.clear(); recordText.clear();
  }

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
    recordId.dispose(); recordText.dispose();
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
      } else if (failure.code == 'REQUEST_TIMEOUT') {
        message = 'The connection timed out. Check your network and try again.';
      } else if (failure.code == 'NETWORK_UNAVAILABLE') {
        message = 'Could not connect to Otya. Check your mobile data or Wi-Fi.';
      } else if (failure.code == 'SECURE_CONNECTION_FAILED') {
        message = 'Could not establish a secure connection. Do not change your security settings.';
      } else if (failure.code == 'SECURE_STORAGE_UNAVAILABLE') {
        message = 'Saved session could not be accessed. Try signing in again.';
      } else if (failure.status == 429) {
        message = 'Too many attempts. Please wait before trying again.';
      } else if (failure.code == 'RETRY_EXPLICITLY') {
        message = 'Session renewed. Check the current record before retrying the action.';
      } else if (failure.status == 409) {
        message = 'The record conflicts with an existing or deleted record. Choose a new record ID.';
      } else if (failure.status == 507) {
        message = 'Private storage is at its limit. Contact support or remove records you no longer need.';
      } else if (failure.code == "FILE_TOO_LARGE") {
        message = "Files must be at most 16 KiB in this environment.";
      } else if (failure.status == 400) {
        message = 'Check the record ID and content.';
      } else if (failure.status == 401) {
        message = 'Sign-in or session verification failed. Please try again.';
      } else {
        message = 'This service is currently unavailable. Please try again later.';
      }
    } finally {
      if (mounted) setState(() { busy = false; if (!widget.account.signedIn) clearRecords(); });
    }
  }

  Future<void> loadProfile() async {
    final data = await widget.account.profile();
    if (!mounted) return;
    final user = data['user'];
    profile = user is Map<String, dynamic> ? user : null;
  }

  List<Map<String,dynamic>> page(Map<String,dynamic> data, String key) {
    final items = data[key];
    if (items is! List || !items.every((item)=>item is Map<String,dynamic>)) throw const CustomerFailure(503);
    return items.cast<Map<String,dynamic>>();
  }

  String? cursor(Map<String,dynamic> data) {
    final value = data['nextCursor'];
    if (value == null) return null;
    if (value is! String || !RegExp(r'^[a-zA-Z0-9_-]{1,96}$').hasMatch(value)) throw const CustomerFailure(503);
    return value;
  }

  Future<void> loadNotices({String? after}) async {
    final data = await widget.account.notices(after: after);
    if (!mounted) return;
    notices = page(data, 'notices');
    noticeCursor = cursor(data);
  }

  Future<void> loadReceipts({String? after}) async {
    final data = await widget.account.receipts(after: after);
    if (!mounted) return;
    receipts = page(data, 'receipts');
    receiptCursor = cursor(data);
  }

  Future<void> loadStorage({String? after}) async {
    final data = await widget.account.storage(after: after);
    if (!mounted) return;
    storage = page(data, 'objects');
    storageCursor = cursor(data);
    openedRecord = openedText = null;
  }

  Future<void> openRecord(String id) async {
    openedRecord = openedText = null;
    final bytes = await widget.account.readBinaryObject(id);
    if (!mounted) return;
    try {
      openedText = utf8.decode(bytes);
    } on FormatException {
      openedText = 'Binary record. Export it to a location you choose.';
    }
    openedRecord = id;
  }

  Future<void> uploadFile() async {
    final id = recordId.text.trim();
    CustomerOperation.createObject.target(Uri.parse('https://placeholder.invalid'), recordId: id);
    final bytes = await const CustomerFiles().pick();
    if (bytes == null || !mounted) return;
    await widget.account.createBinaryObject(id, bytes);
    if (!mounted) return;
    recordId.clear();
    await loadStorage();
    message = 'Private file saved.';
  }

  Future<void> exportFile(String id) async {
    final confirmed = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
      title: const Text('Export private file?'),
      content: const Text('The exported file is decrypted. The chosen destination is outside Otya private storage.'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Export')),
      ],
    ));
    if (confirmed != true || !mounted) return;
    await perform(() async {
      final bytes = await widget.account.readBinaryObject(id);
      if (!mounted) return;
      if (await const CustomerFiles().export(id, bytes)) message = 'File exported.';
    });
  }

  Future<void> confirmDelete(String id) async {
    final confirmed = await showDialog<bool>(context: context, builder: (ctx) => AlertDialog(
      title: const Text('Delete private record?'),
      content: Text('Delete $id? This action cannot be undone here.'),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Cancel')),
        TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
      ],
    ));
    if (confirmed != true || !mounted) return;
    await perform(() async {
      await widget.account.deleteObject(id);
      await loadStorage();
    });
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = widget.account.signedIn;
    return Scaffold(
      appBar: signedIn ? AppBar(title: const Text('Otya'), leading: Padding(padding: const EdgeInsets.all(10), child: Image.asset('assets/brand/otya-master-icon.png'))) : null,
      body: SafeArea(child: Center(child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520),
        child: ListView(padding: const EdgeInsets.all(24), children: [
          if (widget.testEnvironment) ...[
            const Text('Test environment', style: TextStyle(fontWeight: FontWeight.w600)),
            if (widget.localTest) const Text('This local-only build cannot sign in from a phone without the test server. Use the remote test build when available.'),
            const SizedBox(height: 12),
          ],
          if (!signedIn) ...[
            Align(alignment: Alignment.centerLeft, child: Image.asset('assets/brand/otya-master-icon.png', width: 68, height: 68, semanticLabel: 'Otya logo')),
            const SizedBox(height: 16),
          ],
          Text(signedIn ? 'Your account' : 'Welcome to Otya', style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.bold, color: const Color(0xff08265c))),
          const SizedBox(height: 12),
          if (busy) const Padding(padding: EdgeInsets.only(bottom: 12), child: LinearProgressIndicator(semanticsLabel: 'Connecting to Otya')),
          if (message.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 16), child: Text(message, semanticsLabel: message)),
          if (!signedIn) ...[
            const Text('Sign in to your customer account with an email code.'),
            const SizedBox(height: 20),
            TextField(controller: email, enabled: !busy && !sent, keyboardType: TextInputType.emailAddress,
              autofillHints: const [AutofillHints.email], textInputAction: TextInputAction.done,
              decoration: const InputDecoration(labelText: 'Email address', prefixIcon: Icon(Icons.mail_outline))),
            const SizedBox(height: 12),
            if (!sent) FilledButton(
              onPressed: busy ? null : () => perform(() async {
                final address = email.text.trim();
                if (!RegExp(r'^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$').hasMatch(address) || address.length > 254) { message = 'Enter a valid email address.'; return; }
                await widget.account.requestCode(address);
                if (!mounted) return;
                sent = true;
                message = 'If your account is eligible, a code will arrive by email.';
              }),
              child: const Text('Request sign-in code'),
            ),
            if (!sent) ...[
              TextButton(onPressed: busy ? null : () => perform(() async { if (await widget.account.restoreSession()) { await loadProfile(); } else { message = 'No saved session found. Enter your email to sign in.'; } }), child: const Text('Restore saved session')),
            ],
            if (!sent && !widget.testEnvironment) ...[
              const SizedBox(height: 8),
              const Text('New to Otya? Create your Otya ID in your browser, then return here to sign in.'),
              const SelectableText('https://space.otya.site'),
              TextButton(onPressed: () async {
                await Clipboard.setData(const ClipboardData(text: 'https://space.otya.site'));
                if (mounted) setState(() { message = 'Account website copied. Open it in your browser.'; });
              }, child: const Text('Copy account website')),
            ],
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
                clearRecords();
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
            OutlinedButton(onPressed: busy ? null : () => perform(() => loadNotices()), child: const Text('Check messages')),
            if (notices != null) ...[
              if (notices!.isEmpty) const Text('No messages found.'),
              for (final notice in notices!) ListTile(
                title: Text((notice['text'] ?? '').toString()),
                subtitle: Text(notice['read'] == true ? 'Read' : 'Unread'),
                trailing: notice['read'] == true || notice['id'] is! String ? null : TextButton(
                  onPressed: busy ? null : () => perform(() async {
                    await widget.account.markNotice(notice['id'] as String);
                    if (mounted) notice['read'] = true;
                  }), child: const Text('Mark read')),
              ),
              if (noticeCursor != null) TextButton(onPressed: busy ? null : () => perform(() => loadNotices(after: noticeCursor)), child: const Text('Next messages')),
            ],
            const SizedBox(height: 20),
            Text('Purchase receipts', style: Theme.of(context).textTheme.titleLarge),
            OutlinedButton(onPressed: busy ? null : () => perform(() => loadReceipts()), child: const Text('View receipts')),
            if (receipts != null) ...[
              if (receipts!.isEmpty) const Text('No shared receipts found.'),
              for (final receipt in receipts!) ListTile(
                title: Text((receipt['receiptNumber'] ?? '').toString()),
                subtitle: Text('UGX ${receipt['totalAmount']} · Recorded ${receipt['completedAt']}\nStatus at capture: ${receipt['statusAtCapture']}'),
              ),
              if (receiptCursor != null) TextButton(onPressed: busy ? null : () => perform(() => loadReceipts(after: receiptCursor)), child: const Text('Next receipts')),
              const Text('Receipt copies reflect the sale at capture, not current refund or settlement status.'),
            ],
            const SizedBox(height: 20),
            Text('Private storage', style: Theme.of(context).textTheme.titleLarge),
            OutlinedButton(onPressed: busy ? null : () => perform(() => loadStorage()), child: const Text('View stored records')),
            if (storage != null) ...[
              if(storage!.isEmpty) const Text('No stored records found.'),
              for(final item in storage!) ListTile(
                title:Text((item['id']??'').toString()),subtitle:Text('${item['bytes']} bytes'),
                onTap: busy || item['id'] is! String ? null : () => perform(() => openRecord(item['id'] as String)),
                trailing: item['id'] is! String ? null : TextButton(onPressed: busy ? null : () => confirmDelete(item['id'] as String), child: const Text('Delete')),
              ),
              if (storageCursor != null) TextButton(onPressed: busy ? null : () => perform(() => loadStorage(after: storageCursor)), child: const Text('Next records')),
              if (openedRecord != null) ...[
                Text(openedRecord!, style: Theme.of(context).textTheme.titleMedium),
                Text(openedText ?? ''),
                TextButton(onPressed: busy ? null : () => exportFile(openedRecord!), child: const Text('Export file')),
                TextButton(onPressed: busy ? null : () => setState(() { openedRecord = openedText = null; }), child: const Text('Close record')),
              ],
              TextField(controller: recordId, enabled: !busy, maxLength: 96, decoration: const InputDecoration(labelText: 'New record ID')),
              OutlinedButton(onPressed: busy ? null : () => perform(uploadFile), child: const Text('Choose file (up to 16 KiB)')),
              TextField(controller: recordText, enabled: !busy, maxLines: 3, maxLength: 4096, decoration: const InputDecoration(labelText: 'Private text')),
              OutlinedButton(onPressed: busy ? null : () => perform(() async {
                await widget.account.createObject(recordId.text.trim(), recordText.text);
                if (!mounted) return;
                recordId.clear(); recordText.clear();
                await loadStorage();
                message = 'Private record saved.';
              }), child: const Text('Save private text')),
            ],
            FilledButton(onPressed: busy ? null : () => perform(() async {
              clearRecords();
              try { await widget.account.signOut(); }
              on CustomerFailure catch (error) { message = error.code == 'LOGOUT_NOT_CONFIRMED' || error.code == 'SECURE_STORAGE_UNAVAILABLE' ? 'Sign-out storage cleanup could not be confirmed. Contact support if the saved session returns.' : 'Signed out on this device. Server revocation could not be confirmed.'; }
            }), child: const Text('Sign out')),
          ],
        ]),
      ))),
    );
  }
}
).hasMatch(address) || address.length > 254) { message = 'Enter a valid email address.'; return; }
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
                clearRecords();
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
            OutlinedButton(onPressed: busy ? null : () => perform(() => loadNotices()), child: const Text('Check messages')),
            if (notices != null) ...[
              if (notices!.isEmpty) const Text('No messages found.'),
              for (final notice in notices!) ListTile(
                title: Text((notice['text'] ?? '').toString()),
                subtitle: Text(notice['read'] == true ? 'Read' : 'Unread'),
                trailing: notice['read'] == true || notice['id'] is! String ? null : TextButton(
                  onPressed: busy ? null : () => perform(() async {
                    await widget.account.markNotice(notice['id'] as String);
                    if (mounted) notice['read'] = true;
                  }), child: const Text('Mark read')),
              ),
              if (noticeCursor != null) TextButton(onPressed: busy ? null : () => perform(() => loadNotices(after: noticeCursor)), child: const Text('Next messages')),
            ],
            const SizedBox(height: 20),
            Text('Purchase receipts', style: Theme.of(context).textTheme.titleLarge),
            OutlinedButton(onPressed: busy ? null : () => perform(() => loadReceipts()), child: const Text('View receipts')),
            if (receipts != null) ...[
              if (receipts!.isEmpty) const Text('No shared receipts found.'),
              for (final receipt in receipts!) ListTile(
                title: Text((receipt['receiptNumber'] ?? '').toString()),
                subtitle: Text('UGX ${receipt['totalAmount']} · Recorded ${receipt['completedAt']}\nStatus at capture: ${receipt['statusAtCapture']}'),
              ),
              if (receiptCursor != null) TextButton(onPressed: busy ? null : () => perform(() => loadReceipts(after: receiptCursor)), child: const Text('Next receipts')),
              const Text('Receipt copies reflect the sale at capture, not current refund or settlement status.'),
            ],
            const SizedBox(height: 20),
            Text('Private storage', style: Theme.of(context).textTheme.titleLarge),
            OutlinedButton(onPressed: busy ? null : () => perform(() => loadStorage()), child: const Text('View stored records')),
            if (storage != null) ...[
              if(storage!.isEmpty) const Text('No stored records found.'),
              for(final item in storage!) ListTile(
                title:Text((item['id']??'').toString()),subtitle:Text('${item['bytes']} bytes'),
                onTap: busy || item['id'] is! String ? null : () => perform(() => openRecord(item['id'] as String)),
                trailing: item['id'] is! String ? null : TextButton(onPressed: busy ? null : () => confirmDelete(item['id'] as String), child: const Text('Delete')),
              ),
              if (storageCursor != null) TextButton(onPressed: busy ? null : () => perform(() => loadStorage(after: storageCursor)), child: const Text('Next records')),
              if (openedRecord != null) ...[
                Text(openedRecord!, style: Theme.of(context).textTheme.titleMedium),
                Text(openedText ?? ''),
                TextButton(onPressed: busy ? null : () => exportFile(openedRecord!), child: const Text('Export file')),
                TextButton(onPressed: busy ? null : () => setState(() { openedRecord = openedText = null; }), child: const Text('Close record')),
              ],
              TextField(controller: recordId, enabled: !busy, maxLength: 96, decoration: const InputDecoration(labelText: 'New record ID')),
              OutlinedButton(onPressed: busy ? null : () => perform(uploadFile), child: const Text('Choose file (up to 16 KiB)')),
              TextField(controller: recordText, enabled: !busy, maxLines: 3, maxLength: 4096, decoration: const InputDecoration(labelText: 'Private text')),
              OutlinedButton(onPressed: busy ? null : () => perform(() async {
                await widget.account.createObject(recordId.text.trim(), recordText.text);
                if (!mounted) return;
                recordId.clear(); recordText.clear();
                await loadStorage();
                message = 'Private record saved.';
              }), child: const Text('Save private text')),
            ],
            FilledButton(onPressed: busy ? null : () => perform(() async {
              clearRecords();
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
