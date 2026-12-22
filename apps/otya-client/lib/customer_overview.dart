import 'dart:convert';
import 'dart:io';

class CustomerService {
  const CustomerService(this.title, this.description, this.detail);
  final String title;
  final String description;
  final String detail;
}

class CustomerOverview {
  const CustomerOverview(this.location, this.services);
  final String location;
  final List<CustomerService> services;

  factory CustomerOverview.fromJson(Object? value) {
    if (value is! Map<String, dynamic> ||
        value['schemaVersion'] != 1 ||
        value['onlineTransactions'] != false) {
      throw const FormatException('Unsupported customer overview');
    }
    final shop = value['shop'];
    final services = value['services'];
    if (shop is! Map<String, dynamic> ||
        shop['mode'] != 'in_person' ||
        shop['location'] is! String ||
        services is! List ||
        services.isEmpty ||
        services.length > 20) {
      throw const FormatException('Invalid customer overview');
    }
    String field(Object? item) {
      if (item is! String || item.trim().isEmpty || item.length > 600) {
        throw const FormatException('Invalid customer information');
      }
      return item;
    }

    return CustomerOverview(
      field(shop['location']),
      List<CustomerService>.unmodifiable(
        services.map((item) {
          if (item is! Map<String, dynamic>) {
            throw const FormatException('Invalid service');
          }
          return CustomerService(
            field(item['title']),
            field(item['description']),
            field(item['detail']),
          );
        }),
      ),
    );
  }
}

Future<CustomerOverview> fetchCustomerOverview() async {
  final client = HttpClient()..connectionTimeout = const Duration(seconds: 10);
  Future<CustomerOverview> requestOverview() async {
    final request = await client.getUrl(
      Uri.parse('https://api.otya.site/v1/client/overview'),
    );
    request.followRedirects = false;
    request.headers.set(HttpHeaders.acceptHeader, 'application/json');
    final response = await request.close();
    if (response.statusCode != 200 ||
        response.headers.contentType?.mimeType != 'application/json') {
      throw const FormatException('Customer information unavailable');
    }
    final bytes = <int>[];
    await for (final chunk in response) {
      if (bytes.length + chunk.length > 65536) {
        throw const FormatException('Customer information too large');
      }
      bytes.addAll(chunk);
    }
    return CustomerOverview.fromJson(jsonDecode(utf8.decode(bytes)));
  }

  try {
    return await requestOverview().timeout(const Duration(seconds: 15));
  } finally {
    client.close(force: true);
  }
}
