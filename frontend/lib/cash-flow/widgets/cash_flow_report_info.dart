import 'package:material_ui/material_ui.dart';

/// Identifies the illustrative diagram shown in a report's help content.
enum CashFlowReportVisualType {
  calendar,
  trend,
  sankey,
  spendingComparison,
  pieComparison,
  loanProjection,
}

/// A titled explanation displayed in a report information dialog.
class CashFlowReportInfoSection {
  final String title;
  final String body;

  const CashFlowReportInfoSection(this.title, this.body);
}

/// Builds the summary, visual guide, and explanatory sections for a report.
class CashFlowReportInfo extends StatelessWidget {
  final String summary;
  final CashFlowReportVisualType visualType;
  final List<CashFlowReportInfoSection> sections;

  const CashFlowReportInfo({
    super.key,
    required this.summary,
    required this.visualType,
    required this.sections,
  });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      spacing: 20,
      children: [
        Text(summary, style: theme.textTheme.bodyLarge),
        _ReportVisual(type: visualType),
        for (final section in sections)
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            spacing: 4,
            children: [
              Text(
                section.title,
                style: theme.textTheme.titleSmall
                    ?.copyWith(fontWeight: FontWeight.bold),
              ),
              Text(section.body, style: theme.textTheme.bodyMedium),
            ],
          ),
      ],
    );
  }
}

/// Renders a compact visual example for the selected report type.
class _ReportVisual extends StatelessWidget {
  final CashFlowReportVisualType type;

  const _ReportVisual({required this.type});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final positive = Colors.green;
    final negative = theme.colorScheme.error;
    final muted = theme.colorScheme.onSurfaceVariant;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: theme.colorScheme.surfaceContainerHighest,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: 12,
        children: [
          Text('Illustrative guide', style: theme.textTheme.labelLarge),
          switch (type) {
            CashFlowReportVisualType.calendar => Row(
                spacing: 8,
                children: [
                  _CalendarSample(label: 'Income', color: positive),
                  _CalendarSample(label: 'Spending', color: negative),
                  _CalendarSample(label: 'No flow', color: muted),
                ],
              ),
            CashFlowReportVisualType.trend => Column(
                spacing: 12,
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    mainAxisAlignment: MainAxisAlignment.spaceEvenly,
                    children: [
                      _BarPair(
                          income: 38,
                          expense: 24,
                          positive: positive,
                          negative: negative),
                      _BarPair(
                          income: 25,
                          expense: 35,
                          positive: positive,
                          negative: negative),
                      _BarPair(
                          income: 45,
                          expense: 20,
                          positive: positive,
                          negative: negative),
                    ],
                  ),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    spacing: 16,
                    children: [
                      _LegendDot(label: 'Income', color: positive),
                      _LegendDot(label: 'Spending', color: negative),
                      _LegendDot(label: 'Net', color: muted, line: true),
                    ],
                  ),
                ],
              ),
            CashFlowReportVisualType.sankey => Row(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: 8,
                children: [
                  const _FlowNode(label: 'Income'),
                  Icon(Icons.arrow_forward, color: muted),
                  const _FlowNode(label: 'Flow through'),
                  Icon(Icons.arrow_forward, color: muted),
                  const _FlowNode(label: 'Spending\nor savings'),
                ],
              ),
            CashFlowReportVisualType.spendingComparison => Column(
                spacing: 12,
                children: [
                  _LineLegend(label: 'Selected period', color: Colors.blue),
                  _LineLegend(
                      label: 'Comparison period', color: muted, dashed: true),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('Period start', style: theme.textTheme.labelSmall),
                      Icon(Icons.trending_up, color: muted),
                      Text('Cumulative spend',
                          style: theme.textTheme.labelSmall),
                    ],
                  ),
                ],
              ),
            CashFlowReportVisualType.pieComparison => Row(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: 12,
                children: [
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    spacing: 4,
                    children: [
                      Icon(Icons.pie_chart, color: theme.colorScheme.primary),
                      Text('Transaction count',
                          style: theme.textTheme.labelSmall),
                    ],
                  ),
                  Icon(Icons.compare_arrows, color: muted),
                  Column(
                    mainAxisSize: MainAxisSize.min,
                    spacing: 4,
                    children: [
                      Icon(Icons.pie_chart_outline,
                          color: theme.colorScheme.primary),
                      Text('Net amounts', style: theme.textTheme.labelSmall),
                    ],
                  ),
                ],
              ),
            CashFlowReportVisualType.loanProjection => Row(
                mainAxisAlignment: MainAxisAlignment.center,
                spacing: 12,
                children: [
                  Icon(Icons.account_balance, color: muted, size: 28),
                  Icon(Icons.trending_down, color: positive, size: 32),
                  Text('Balance over time', style: theme.textTheme.titleSmall),
                ],
              ),
          },
        ],
      ),
    );
  }
}

