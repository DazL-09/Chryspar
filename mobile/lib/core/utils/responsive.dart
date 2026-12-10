import 'package:flutter/material.dart';

class Responsive {
  static const double tabletBreakpoint = 600;
  static const double wideTabletBreakpoint = 720;

  static bool isTablet(BuildContext context) =>
      MediaQuery.sizeOf(context).width >= tabletBreakpoint;

  static bool isWideTablet(BuildContext context) =>
      MediaQuery.sizeOf(context).width >= wideTabletBreakpoint;

  static int gridColumns(
    double width, {
    int minColumnWidth = 170,
    int minCols = 2,
    int maxCols = 4,
  }) {
    if (width <= 0) return minCols;
    return (width / minColumnWidth).floor().clamp(minCols, maxCols);
  }
}

class ResponsiveCenter extends StatelessWidget {
  const ResponsiveCenter({
    super.key,
    required this.child,
    this.maxWidth = 540,
  });

  final Widget child;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    return LayoutBuilder(
      builder: (context, constraints) {
        if (constraints.maxWidth <= maxWidth) return child;
        return Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: maxWidth),
            child: child,
          ),
        );
      },
    );
  }
}
