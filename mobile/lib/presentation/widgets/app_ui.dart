import 'dart:io';

import 'package:flutter/material.dart';

import '../../core/constants/api_constants.dart';
import '../../core/l10n/l10n_ext.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/responsive.dart';

class ScreenHeader extends StatelessWidget {
  const ScreenHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.actionIcon,
    this.actionTooltip,
    this.onAction,
    this.onBack,
  });

  final String title;
  final String? actionLabel;
  final IconData? actionIcon;
  final String? actionTooltip;
  final VoidCallback? onAction;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    return Container(
      constraints: const BoxConstraints(minHeight: 64),
      decoration: const BoxDecoration(
        color: AppTheme.surface,
        border: Border(bottom: BorderSide(color: AppTheme.border)),
      ),
      child: Row(
        children: [
          SizedBox(
            width: 64,
            child: onBack == null
                ? null
                : IconButton(
                    onPressed: onBack,
                    icon: const Icon(Icons.arrow_back, color: AppTheme.ink),
                    tooltip: context.l10n.commonBack,
                  ),
          ),
          Expanded(
            child: Text(
              title,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: AppTheme.pageTitle,
            ),
          ),
          SizedBox(
            width: 64,
            child: actionIcon != null
                ? IconButton(
                    onPressed: onAction,
                    icon: Icon(actionIcon, color: AppTheme.inkMuted),
                    tooltip: actionTooltip ?? actionLabel,
                  )
                : actionLabel == null
                ? null
                : TextButton(
                    onPressed: onAction,
                    child: Text(
                      actionLabel!,
                      style: AppTheme.label.copyWith(color: AppTheme.inkMuted),
                    ),
                  ),
          ),
        ],
      ),
    );
  }
}

class DarkHeader extends StatelessWidget {
  const DarkHeader({
    super.key,
    this.eyebrow,
    required this.title,
    this.trailing,
    this.stats = const [],
    this.leading,
    this.padding = const EdgeInsets.fromLTRB(16, 12, 16, 16),
  });

  final String? eyebrow;
  final String title;
  final Widget? trailing;
  final List<Widget> stats;
  final Widget? leading;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: padding,
      decoration: const BoxDecoration(
        color: AppTheme.ink,
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(28)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              ?leading,
              if (leading != null) const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (eyebrow != null)
                      Text(
                        eyebrow!,
                        style: AppTheme.label.copyWith(
                          color: AppTheme.inkSubtle,
                        ),
                      ),
                    Text(
                      title,
                      style: AppTheme.pageTitle.copyWith(color: Colors.white),
                    ),
                  ],
                ),
              ),
              ?trailing,
            ],
          ),
          if (stats.isNotEmpty) ...[
            const SizedBox(height: 14),
            Row(
              children: [
                for (var i = 0; i < stats.length; i++) ...[
                  if (i > 0) const SizedBox(width: 10),
                  Expanded(child: stats[i]),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class DarkStat extends StatelessWidget {
  const DarkStat({
    super.key,
    required this.label,
    required this.value,
    this.valueColor,
  });

  final String label;
  final String value;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: AppTheme.inkBorder,
        borderRadius: BorderRadius.circular(AppTheme.radiusMd),
        border: Border.all(color: AppTheme.inkBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: AppTheme.label.copyWith(color: AppTheme.inkSubtle),
          ),
          const SizedBox(height: 2),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: AppTheme.stat.copyWith(color: valueColor ?? Colors.white),
          ),
        ],
      ),
    );
  }
}

class PillTabs extends StatelessWidget {
  const PillTabs({
    super.key,
    required this.labels,
    required this.selectedIndex,
    required this.onSelected,
    this.padding = const EdgeInsets.symmetric(horizontal: 16),
  });