/// Shows a calendar-cell example with the specified cash-flow color.
class _CalendarSample extends StatelessWidget {
  final String label;
  final Color color;

  const _CalendarSample({required this.label, required this.color});

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Column(
        spacing: 6,
        children: [
          Container(
            height: 42,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.2),
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: color.withValues(alpha: 0.6)),
            ),
            child: Icon(Icons.calendar_today, size: 18, color: color),
          ),
          Text(label,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.labelSmall),
        ],
      ),
    );
  }
}

/// Shows income and spending bars on opposite sides of a zero baseline.
class _BarPair extends StatelessWidget {
  final double income;
  final double expense;
  final Color positive;
  final Color negative;

  const _BarPair({
    required this.income,
    required this.expense,
    required this.positive,
    required this.negative,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.center,
      spacing: 4,
      children: [
        Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
                width: 14,
                height: income,
                decoration: BoxDecoration(
                    color: positive, borderRadius: BorderRadius.circular(3))),
            Container(
                width: 34,
                height: 1,
                color: Colors.grey.withValues(alpha: 0.6)),
            Container(
                width: 14,
                height: expense,
                decoration: BoxDecoration(
                    color: negative, borderRadius: BorderRadius.circular(3))),
          ],
        ),
        Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
                width: 14,
                height: income * 0.7,
                decoration: BoxDecoration(
                    color: positive, borderRadius: BorderRadius.circular(3))),
            Container(
                width: 34,
                height: 1,
                color: Colors.grey.withValues(alpha: 0.6)),
            Container(
                width: 14,
                height: expense * 0.7,
                decoration: BoxDecoration(
                    color: negative, borderRadius: BorderRadius.circular(3))),
          ],
        ),
      ],
    );
  }
}

/// Displays a colored marker or line with its chart-series label.
class _LegendDot extends StatelessWidget {
  final String label;
  final Color color;
  final bool line;

  const _LegendDot(
      {required this.label, required this.color, this.line = false});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      spacing: 6,
      children: [
        Container(
          width: line ? 16 : 9,
          height: line ? 2 : 9,
          decoration: BoxDecoration(
            color: color,
            shape: line ? BoxShape.rectangle : BoxShape.circle,
          ),
        ),
        Text(label, style: Theme.of(context).textTheme.labelSmall),
      ],
    );
  }
}

/// Displays one labeled step in the sample Sankey flow.
class _FlowNode extends StatelessWidget {
  final String label;

  const _FlowNode({required this.label});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Flexible(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
        decoration: BoxDecoration(
          color: theme.colorScheme.surface,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(color: theme.dividerColor),
        ),
        child: Text(label,
            textAlign: TextAlign.center, style: theme.textTheme.labelMedium),
      ),
    );
  }
}

/// Displays a solid or dashed line sample with its comparison-series label.
class _LineLegend extends StatelessWidget {
  final String label;
  final Color color;
  final bool dashed;

  const _LineLegend(
      {required this.label, required this.color, this.dashed = false});

  @override
  Widget build(BuildContext context) {
    return Row(
      spacing: 10,
      children: [
        if (dashed)
          Row(
            spacing: 3,
            children: List.generate(
              4,
              (_) => Container(width: 5, height: 2, color: color),
            ),
          )
        else
          Container(width: 24, height: 3, color: color),
        Text(label, style: Theme.of(context).textTheme.bodySmall),
      ],
    );
  }
}
