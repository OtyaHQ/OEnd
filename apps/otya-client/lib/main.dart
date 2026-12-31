import 'dart:convert';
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
  final phoneNumber = TextEditingController();
  final phoneCode = TextEditingController();
  bool phoneChallengePending = false;
  bool linkedReceiptView = true;
  Map<String, dynamic>? receiptPreference;
  int section = 0;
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
  final receiptPageCursors = <String?>[null];
  String? openedRecord;
  String? openedText;
  final receiptSearch = TextEditingController();
  final recordId = TextEditingController();
  final recordText = TextEditingController();

  void clearRecords() {
    section = 0;
    linkedReceiptView = true; receiptPreference = null;
    profile = null; notices = null; receipts = null; storage = null;
    noticeCursor = receiptCursor = storageCursor = null;
    receiptPageCursors..clear()..add(null);
    openedRecord = openedText = null;
    receiptSearch.clear();
    phoneNumber.clear(); phoneCode.clear(); phoneChallengePending = false;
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
    phoneNumber.dispose(); phoneCode.dispose();
    receiptSearch.dispose();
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
      } else if (failure.code == 'PHONE_NUMBER_INVALID') {
        message = 'Enter a valid Ugandan mobile number.';
      } else if (failure.code == 'PHONE_CODE_INVALID') {
        message = 'The phone verification code is invalid or expired.';
      } else if (failure.code == 'PHONE_CHANGE_REQUIRES_RECOVERY') {
        message = 'Changing a verified number requires account recovery. Contact Otya support.';
      } else if (failure.code == 'PHONE_NUMBER_UNAVAILABLE') {
        message = 'This number cannot be used for this account. Contact Otya support.';
      } else if (failure.code == 'PHONE_VERIFICATION_CONFLICT') {
        message = 'Phone verification could not be completed. Refresh your account before requesting another code.';
      } else if (failure.code == 'PHONE_RETRY_EXPLICITLY') {
        message = 'Session renewed. Check your phone and account before retrying verification.';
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

  Future<void> loadReceipts({String? after, bool previous = false}) async {
    final data = linkedReceiptView
        ? await widget.account.atlasReceipts(after: after)
        : await widget.account.receipts(after: after);
    if (!mounted) return;
    final items = page(data, 'receipts');
    final next = cursor(data);
    // Reject a looping or previously visited cursor and leave the existing page
    // intact if validation fails. Never mix shared copies with linked purchases.
    if (next != null && (next == after || receiptPageCursors.contains(next) && !previous && after != null)) {
      throw const CustomerFailure(503);
    }
    if (previous) {
      receiptPageCursors.removeLast();
    } else if (after == null) {
      receiptPageCursors..clear()..add(null);
    } else {
      receiptPageCursors.add(after);
    }
    receipts = items;
    receiptSearch.clear();
    receiptCursor = next;
  }

  Future<void> changeReceiptView(bool linked) async {
    if (linkedReceiptView == linked) return;
    linkedReceiptView = linked;
    receipts = null;
    receiptCursor = null;
    receiptPageCursors..clear()..add(null);
    receiptSearch.clear();
    await loadReceipts();
  }

  Future<void> loadReceiptPreference() async {
    final result = await widget.account.receiptPreference();
    if (mounted) receiptPreference = result;
  }

  Future<void> changeReceiptPreference(bool enabled) async {
    // Consent is explicit. Verification and delivery are never requested here.
    receiptPreference = null;
    final result = await widget.account.setReceiptPreference(enabled);
    if (!mounted) return;
    receiptPreference = result;
    if (result['enabled'] != enabled) {
      message = 'The requested preference was not confirmed. Refresh your account.';
      return;
    }
    message = enabled ? 'Automatic account receipts enabled.'
        : 'Automatic receipt linking disabled for future purchases.';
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

  bool matchesReceipt(Map<String, dynamic> receipt) {
    final query = receiptSearch.text.trim().toLowerCase();
    return query.isEmpty || (receipt['receiptNumber'] ?? '').toString().toLowerCase().contains(query);
  }

  String formatReceiptAmount(Object? amount) {
    if (amount is! int || amount < 0) return 'Amount unavailable';
    final digits = amount.toString();
    final formatted = digits.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ',');
    return 'UGX $formatted';
  }

  // Receipt copies are historical records; no live payment/settlement state is
  // inferred from statusAtCapture. Atlas remains the operational authority.
  String receiptCaptureLabel(Map<String, dynamic> receipt) {
    if (receipt['receiptStatus'] == 'VOIDED') return 'Voided receipt';
    if (receipt['receiptStatus'] == 'ISSUED') return 'Issued receipt';
    return receipt['statusAtCapture'] == 'COMPLETED'
        ? 'Completed when recorded' : 'Recorded status unavailable';
  }

  void openReceipt(Map<String, dynamic> receipt) {
    final reference = receipt['receiptNumber'];
    if (reference is! String || reference.isEmpty) return;
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (sheetContext) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(children: [
                Image.asset('assets/brand/otya-master-icon.png', width: 40, height: 40, semanticLabel: 'Otya logo'),
                const SizedBox(width: 12),
                const Expanded(child: Text('Otya Client', style: TextStyle(fontWeight: FontWeight.bold, fontSize: 18))),
              ]),
              const SizedBox(height: 24),
              const Text('Purchase receipt', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              const Text('Receipt reference'),
              SelectableText(reference, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 18)),
              const SizedBox(height: 20),
              const Text('Recorded total'),
              Text(formatReceiptAmount(receipt['totalAmount']), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 28, color: Color(0xff08265c))),
              const SizedBox(height: 12),
              Text(receiptCaptureLabel(receipt)),
              if (receipt['issuedAt'] is String) Text("Issued: ${receipt['issuedAt']}"),
              if (receipt['completedAt'] is String) Text("Recorded: ${receipt['completedAt']}"),
              const SizedBox(height: 20),
              const Text('Historical receipt only. Current payment, refund, settlement and pickup status must be confirmed by Otya.'),
              const SizedBox(height: 20),
              FilledButton(onPressed: () => Navigator.pop(sheetContext), child: const Text('Done')),
            ],
          ),
        ),
      ),
    );
  }

  Widget serviceTile(IconData icon, String title, String subtitle, VoidCallback action) => Card(
    margin: const EdgeInsets.only(bottom: 10),
    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
    child: ListTile(
      enabled: !busy,
      leading: CircleAvatar(backgroundColor: const Color(0xffe5efff), foregroundColor: const Color(0xff0758cf), child: Icon(icon)),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
      subtitle: Text(subtitle),
      trailing: const Icon(Icons.chevron_right),
      onTap: busy ? null : action,
    ),
  );

  void openSection(int value) {
    if (busy) return;
    setState(() { section = value; message = ''; });
    if (value == 1 && receipts == null) perform(() => loadReceipts());
    if (value == 2 && notices == null) perform(() => loadNotices());
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = widget.account.signedIn;
    return Scaffold(
      appBar: signedIn ? AppBar(title: const Text('Otya Client'), leading: Padding(padding: const EdgeInsets.all(10), child: Image.asset('assets/brand/otya-master-icon.png'))) : null,
      bottomNavigationBar: signedIn ? NavigationBar(
        selectedIndex: section,
        onDestinationSelected: openSection,
        destinations: const [
          NavigationDestination(icon: Icon(Icons.home_outlined), selectedIcon: Icon(Icons.home), label: 'Home'),
          NavigationDestination(icon: Icon(Icons.shopping_bag_outlined), selectedIcon: Icon(Icons.shopping_bag), label: 'Purchases'),
          NavigationDestination(icon: Icon(Icons.mail_outline), selectedIcon: Icon(Icons.mail), label: 'Messages'),
          NavigationDestination(icon: Icon(Icons.person_outline), selectedIcon: Icon(Icons.person), label: 'Account'),
        ],
      ) : null,
      body: SafeArea(child: Center(child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 520),
        child: ListView(key: ValueKey(signedIn ? 'section-$section' : 'sign-in'), padding: const EdgeInsets.all(24), children: [
          if (widget.testEnvironment) ...[
            const Text('Test environment', style: TextStyle(fontWeight: FontWeight.w600)),
            if (widget.localTest) const Text('This local-only build cannot sign in from a phone without the test server. Use the remote test build when available.'),
            const SizedBox(height: 12),
          ],
          if (!signedIn) ...[
            Align(alignment: Alignment.centerLeft, child: Image.asset('assets/brand/otya-master-icon.png', width: 68, height: 68, semanticLabel: 'Otya logo')),
            const SizedBox(height: 16),
          ],
          Text(signedIn ? const ['Your Otya', 'Purchase history', 'Messages', 'Your account'][section] : 'Welcome to Otya Client', style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.bold, color: const Color(0xff08265c))),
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
            if (section == 0) ...[
              Card(
                color: const Color(0xff102e60),
                margin: EdgeInsets.zero,
                child: Padding(padding: const EdgeInsets.all(22), child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(Icons.shopping_bag_outlined, color: Colors.white, size: 32),
                    const SizedBox(height: 14),
                    const Text('Welcome to Otya', style: TextStyle(color: Colors.white, fontSize: 23, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    if (profile != null) Text((profile!['email'] ?? '').toString(), style: const TextStyle(color: Colors.white)),
                    const SizedBox(height: 16),
                    const Text('Your shopping activity and updates from participating Otya businesses.', style: TextStyle(color: Colors.white)),
                  ],
                )),
              ),
              const SizedBox(height: 24),
              Text('Your activity', style: Theme.of(context).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700, color: const Color(0xff08265c))),
              const SizedBox(height: 10),
              serviceTile(Icons.shopping_bag_outlined, 'View purchase history', 'Review your recorded shopping activity', () => openSection(1)),
              const SizedBox(height: 16),
              Card(child: Padding(padding: const EdgeInsets.all(16), child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Shopping with Otya businesses', style: TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                  const SizedBox(height: 6),
                  const Text('Shop in person at participating businesses. Use Purchases for your recorded activity and Messages for updates from Otya.'),
                ],
              ))),
            ],
            if (section == 2) ...[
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
            ],
            if (section == 1) ...[
            const Text('Find your recorded shop purchases. Select a purchase for its details and receipt.'),
            const SizedBox(height: 12),
            Wrap(spacing: 8, children: [
              ChoiceChip(label: const Text('My purchases'), selected: linkedReceiptView,
                onSelected: busy ? null : (_) => perform(() => changeReceiptView(true))),
              ChoiceChip(label: const Text('Shared copies'), selected: !linkedReceiptView,
                onSelected: busy ? null : (_) => perform(() => changeReceiptView(false))),
            ]),
            OutlinedButton(onPressed: busy ? null : () => perform(() => loadReceipts()), child: const Text('Refresh purchases')),
            if (receipts != null) ...[
              if (receipts!.isEmpty) Text(linkedReceiptView ? 'No linked purchases yet. Purchases from participating shops appear here when account receipt linking is enabled.' : 'No shared receipt copies found.'),
              if (receipts!.isNotEmpty) ...[
                TextField(controller: receiptSearch, enabled: !busy,
                  onChanged: (_) => setState(() {}),
                  decoration: const InputDecoration(labelText: 'Search receipts on this page', prefixIcon: Icon(Icons.search))),
                const SizedBox(height: 12),
                if (!receipts!.any(matchesReceipt)) const Text('No matching receipt on this page.'),
              ],
              for (final receipt in receipts!.where(matchesReceipt)) Card(
                margin: const EdgeInsets.only(bottom: 10),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
                child: ListTile(
                  contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                  leading: const CircleAvatar(backgroundColor: Color(0xffe5efff), foregroundColor: Color(0xff0758cf), child: Icon(Icons.receipt_long_outlined)),
                  title: Text((receipt['receiptNumber'] ?? 'Receipt reference unavailable').toString(), style: const TextStyle(fontWeight: FontWeight.w600)),
                  subtitle: Text('${formatReceiptAmount(receipt['totalAmount'])}\n${receiptCaptureLabel(receipt)}'),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: receipt['receiptNumber'] is String ? () => openReceipt(receipt) : null,
                ),
              ),
              Wrap(spacing: 8, children: [
                if (receiptPageCursors.length > 1) TextButton(
                  onPressed: busy ? null : () => perform(() => loadReceipts(
                    after: receiptPageCursors[receiptPageCursors.length - 2], previous: true)),
                  child: const Text('Previous page')),
                if (receiptCursor != null) TextButton(
                  onPressed: busy ? null : () => perform(() => loadReceipts(after: receiptCursor)),
                  child: const Text('Next page')),
              ]),
              const Text('Receipt copies reflect the sale at capture, not current refund or settlement status.'),
            ],
            ],
            if (section == 3) ...[
            if (profile != null) Text((profile!['email'] ?? '').toString()),
            OutlinedButton(onPressed: busy ? null : () => perform(loadProfile), child: const Text('Refresh account')),
            const SizedBox(height: 20),
            ExpansionTile(
              key: const ValueKey('customer-phone'),
              title: const Text('Phone verification'),
              subtitle: Text(profile?['phone_verified'] == true ? 'Verified' : 'Optional account verification'),
              expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
              childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              children: [
            if (profile?['phone_verified'] == true)
              const Text('Your phone number is verified.')
            else if (profile?['phone_verification_available'] == true) ...[
              const Text('Verify ownership of your number. This does not change how you sign in.'),
              TextField(controller: phoneNumber, enabled: !busy, maxLength: 24,
                keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Ugandan mobile number')),
              OutlinedButton(onPressed: busy ? null : () => perform(() async {
                final result = await widget.account.requestPhoneVerification(phoneNumber.text);
                if (!mounted) return;
                if (result == 'already_verified') {
                  phoneNumber.clear(); phoneCode.clear(); phoneChallengePending = false;
                  profile = {...?profile, 'phone_verified': true};
                  await loadProfile();
                  message = 'Your phone number is already verified.';
                } else {
                  phoneChallengePending = true;
                  phoneCode.clear();
                  message = result == 'unknown'
                    ? 'Delivery could not be confirmed. Check your phone before requesting another code.'
                    : 'Verification message requested. Enter the code when it arrives.';
                }
              }), child: Text(phoneChallengePending ? 'Request another phone code' : 'Request phone code')),
              if (!phoneChallengePending)
                TextButton(onPressed: busy ? null : () => setState(() { phoneChallengePending = true; }), child: const Text('I already have a phone code')),
              if (phoneChallengePending) ...[
                TextField(controller: phoneCode, enabled: !busy, obscureText: true,
                  maxLength: 5, textCapitalization: TextCapitalization.characters,
                  decoration: const InputDecoration(labelText: 'Phone verification code')),
                FilledButton(onPressed: busy ? null : () => perform(() async {
                  await widget.account.verifyPhoneCode(phoneCode.text);
                  if (!mounted) return;
                  phoneNumber.clear(); phoneCode.clear(); phoneChallengePending = false;
                  profile = {...?profile, 'phone_verified': true};
                  await loadProfile();
                  message = 'Your phone number is verified.';
                }), child: const Text('Verify phone number')),
              ],
            ] else
              const Text('Phone verification is not available for this account at the moment.'),
              ],
            ),
            ExpansionTile(
              key: const ValueKey('customer-receipt-preference'),
              title: const Text('Purchase receipt preferences'),
              subtitle: Text(receiptPreference?['enabled'] == true ? 'Automatic linking enabled' : 'Manage delivery and consent'),
              expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
              childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              children: [
            const Text('With your permission, receipts from participating shops can appear in your account when you provide your verified phone number. You can withdraw permission at any time.'),
            OutlinedButton(onPressed: busy ? null : () => perform(loadReceiptPreference),
              child: const Text('Check receipt preference')),
            if (receiptPreference != null) ...[
              Text(receiptPreference!['enabled'] == true ? 'Automatic linking is on.' : 'Automatic linking is off.'),
              if (receiptPreference!['available'] != true)
                const Text('New automatic receipt linking is currently unavailable.'),
              if (receiptPreference!['eligible'] != true)
                const Text('Verify your account and phone ownership before enabling this option.'),
              if (receiptPreference!['enabled'] == true)
                OutlinedButton(onPressed: busy ? null : () => perform(() => changeReceiptPreference(false)),
                  child: const Text('Turn off automatic receipts'))
              else if (receiptPreference!['available'] == true && receiptPreference!['eligible'] == true)
                FilledButton(onPressed: busy ? null : () => perform(() => changeReceiptPreference(true)),
                  child: const Text('Enable automatic receipts')),
            ],
              ],
            ),
            ExpansionTile(
              key: const ValueKey('customer-storage'),
              title: const Text('Private storage'),
              subtitle: const Text('Manage your saved records'),
              expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
              childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              children: [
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
              ],
            ),
            const SizedBox(height: 20),
            FilledButton(onPressed: busy ? null : () => perform(() async {
              clearRecords();
              try { await widget.account.signOut(); }
              on CustomerFailure catch (error) { message = error.code == 'LOGOUT_NOT_CONFIRMED' || error.code == 'SECURE_STORAGE_UNAVAILABLE' ? 'Sign-out storage cleanup could not be confirmed. Contact support if the saved session returns.' : 'Signed out on this device. Server revocation could not be confirmed.'; }
            }), child: const Text('Sign out')),
            ],
          ],
        ]),
      ))),
    );
  }
}