  final List<String> labels;
  final int selectedIndex;
  final ValueChanged<int> onSelected;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 36,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: padding,
        itemCount: labels.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, index) {
          final selected = index == selectedIndex;
          return Center(
            child: GestureDetector(
              onTap: () => onSelected(index),
              child: Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 7,
                ),
                decoration: BoxDecoration(
                  color: selected ? AppTheme.ink : AppTheme.surface,
                  borderRadius: BorderRadius.circular(AppTheme.radiusSm),
                  border: Border.all(
                    color: selected ? AppTheme.ink : AppTheme.border,
                  ),
                ),
                child: Text(
                  labels[index],
                  style: AppTheme.label.copyWith(
                    color: selected ? Colors.white : AppTheme.inkMuted,
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

enum PillTone { success, warn, danger, neutral }

class StatusPill extends StatelessWidget {
  const StatusPill({
    super.key,
    required this.label,
    this.tone = PillTone.neutral,
  });

  final String label;
  final PillTone tone;

  @override
  Widget build(BuildContext context) {
    final (fg, bg) = switch (tone) {
      PillTone.success => (AppTheme.success, AppTheme.successSoft),
      PillTone.warn => (AppTheme.warn, AppTheme.warnSoft),
      PillTone.danger => (AppTheme.danger, AppTheme.dangerSoft),
      PillTone.neutral => (AppTheme.inkMuted, AppTheme.fill),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: fg.withValues(alpha: 0.45)),
      ),
      child: Text(label, style: AppTheme.label.copyWith(color: fg)),
    );
  }
}

class SectionTitleRow extends StatelessWidget {
  const SectionTitleRow({
    super.key,
    required this.title,
    this.actionLabel,
    this.onAction,
  });

  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(child: Text(title, style: AppTheme.sectionTitle)),
        if (actionLabel != null)
          GestureDetector(
            onTap: onAction,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Text(
                actionLabel!,
                style: AppTheme.row.copyWith(color: AppTheme.inkMuted),
              ),
            ),
          ),
      ],
    );
  }
}

class ProductThumb extends StatelessWidget {
  const ProductThumb({
    super.key,
    this.size = 64,
    this.lowStock = false,
    this.imageUrl,
    this.name = '',
  });

  final double size;
  final bool lowStock;
  final String? imageUrl;
  final String name;

  @override
  Widget build(BuildContext context) {
    final trimmed = (imageUrl ?? '').trim();
    final tint = _skuTint(name);
    final iconSize = size.isFinite ? size * 0.32 : 28.0;
    final imgWidth = size.isFinite ? size : double.infinity;
    final imgHeight = size.isFinite ? size : double.infinity;
    Widget child = Icon(
      Icons.local_cafe_outlined,
      size: iconSize,
      color: tint.$2.withValues(alpha: 0.75),
    );

    if (trimmed.isNotEmpty) {
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        child = Image.network(
          trimmed,
          width: imgWidth,
          height: imgHeight,
          fit: BoxFit.cover,
          errorBuilder: (_, _, _) => Icon(
            Icons.local_cafe_outlined,
            size: iconSize,
            color: tint.$2.withValues(alpha: 0.75),
          ),
        );
      } else {
        final file = File(trimmed);
        if (file.existsSync()) {
          child = Image.file(
            file,
            width: imgWidth,
            height: imgHeight,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => Icon(
              Icons.local_cafe_outlined,
              size: iconSize,
              color: tint.$2.withValues(alpha: 0.75),
            ),
          );
        }
      }
    }

    return Container(
      width: size.isFinite ? size : null,
      height: size.isFinite ? size : null,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: tint.$1,
        borderRadius: BorderRadius.circular(AppTheme.radiusSm),
      ),
      foregroundDecoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppTheme.radiusSm),
        border: Border.all(
          color: lowStock
              ? AppTheme.warn.withValues(alpha: 0.35)
              : AppTheme.border,
        ),
      ),
      child: child,
    );
  }
}

(Color, Color) _skuTint(String name) {
  if (name.trim().isEmpty) return (AppTheme.fill, AppTheme.inkSubtle);
  const palette = [
    (Color(0xFFDCFCE7), AppTheme.success),
    (Color(0xFFFEF3C7), AppTheme.warn),
    (Color(0xFFE0F2FE), Color(0xFF0369A1)),
    (Color(0xFFFFE4E6), Color(0xFF9F1239)),
    (Color(0xFFEDE9FE), Color(0xFF5B21B6)),
    (Color(0xFFCCFBF1), Color(0xFF115E59)),
  ];
  var hash = 0;
  for (final unit in name.codeUnits) {
    hash = (hash * 31 + unit) & 0x7FFFFFFF;
  }
  return palette[hash % palette.length];
}

