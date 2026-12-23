// Native document picker only. No file paths are transmitted to OEnd.
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'customer_api.dart';

const privateFileLimit = 16384;

Future<Uint8List> readBoundedFile(Stream<Uint8List> stream) async {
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
      final file = await FilePicker.pickFile();
      if (file == null) return null;
      if ((file.lengthSync() ?? 0) > privateFileLimit) {
        throw const CustomerFailure(400, 'FILE_TOO_LARGE');
      }
      return await readBoundedFile(file.readAsByteStream());
    } on CustomerFailure {
      rethrow;
    } catch (_) {
      throw const CustomerFailure(503, 'FILE_PICKER_UNAVAILABLE');
    }
  }

  Future<bool> export(String id, Uint8List bytes) async {
    if (!RegExp(r'^[A-Za-z0-9_-]{1,96}$').hasMatch(id) ||
        bytes.length > privateFileLimit) throw const CustomerFailure(400);
    try {
      return await FilePicker.saveFile(fileName: '$id.bin', bytes: bytes,
          mimeType: 'application/octet-stream') != null;
    } catch (_) {
      throw const CustomerFailure(503, 'FILE_EXPORT_UNAVAILABLE');
    }
  }
}
