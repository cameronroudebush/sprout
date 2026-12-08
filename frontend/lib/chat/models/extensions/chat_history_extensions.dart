import 'package:sprout/api/api.dart';

extension ChatHistoryExtensions on String {
  /// Replaces @ID patterns, standalone IDs, and streaming ID prefixes with Account Names
  String deIdentifyAccounts(
    List<Account> accounts, {
    Set<String> accountIconIds = const {},
  }) {
    if (accounts.isEmpty) return this;

    // Account names receive their own emphasis below. Remove emphasis wrapping
    // any larger phrase containing an account ID to avoid nested Markdown spans.
    var source = replaceAllMapped(
      RegExp(r'\*\*([^*\n]*@[a-zA-Z0-9\-]+[^*\n]*)\*\*'),
      (match) => match.group(1)!,
    );
    source = source.replaceAllMapped(
      RegExp(r'__([^_\n]*@[a-zA-Z0-9\-]+[^_\n]*)__'),
      (match) => match.group(1)!,
    );

    final idMap = {for (var acc in accounts) acc.id: acc.name};

    // Matches `@` mentions or word tokens containing alphanumeric chars and dashes
    final pattern = RegExp(r'`?(@[a-zA-Z0-9\-]+|\b[a-zA-Z0-9\-]+\b)`?');

    final formatted = source.splitMapJoin(
      pattern,
      onMatch: (Match match) {
        final fullMatch = match.group(0)!;
        final rawToken = fullMatch.replaceAll(RegExp(r'[`@]'), '');
        if (idMap.containsKey(rawToken)) {
          final icon = accountIconIds.contains(rawToken)
              ? '[[sprout-account-icon:$rawToken]]'
              : '';
          return "$icon**${idMap[rawToken]}**";
        }
        // Check if rawToken is a partial prefix ONLY if it originated from an `@` token
        final isAtMention = fullMatch.contains('@');
        final matchingAccId = isAtMention
            ? idMap.keys.firstWhere(
                (accId) => accId.startsWith(rawToken) && rawToken.isNotEmpty,
                orElse: () => '',
              )
            : '';
        if (matchingAccId.isNotEmpty) {
          // If the token matches the prefix of a known ID, mask it immediately with
          // a soft placeholder so raw ID characters (ACT-..., GUIDs) never bleed into the UI.
          return "**...**";
        }
        if (isAtMention) {
          // Hold placeholder if still actively streaming at end of string
          if (match.end == length) {
            return "**...**";
          }
          return "**Deleted Account**";
        }
        // Return plain text unaltered (normal words like "balance", "total", etc.)
        return fullMatch;
      },
      onNonMatch: (nonMatch) => nonMatch,
    );
    return formatted.replaceAll('****', '**');
  }
}