String _productInitials(String name) {
  final parts = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((e) => e.isNotEmpty)
      .toList();
  if (parts.isEmpty) return '?';
  if (parts.length == 1) {
    return parts[0].substring(0, parts[0].length >= 2 ? 2 : 1).toUpperCase();
  }
  return '${parts[0][0]}${parts[1][0]}'.toUpperCase();
}

class ProductVisual extends StatelessWidget {
  const ProductVisual({
    super.key,
    required this.name,
    this.imageUrl,
    this.lowStock = false,
    this.size = double.infinity,
  });

  final String name;
  final String? imageUrl;
  final bool lowStock;
  final double size;

  @override
  Widget build(BuildContext context) {
    final trimmed = (imageUrl ?? '').trim();
    final tint = _skuTint(name);
    if (trimmed.isNotEmpty) {
      return ProductThumb(
        size: size,
        lowStock: lowStock,
        imageUrl: trimmed,
        name: name,
      );
    }
    return Container(
      width: size.isFinite ? size : null,
      height: size.isFinite ? size : null,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: tint.$1,
        borderRadius: BorderRadius.circular(AppTheme.radiusSm),
      ),
      foregroundDecoration: BoxDecoration(
        borderRadius: BorderRadius.circular(AppTheme.radiusSm),
        border: Border.all(
          color: lowStock
              ? AppTheme.warn.withValues(alpha: 0.35)
              : AppTheme.border,
        ),
      ),
      alignment: Alignment.center,
      child: Text(
        _productInitials(name),
        style: AppTheme.pageTitle.copyWith(
          color: tint.$2,
          fontSize: 22,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class StockPillBadge extends StatelessWidget {
  const StockPillBadge({
    super.key,
    required this.stock,
    required this.lowStock,
  });

  final int stock;
  final bool lowStock;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: lowStock ? AppTheme.ink : AppTheme.surface,
        borderRadius: BorderRadius.circular(999),
        border: lowStock ? null : Border.all(color: AppTheme.border),
      ),
      child: Text(
        '$stock Unit',
        style: AppTheme.label.copyWith(
          fontSize: 10,
          color: lowStock ? Colors.white : AppTheme.ink,
        ),
      ),
    );
  }
}

class QtyStepperControl extends StatelessWidget {
  const QtyStepperControl({
    super.key,
    required this.qty,
    required this.onAdd,
    required this.onDecrement,
    required this.onIncrement,
  });

  final int qty;
  final VoidCallback onAdd;
  final VoidCallback onDecrement;
  final VoidCallback onIncrement;

  @override
  Widget build(BuildContext context) {
    if (qty <= 0) {
      return PressableScale(
        pressedScale: 0.90,
        child: GestureDetector(
          onTap: onAdd,
          child: Container(
            width: 40,
            height: 40,
            decoration: const BoxDecoration(
              color: AppTheme.ink,
              shape: BoxShape.circle,
            ),
            child: const Icon(Icons.add, color: Colors.white, size: 20),
          ),
        ),
      );
    }
    return Container(
      height: 40,
      padding: const EdgeInsets.symmetric(horizontal: 2),
      decoration: BoxDecoration(
        color: AppTheme.fill,
        borderRadius: BorderRadius.circular(999),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          PressableScale(
            pressedScale: 0.88,
            child: GestureDetector(
              onTap: onDecrement,
              child: const SizedBox(
                width: 40,
                height: 40,
                child: Center(child: Icon(Icons.remove, size: 17, color: AppTheme.ink)),
              ),
            ),
          ),
          SizedBox(
            width: 24,
            child: Text(
              '$qty',
              textAlign: TextAlign.center,
              style: AppTheme.label.copyWith(color: AppTheme.ink, fontSize: 12),
            ),
          ),
          PressableScale(
            pressedScale: 0.88,
            child: GestureDetector(
              onTap: onIncrement,
              child: const SizedBox(
                width: 40,
                height: 40,
                child: Center(child: Icon(Icons.add, size: 17, color: AppTheme.ink)),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class ListCard extends StatelessWidget {
  const ListCard({
    super.key,
    required this.children,
    this.padding = EdgeInsets.zero,
  });

  final List<Widget> children;
  final EdgeInsets padding;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: padding,
      decoration: AppTheme.card(),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (var i = 0; i < children.length; i++) ...[
            if (i > 0) const Divider(height: 1),
            children[i],
          ],
        ],
      ),
    );
  }
}

class SkeletonBox extends StatefulWidget {
  const SkeletonBox({
    super.key,
    this.width,
    this.height,
    this.radius = AppTheme.radiusSm,
  });

  final double? width;
  final double? height;
  final double radius;

  @override
  State<SkeletonBox> createState() => _SkeletonBoxState();
}

class _SkeletonBoxState extends State<SkeletonBox>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1500),
  );
  bool _reduceMotion = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    if (reduceMotion != _reduceMotion) {
      _reduceMotion = reduceMotion;
      if (_reduceMotion) {
        _controller.stop();
        _controller.value = 0.5;
      } else {
        _controller.repeat();
      }
    } else if (!_reduceMotion && !_controller.isAnimating) {
      _controller.repeat();
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ExcludeSemantics(
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, _) {
          final t = Curves.easeInOut.transform(_controller.value);
          final beginX = -2 + 4 * t;
          return Container(
            width: widget.width,
            height: widget.height,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(widget.radius),
              gradient: LinearGradient(
                begin: Alignment(beginX, 0),
                end: Alignment(beginX + 2, 0),
                colors: const [
                  Color(0xFFE8E8EC),
                  Color(0xFFF7F7F8),
                  Color(0xFFE8E8EC),
                ],
                stops: const [0, 0.5, 1],
              ),
            ),
          );
        },
      ),
    );
  }
}

