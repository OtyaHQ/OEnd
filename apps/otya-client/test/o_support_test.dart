import 'package:flutter_test/flutter_test.dart';
import 'package:otya_client/o_support.dart';
void main() {
  test('public support requires the approved guidance response', () {
    final data = {'schemaVersion': 1, 'mode': 'approved_guidance', 'topics': [
      {'title': 'Visit Otya', 'answer': 'No account required.'},
    ]};
    expect(parseSupportTopics(data).single.title, 'Visit Otya');
    expect(() => parseSupportTopics({...data,'mode':'owner_agent'}), throwsFormatException);
    expect(() => parseSupportTopics({...data,'topics': []}), throwsFormatException);
  });
}
