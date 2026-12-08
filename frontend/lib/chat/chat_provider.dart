import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:riverpod_annotation/riverpod_annotation.dart';
import 'package:sprout/api/api.dart';
import 'package:sprout/config/config_provider.dart';
import 'package:sprout/shared/api/base_api.dart';
import 'package:sprout/shared/providers/sse_provider.dart';
import 'package:sprout/user/user_config_provider.dart';

part 'chat_provider.g.dart';

const _optimisticMessageIdPrefix = 'optimistic-';

/// State for chat API
@Riverpod(keepAlive: true)
Future<ChatApi> chatApi(Ref ref) async {
  final client = await ref.watch(baseAuthenticatedClientProvider.future);
  return ChatApi(client);
}

/// State for the chat elements
@Riverpod(keepAlive: true)
class Chat extends _$Chat {
  @override
  Future<List<ChatHistory>> build() async {
    ref.listen(sseProvider, (prev, next) {
      final data = next.latestData;
      if (data?.event == SSEDataEventEnum.chat) {
        final chat = ChatHistory.fromJson(data?.payload);
        if (chat != null) {
          _updateMessage(chat);
        }
      }
    });

    final api = await ref.watch(chatApiProvider.future);
    final history = await api.chatControllerHistory() ?? [];

    // Sort by latest first
    return history..sort((a, b) => b.time.compareTo(a.time));
  }

  /// Handles inserting a new message or updating an existing one
  void _updateMessage(ChatHistory chat) {
    if (state.value == null) return;

    final messages = [...state.value!];
    var index = messages.indexWhere((m) => m.id == chat.id);
    if (index == -1 && chat.role == ChatHistoryRoleEnum.user) {
      var nearestTimeDifference = double.infinity;
      for (var candidateIndex = 0;
          candidateIndex < messages.length;
          candidateIndex++) {
        final message = messages[candidateIndex];
        if (!message.id.startsWith(_optimisticMessageIdPrefix) ||
            message.role != chat.role ||
            message.text != chat.text) {
          continue;
        }

        final timeDifference =
            message.time.difference(chat.time).inMicroseconds.abs().toDouble();
        if (timeDifference < nearestTimeDifference) {
          index = candidateIndex;
          nearestTimeDifference = timeDifference;
        }
      }
    }

    if (index == -1) {
      messages.add(chat);
    } else {
      messages[index] = chat;
    }
    messages.sort((a, b) => b.time.compareTo(a.time));

    state = AsyncData(messages);
  }

  /// Sends a message to the backend
  Future<void> sendMessage(String message,
      {ChatRequestDTOTimeframeEnum timeframe =
          ChatRequestDTOTimeframeEnum.threeMonths}) async {
    final now = DateTime.now();
    final optimisticMessage = ChatHistory(
      id: '$_optimisticMessageIdPrefix${now.microsecondsSinceEpoch}',
      role: ChatHistoryRoleEnum.user,
      time: now,
      text: message,
      isThinking: false,
    );
    _updateMessage(optimisticMessage);

    try {
      final api = await ref.read(chatApiProvider.future);
      await api.chatControllerNew(
          ChatRequestDTO(message: message, timeframe: timeframe));
      // SSE updates can arrive while chat history is still loading. Reload once
      // generation completes so persisted metadata, including model name, is present.
      try {
        final history = await api.chatControllerHistory() ?? [];
        history.sort((a, b) => b.time.compareTo(a.time));
        state = AsyncData(history);
      } catch (_) {
        // Keep live SSE state when the post-request refresh is unavailable.
      }
    } catch (e) {
      _removeMessage(optimisticMessage.id);
      _clearPendingMessages();
      rethrow;
    }
  }

  void _removeMessage(String id) {
    if (state.value == null) return;
    state =
        AsyncData(state.value!.where((message) => message.id != id).toList());
  }

  /// Marks any messages that are still pending as failed so the UI doesn't hang.
  void _clearPendingMessages() {
    if (state.value == null) return;

    final messages = state.value!.map((m) {
      if (!m.isThinking) return m;
      m.isThinking = false;
      if (m.text.trim().isEmpty) {
        m.text = "The assistant could not respond. Please try again.";
      }
      return m;
    }).toList();

    state = AsyncData(messages);
  }

  /// Clears chat state
  void clear() => state = const AsyncData([]);
}

/// Fetches the daily financial overview status for the dashboard
@riverpod
Future<ChatOverview?> chatStatus(Ref ref, ChatOverviewTypeEnum type) async {
  final api = await ref.watch(chatApiProvider.future);
  return await api.chatControllerGetOverview(type: type.toString());
}

/// Fetches a budget overview cached for the requested month.
final budgetChatStatusProvider =
    FutureProvider.family<ChatOverview?, ({int year, int month})>(
  (ref, period) async {
    final api = await ref.watch(chatApiProvider.future);
    return api.chatControllerGetOverview(
      type: ChatOverviewTypeEnum.budgets.toString(),
      year: period.year,
      month: period.month,
    );
  },
);

/// Provides whether AI Chat capabilities are enabled based on both
/// secure server configuration and user settings.
@riverpod
bool chatEnabled(Ref ref) {
  final secureConfig = ref.watch(secureConfigProvider).value;
  final userConfig = ref.watch(userConfigProvider).value;
  final isDemoMode = ref.watch(unsecureConfigProvider.notifier).isDemoMode();

  final isServerEnabled = secureConfig?.chatEnabled ?? false;
  final isUserEnabled = userConfig?.includeAICapabilities ?? false;

  return isDemoMode || (isServerEnabled && isUserEnabled);
}