class FadeIn extends StatefulWidget {
  const FadeIn({super.key, required this.child, this.index = 0});

  final Widget child;
  final int index;

  @override
  State<FadeIn> createState() => _FadeInState();
}

class _FadeInState extends State<FadeIn> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: Duration(milliseconds: 380 + widget.index.clamp(0, 8) * 45),
  );
  bool _reduceMotion = false;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    if (reduceMotion != _reduceMotion) {
      _reduceMotion = reduceMotion;
      if (_reduceMotion) {
        _controller.value = 1;
      } else if (_controller.status == AnimationStatus.completed) {
        _controller.value = 0;
        _controller.forward();
      }
    }
  }

  @override
  void initState() {
    super.initState();
    _controller.forward();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AnimatedBuilder(
      animation: _controller,
      builder: (context, child) {
        final totalMs = 380 + widget.index.clamp(0, 8) * 45;
        final begin = (totalMs - 380) / totalMs;
        final t = Interval(
          begin,
          1,
          curve: Curves.easeOutCubic,
        ).transform(_controller.value);
        return Opacity(
          opacity: t,
          child: Transform.translate(
            offset: Offset(0, 6 * (1 - t)),
            child: child,
          ),
        );
      },
      child: widget.child,
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.message,
    this.icon = Icons.inbox_outlined,
  });

  final String message;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 44, color: AppTheme.inkSubtle),
          const SizedBox(height: 10),
          Text(message, textAlign: TextAlign.center, style: AppTheme.meta),
        ],
      ),
    );
  }
}

Future<void> showLanguagePickerDialog(
  BuildContext context, {
  required String currentCode,
  required Future<void> Function(String code) onSelected,
}) async {
  final l10n = context.l10n;
  final chosen = await showDialog<String>(
    context: context,
    builder: (dialogCtx) => AlertDialog(
      title: Text(l10n.languageSelectTitle),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ListTile(
            title: Text(l10n.languageIndonesian),
            trailing: currentCode == 'id'
                ? const Icon(Icons.check, color: AppTheme.success)
                : null,
            onTap: () => Navigator.of(dialogCtx).pop('id'),
          ),
          ListTile(
            title: Text(l10n.languageEnglish),
            trailing: currentCode == 'en'
                ? const Icon(Icons.check, color: AppTheme.success)
                : null,
            onTap: () => Navigator.of(dialogCtx).pop('en'),
          ),
        ],
      ),
    ),
  );
  if (chosen != null) {
    await onSelected(chosen);
  }
}

class AdaptiveSheetHeader extends StatelessWidget {
  const AdaptiveSheetHeader({
    super.key,
    required this.icon,
    required this.title,
    this.iconColor = AppTheme.warn,
    this.iconBgColor = AppTheme.warnSoft,
    this.onClose,
  });

