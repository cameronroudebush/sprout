import 'package:material_ui/material_ui.dart';
import 'package:sprout/cash-flow/widgets/cash_flow_report_info.dart';
import 'package:sprout/shared/dialog/base_dialog.dart';

/// Account types included in cash-flow calculations, with familiar examples.
const cashFlowAccountScopeDescription =
    'Cash Flow calculations use Cash (depository) accounts—including checking, savings, and high-yield savings—and Credit Card accounts. Loan, Investment, Asset, Crypto, and Other account types are excluded.';

/// Help-dialog copy and visual guide configuration for one report type.
class CashFlowReportInfoDefinition {
  final String title;
  final String summary;
  final CashFlowReportVisualType visualType;
  final List<CashFlowReportInfoSection> sections;

  const CashFlowReportInfoDefinition({
    required this.title,
    required this.summary,
    required this.visualType,
    required this.sections,
  });

  /// Creates the reusable dialog body from this report's configured content.
  Widget buildContent() => CashFlowReportInfo(
        summary: summary,
        visualType: visualType,
        sections: sections,
      );
}

/// Report help definitions keyed by Reports tab/query value.
const cashFlowReportInfoDictionary = <String, CashFlowReportInfoDefinition>{
  'calendar': CashFlowReportInfoDefinition(
    title: 'Cash Flow Calendar',
    summary:
        'Each calendar day shows net cash flow: income minus spending. Positive days are green; negative days are red.',
    visualType: CashFlowReportVisualType.calendar,
    sections: [
      CashFlowReportInfoSection(
        'Reading the calendar',
        'Color intensity reflects the size of that day’s net flow compared with other days in the month. Select a day to inspect its transactions.',
      ),
      CashFlowReportInfoSection(
        'Accounts and transactions',
        '$cashFlowAccountScopeDescription Categories marked “exclude from cash flow” are omitted. Pending transactions are included; uncategorized pending transactions count, but uncategorized posted transactions do not.',
      ),
    ],
  ),
  'trend': CashFlowReportInfoDefinition(
    title: 'Monthly Cash Flow',
    summary:
        'Bars compare monthly income and spending. The line shows net cash flow for each month.',
    visualType: CashFlowReportVisualType.trend,
    sections: [
      CashFlowReportInfoSection(
        'Reading the chart',
        'Green bars are income, red bars are spending, and the line is income minus spending. Transactions are netted within each category first, so transfers and refunds can offset one another.',
      ),
      CashFlowReportInfoSection(
        'Accounts and transactions',
        '$cashFlowAccountScopeDescription Pending transactions, uncategorized transactions, and categories marked “exclude from cash flow” are omitted.',
      ),
    ],
  ),
  'debt': CashFlowReportInfoDefinition(
    title: 'Loan Payoff Projections',
    summary:
        'Estimates how each eligible loan balance may decline over time and when it could reach zero.',
    visualType: CashFlowReportVisualType.loanProjection,
    sections: [
      CashFlowReportInfoSection(
        'How estimates work',
        'Sprout uses the account APR and recent balance history to infer an average monthly payment, then projects future interest and payments. The displayed payment and payoff date are estimates, not a payment schedule.',
      ),
      CashFlowReportInfoSection(
        'Eligible accounts',
        'Uses Loan accounts with an APR, a negative balance, and recent history sufficient to infer a positive payment. Other account types are not used.',
      ),
    ],
  ),
  'sankey': CashFlowReportInfoDefinition(
    title: 'Cash Flow Breakdown',
    summary:
        'The Sankey diagram follows money from income categories through spending categories, with leftover cash or a deficit shown at the end.',
    visualType: CashFlowReportVisualType.sankey,
    sections: [
      CashFlowReportInfoSection(
        'Reading the diagram',
        'Wider bands represent larger amounts. Category paths can include parent categories. A surplus flows to Savings / Unallocated; spending above income appears as a Deficit. Hover or tap a band for its value.',
      ),
      CashFlowReportInfoSection(
        'Accounts and transactions',
        '$cashFlowAccountScopeDescription Pending transactions, uncategorized transactions, and categories marked “exclude from cash flow” are omitted.',
      ),
    ],
  ),
  'spending': CashFlowReportInfoDefinition(
    title: 'Spending Comparison',
    summary:
        'Compares cumulative spending across selected periods. The solid blue line is the selected period; the dashed gray line is the comparison period.',
    visualType: CashFlowReportVisualType.spendingComparison,
    sections: [
      CashFlowReportInfoSection(
        'Reading the chart',
        'Values accumulate from the start of each period. A steeper rise means more spending during that interval; a flat segment means no spending was recorded.',
      ),
      CashFlowReportInfoSection(
        'Choosing the comparison',
        'Use the calendar control in the chart header to select the comparison month or year.',
      ),
      CashFlowReportInfoSection(
        'Accounts and transactions',
        '$cashFlowAccountScopeDescription Pending transactions, uncategorized transactions, and categories marked “exclude from cash flow” are omitted.',
      ),
    ],
  ),
  'pie': CashFlowReportInfoDefinition(
    title: 'Category and Cash Flow Pies',
    summary:
        'This report combines two different measures. Expense Categories slices count transactions; Cash Flow slices represent net dollar amounts. Their totals will differ.',
    visualType: CashFlowReportVisualType.pieComparison,
    sections: [
      CashFlowReportInfoSection(
        'Expense Categories',
        'Counts transactions by category across all account types, including pending transactions and categories marked “exclude from cash flow”. Uncategorized transactions appear as Uncategorized. Slice size is transaction count, not dollars.',
      ),
      CashFlowReportInfoSection(
        'Cash Flow',
        '$cashFlowAccountScopeDescription Uses categorized, non-pending transactions; categories marked “exclude from cash flow” are omitted. Transactions are netted within each category before being counted as income or expense.',
      ),
    ],
  ),
};

/// Opens the selected report's help in Sprout's responsive popup dialog.
class CashFlowReportHelpButton extends StatelessWidget {
  final String reportType;

  const CashFlowReportHelpButton({super.key, required this.reportType});

  @override
  Widget build(BuildContext context) {
    final info = cashFlowReportInfoDictionary[reportType] ??
        cashFlowReportInfoDictionary['sankey']!;

    return IconButton(
      tooltip: 'Report information',
      icon: const Icon(Icons.help),
      onPressed: () => showSproutPopup<void>(
        context: context,
        builder: (context) => SproutBaseDialogWidget(
          info.title,
          showCloseDialogButton: true,
          child: info.buildContent(),
        ),
      ),
    );
  }
}
