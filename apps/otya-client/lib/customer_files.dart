// Native document picker only. No file paths are transmitted to OEnd.
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'customer_api.dart';

const privateFileLimit = 16384;

Future<Uint8List> readBoundedFile(Stream<List<int>> stream) async {
  final result = BytesBuilder(copy: true);
  await for (final chunk in stream) {
    if (result.length + chunk.length > privateFileLimit) {
      throw const CustomerFailure(400, 'FILE_TOO_LARGE');
    }
    result.add(chunk);
  }
  if (result.length == 0) throw const CustomerFailure(400, 'EMPTY_FILE');
  return result.takeBytes();
}

class CustomerFiles {
  const CustomerFiles();
  Future<Uint8List?> pick() async {
    try {
      final picked = await FilePicker.platform.pickFiles(allowMultiple: false, withData: false, withReadStream: true);
      if (picked == null) return null;
      final file = picked.files.single;
      if (file.size > privateFileLimit) {
        throw const CustomerFailure(400, 'FILE_TOO_LARGE');
      }
      final stream = file.readStream;
      if (stream == null) throw const CustomerFailure(503, "FILE_STREAM_UNAVAILABLE");
      return await readBoundedFile(stream);
    } on CustomerFailure {
      rethrow;
    } catch (_) {
      throw const CustomerFailure(503, 'FILE_PICKER_UNAVAILABLE');
    } finally {
      // Android may cache the selected document; remove picker-owned scratch.
      try { await FilePicker.platform.clearTemporaryFiles(); } catch (_) {}
    }
  }

  Future<bool> export(String id, Uint8List bytes) async {
    if (!RegExp(r'^[A-Za-z0-9_-]{1,96}$').hasMatch(id) ||
        bytes.length > privateFileLimit) throw const CustomerFailure(400);
    try {
      return await FilePicker.platform.saveFile(fileName: '$id.bin', bytes: bytes) != null;
    } catch (_) {
      throw const CustomerFailure(503, 'FILE_EXPORT_UNAVAILABLE');
    }
  }
}