  final IconData icon;
  final String title;
  final Color iconColor;
  final Color iconBgColor;
  final VoidCallback? onClose;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: iconBgColor,
            borderRadius: BorderRadius.circular(AppTheme.radiusSm),
          ),
          child: Icon(icon, size: 20, color: iconColor),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: Text(
            title,
            style: AppTheme.pageTitle,
            overflow: TextOverflow.ellipsis,
          ),
        ),
        IconButton(
          icon: const Icon(Icons.close, size: 22, color: AppTheme.ink),
          tooltip: context.l10n.commonClose,
          onPressed: onClose ?? () => Navigator.of(context).pop(),
        ),
      ],
    );
  }
}

void showAppSnackBar(BuildContext context, String message, {Color? backgroundColor}) {
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: _SwipeToDismissToast(message: message),
      backgroundColor: backgroundColor,
      duration: const Duration(seconds: 2),
    ),
  );
}

class _SwipeToDismissToast extends StatefulWidget {
  const _SwipeToDismissToast({required this.message});

  final String message;

  @override
  State<_SwipeToDismissToast> createState() => _SwipeToDismissToastState();
}

class _SwipeToDismissToastState extends State<_SwipeToDismissToast> {
  double _dragDx = 0;

  void _dismiss() {
    ScaffoldMessenger.of(context).hideCurrentSnackBar(
      reason: SnackBarClosedReason.dismiss,
    );
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onHorizontalDragUpdate: (details) {
        setState(() => _dragDx += details.delta.dx);
      },
      onHorizontalDragEnd: (details) {
        final velocity = details.primaryVelocity ?? 0;
        if (_dragDx.abs() > 48 || velocity.abs() > 300) {
          _dismiss();
        } else {
          setState(() => _dragDx = 0);
        }
      },
      onHorizontalDragCancel: () => setState(() => _dragDx = 0),
      child: Transform.translate(
        offset: Offset(_dragDx.clamp(-48.0, 48.0), 0),
        child: Text(widget.message),
      ),
    );
  }
}

Future<T?> showAdaptiveSheet<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  double tabletWidth = 440,
}) {
  if (Responsive.isTablet(context)) {
    return showGeneralDialog<T>(
      context: context,
      barrierDismissible: true,
      barrierLabel: MaterialLocalizations.of(context).modalBarrierDismissLabel,
      barrierColor: AppTheme.modalBackdrop,
      transitionDuration: const Duration(milliseconds: 240),
      pageBuilder: (_, _, _) => Align(
        alignment: Alignment.centerRight,
        child: Material(
          color: AppTheme.surface,
          shape: const Border(left: BorderSide(color: AppTheme.border)),
          clipBehavior: Clip.antiAlias,
          child: SizedBox(
            width: tabletWidth,
            height: double.infinity,
            child: SafeArea(left: false, child: Builder(builder: builder)),
          ),
        ),
      ),
      transitionBuilder: (_, animation, _, child) {
        final offset =
            Tween<Offset>(begin: const Offset(1, 0), end: Offset.zero).animate(
              CurvedAnimation(parent: animation, curve: Curves.easeOutCubic),
            );
        return SlideTransition(position: offset, child: child);
      },
    );
  }

  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    backgroundColor: AppTheme.surface,
    barrierColor: AppTheme.modalBackdrop,
    shape: const RoundedRectangleBorder(
      borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
      side: BorderSide(color: AppTheme.border),
    ),
    builder: (_) => SafeArea(
      top: false,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const SizedBox(height: 12),
          Container(
            width: 40,
            height: 4,
            decoration: BoxDecoration(
              color: AppTheme.border,
              borderRadius: BorderRadius.circular(9999),
            ),
          ),
          Flexible(child: Builder(builder: builder)),
        ],
      ),
    ),
  );
}

class ProfileAvatarImage extends StatelessWidget {
  const ProfileAvatarImage({
    super.key,
    required this.avatarUrl,
    this.serverUrlFuture,
    this.size = 160,
    this.iconSize = 48,
  });

  final String? avatarUrl;
  final Future<String?>? serverUrlFuture;
  final double size;
  final double iconSize;

