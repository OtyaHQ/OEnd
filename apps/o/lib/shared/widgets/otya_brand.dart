import 'package:flutter/material.dart';

/// Bundled approved Otya master icon; no remote artwork request.
class OtyaBrandLogo extends StatelessWidget {
  const OtyaBrandLogo({super.key, this.width = 320});

  final double width;

  @override
  Widget build(BuildContext context) {
    final height = width * (208 / 560);
    return SizedBox(
      width: width,
      height: height,
      child: Center(child: OtyaBrandMark(size: height)),
    );
  }
}

class OtyaBrandMark extends StatelessWidget {
  const OtyaBrandMark({super.key, this.size = 36});

  final double size;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(size * .18),
      child: Image.asset(
        'assets/brand/otya-app-icon.webp',
        width: size,
        height: size,
        fit: BoxFit.contain,
        filterQuality: FilterQuality.high,
        semanticLabel: 'Otya',
      ),
    );
  }
}
