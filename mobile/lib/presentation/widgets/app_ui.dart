import 'package:flutter/material.dart';
import '../../core/theme/app_theme.dart';

/// Small shared pieces of the Figma Hi-Fi language used by more than two screens.

/// White header: back chevron, centred title, optional text action on the right.
class ScreenHeader extends StatelessWidget {
  const ScreenHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.onAction,
    this.onBack,
  });

  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 64,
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
                    tooltip: 'Kembali',
                  ),
          ),
          Expanded(
            child: Text(
              title,
              textAlign: TextAlign.center,
              style: AppTheme.pageTitle,
            ),
          ),
          SizedBox(
            width: 64,
            child: actionLabel == null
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

/// Ink header block with rounded bottom corners, used by Home, History,
/// Inventory, More and Account.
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
                        style: AppTheme.label.copyWith(color: AppTheme.inkSubtle),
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

/// Dark stat card that sits inside [DarkHeader].
class DarkStat extends StatelessWidget {
  const DarkStat({super.key, required this.label, required this.value, this.valueColor});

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
          Text(label, style: AppTheme.label.copyWith(color: AppTheme.inkSubtle)),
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

/// Single-select horizontal filter row. Selected chip is an ink pill.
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
      height: 44,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: padding,
        itemCount: labels.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, index) {
          final selected = index == selectedIndex;
          return GestureDetector(
            onTap: () => onSelected(index),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
              decoration: BoxDecoration(
                color: selected ? AppTheme.ink : AppTheme.surface,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: selected ? AppTheme.ink : AppTheme.border),
              ),
              child: Text(
                labels[index],
                style: AppTheme.label.copyWith(
                  color: selected ? Colors.white : AppTheme.inkMuted,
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

/// Outlined status pill: Synced / Queued / Void / 3 Queued.
class StatusPill extends StatelessWidget {
  const StatusPill({super.key, required this.label, this.tone = PillTone.neutral});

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

/// Section title with an optional trailing link ("View all").
class SectionTitleRow extends StatelessWidget {
  const SectionTitleRow({super.key, required this.title, this.actionLabel, this.onAction});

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

/// Product media placeholder. The local schema has no image column yet.
class ProductThumb extends StatelessWidget {
  const ProductThumb({super.key, this.size = 64, this.lowStock = false});

  final double size;
  final bool lowStock;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: AppTheme.fill,
        borderRadius: BorderRadius.circular(AppTheme.radiusSm),
        border: Border.all(color: lowStock ? AppTheme.warn.withValues(alpha: 0.35) : AppTheme.border),
      ),
      child: Icon(
        Icons.local_cafe_outlined,
        size: size * 0.32,
        color: AppTheme.inkSubtle,
      ),
    );
  }
}

/// Bordered container with a full-width content slot, used by list rows.
class ListCard extends StatelessWidget {
  const ListCard({super.key, required this.children, this.padding = EdgeInsets.zero});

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

/// Centred empty / loading message.
class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.message, this.icon = Icons.inbox_outlined});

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