  @override
  Widget build(BuildContext context) {
    final trimmed = (avatarUrl ?? '').trim();
    final fallback = Icon(
      Icons.person_outline,
      size: iconSize,
      color: AppTheme.inkSubtle,
    );
    if (trimmed.isEmpty) return fallback;

    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      return Image.network(
        trimmed,
        width: size,
        height: size,
        fit: BoxFit.cover,
        errorBuilder: (_, _, _) => fallback,
      );
    }

    if (trimmed.startsWith('/uploads/')) {
      return FutureBuilder<String?>(
        future: serverUrlFuture,
        builder: (context, snap) {
          final rawBase = (snap.data ?? '').trim();
          final base = rawBase.isNotEmpty
              ? rawBase
              : ApiConstants.defaultBaseUrl;
          final cleanBase = base.endsWith('/')
              ? base.substring(0, base.length - 1)
              : base;
          return Image.network(
            '$cleanBase$trimmed',
            width: size,
            height: size,
            fit: BoxFit.cover,
            errorBuilder: (_, _, _) => fallback,
          );
        },
      );
    }

    final file = File(trimmed);
    if (!file.existsSync()) return fallback;
    return Image.file(
      file,
      width: size,
      height: size,
      fit: BoxFit.cover,
      errorBuilder: (_, _, _) => fallback,
    );
  }
}

class SyncStatusDot extends StatelessWidget {
  const SyncStatusDot({
    super.key,
    required this.isSynced,
    this.tooltip,
    this.size = 24,
  });

  final bool isSynced;
  final String? tooltip;
  final double size;

  @override
  Widget build(BuildContext context) {
    final color = isSynced ? AppTheme.success : AppTheme.warn;
    final icon = isSynced ? Icons.done_all : Icons.priority_high;
    final dot = Semantics(
      label: tooltip ?? (isSynced ? 'Synced' : 'Queued'),
      child: Container(
        width: size,
        height: size,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: color, shape: BoxShape.circle),
        child: Icon(icon, size: size * 0.6, color: Colors.white),
      ),
    );
    if (tooltip == null || tooltip!.isEmpty) return dot;
    return Tooltip(message: tooltip!, child: dot);
  }
}

Future<bool> showUnsyncedSyncDialog(
  BuildContext context,
  int pendingCount,
) async {
  final choice = await showDialog<String>(
    context: context,
    builder: (dialogContext) => AlertDialog(
      title: const Text('Data Belum Tersinkronisasi'),
      content: Text(
        'Masih ada $pendingCount data transaksi/shift yang belum tersinkronisasi ke server.',
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(dialogContext).pop('cancel'),
          child: const Text('Batal'),
        ),
        FilledButton(
          onPressed: () => Navigator.of(dialogContext).pop('sync'),
          child: const Text('Sync & Keluar'),
        ),
      ],
    ),
  );
  return choice == 'sync';
}

class PressableScale extends StatefulWidget {
  const PressableScale({
    super.key,
    required this.child,
    this.pressedScale = 0.96,
    this.duration = const Duration(milliseconds: 110),
    this.enabled = true,
  });

  final Widget child;
  final double pressedScale;
  final Duration duration;
  final bool enabled;

  @override
  State<PressableScale> createState() => _PressableScaleState();
}

class _PressableScaleState extends State<PressableScale> {
  bool _pressed = false;

  void _setPressed(bool value) {
    if (!widget.enabled && value) return;
    if (_pressed == value) return;
    setState(() => _pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    return Listener(
      behavior: HitTestBehavior.translucent,
      onPointerDown: (_) => _setPressed(true),
      onPointerUp: (_) => _setPressed(false),
      onPointerCancel: (_) => _setPressed(false),
      child: AnimatedScale(
        scale: widget.enabled && _pressed ? widget.pressedScale : 1.0,
        duration: widget.duration,
        curve: Curves.easeOutCubic,
        child: widget.child,
      ),
    );
  }
}

class PressableCard extends StatelessWidget {
  const PressableCard({
    super.key,
    required this.child,
    this.onTap,
    this.padding,
    this.decoration,
    this.borderRadius,
    this.pressedScale = 0.96,
  });

  final Widget child;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry? padding;
  final BoxDecoration? decoration;
  final BorderRadius? borderRadius;
  final double pressedScale;

  @override
  Widget build(BuildContext context) {
    final radius = borderRadius ?? BorderRadius.circular(AppTheme.radiusLg);
    final box = Container(
      padding: padding,
      decoration: decoration ?? AppTheme.card(),
      child: child,
    );
    if (onTap == null) {
      return box;
    }
    return PressableScale(
      pressedScale: pressedScale,
      child: Material(
        color: Colors.transparent,
        borderRadius: radius,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          borderRadius: radius,
          splashFactory: NoSplash.splashFactory,
          highlightColor: Colors.transparent,
          child: box,
        ),
      ),
    );
  }
}

class PullSpaceRefreshIndicator extends StatefulWidget {
  const PullSpaceRefreshIndicator({
    super.key,
    required this.onRefresh,
    required this.child,
    this.backgroundColor = AppTheme.canvas,
    this.indicatorColor = AppTheme.ink,
  });

  final Future<void> Function() onRefresh;
  final Widget child;
  final Color backgroundColor;
  final Color indicatorColor;

  @override
  State<PullSpaceRefreshIndicator> createState() =>
      _PullSpaceRefreshIndicatorState();
}

class _PullSpaceRefreshIndicatorState extends State<PullSpaceRefreshIndicator> {
  static const double _triggerExtent = 64;
  static const double _maxExtent = 96;

  double _pullExtent = 0;
  bool _refreshing = false;
  bool _dragging = false;

  Future<void> _triggerRefresh() async {
    setState(() {
      _refreshing = true;
      _dragging = false;
      _pullExtent = _triggerExtent;
    });
    try {
      await widget.onRefresh();
    } finally {
      if (mounted) {
        setState(() {
          _refreshing = false;
          _pullExtent = 0;
        });
      }
    }
  }

  bool _handleScrollNotification(ScrollNotification notification) {
    if (notification.metrics.axis != Axis.vertical || _refreshing) {
      return false;
    }

    if (notification is OverscrollNotification &&
        notification.overscroll < 0 &&
        notification.dragDetails != null) {
      final next = (_pullExtent + (-notification.overscroll * 0.55))
          .clamp(0.0, _maxExtent);
      if (next != _pullExtent || !_dragging) {
        setState(() {
          _dragging = true;
          _pullExtent = next;
        });
      }
      return false;
    }

    if (notification is ScrollUpdateNotification &&
        _pullExtent > 0 &&
        (notification.scrollDelta ?? 0) > 0) {
      final next = (_pullExtent - (notification.scrollDelta ?? 0))
          .clamp(0.0, _maxExtent);
      setState(() {
        _dragging = notification.dragDetails != null;
        _pullExtent = next;
      });
      return false;
    }

    if (notification is ScrollEndNotification && _pullExtent > 0) {
      if (_pullExtent >= _triggerExtent) {
        _triggerRefresh();
      } else {
        setState(() {
          _dragging = false;
          _pullExtent = 0;
        });
      }
    }

    return false;
  }

  @override
  Widget build(BuildContext context) {
    final progress = (_pullExtent / _triggerExtent).clamp(0.0, 1.0);
    final extent = _pullExtent.roundToDouble();
    return ColoredBox(
      color: widget.backgroundColor,
      child: Column(
        children: [
          AnimatedContainer(
            duration: _dragging
                ? Duration.zero
                : const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            height: extent,
            width: double.infinity,
            color: widget.backgroundColor,
            alignment: Alignment.center,
            child: extent > 12
                ? Opacity(
                    opacity: progress,
                    child: SizedBox(
                      width: 22,
                      height: 22,
                      child: _refreshing
                          ? CircularProgressIndicator(
                              strokeWidth: 2.2,
                              color: widget.indicatorColor,
                            )
                          : CircularProgressIndicator(
                              value: progress * 0.85,
                              strokeWidth: 2.2,
                              color: widget.indicatorColor,
                            ),
                    ),
                  )
                : null,
          ),
          Expanded(
            child: ColoredBox(
              color: AppTheme.canvas,
              child: NotificationListener<ScrollNotification>(
                onNotification: _handleScrollNotification,
                child: ScrollConfiguration(
                  behavior: ScrollConfiguration.of(context).copyWith(
                    overscroll: false,
                  ),
                  child: widget.child,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
